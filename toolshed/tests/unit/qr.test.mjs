import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  encodeQR, encodeData, rsEncode, formatBits, versionBits, alignmentPositions, dataCodewords, chooseMode, penalty, toSVG,
  wifiPayload, vcardPayload, emailPayload, smsPayload, phonePayload,
} from '../../tools/lib/qr.js';

// Reference matrices: numeric/alphanumeric ones from the independent segno encoder (forced mask);
// the byte-mode one was produced here and decoded back by OpenCV's QRCodeDetector.
const refs = JSON.parse(readFileSync(new URL('../fixtures/util-qr-reference.json', import.meta.url)));
const rows = q => q.modules.map(r => r.map(b => b ? '1' : '0').join(''));

test('HELLO WORLD 1-Q matches the known-answer matrix', () => {
  const ref = refs.find(r => r.text === 'HELLO WORLD');
  const q = encodeQR('HELLO WORLD', { ec: 'Q', mask: ref.mask });
  assert.equal(q.version, 1); assert.equal(q.mode, 'alphanumeric');
  assert.deepEqual(rows(q), ref.rows);
});
for (const ref of refs) test(`reference matrix: ${ref.text.slice(0, 16)} ${ref.ec} v${ref.version} mask ${ref.mask}`, () => {
  const q = encodeQR(ref.text, { ec: ref.ec, mask: ref.mask });
  assert.equal(q.version, ref.version);
  assert.deepEqual(rows(q), ref.rows);
});

test('Reed-Solomon codewords match known vectors', () => {
  // "HELLO WORLD" 1-M (thonky.com tutorial) and "01234567" 1-M (ISO/IEC 18004 Annex I).
  assert.deepEqual(rsEncode([32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17], 10), [196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
  assert.deepEqual(encodeData('01234567', 'numeric', 1, 'M'), [16, 32, 12, 86, 97, 128, 236, 17, 236, 17, 236, 17, 236, 17, 236, 17]);
  assert.deepEqual(rsEncode(encodeData('01234567', 'numeric', 1, 'M'), 10), [165, 36, 212, 193, 237, 54, 199, 135, 44, 85]);
});

test('format and version information', () => {
  assert.equal(formatBits('M', 0).toString(2).padStart(15, '0'), '101010000010010');
  assert.equal(formatBits('L', 0).toString(2).padStart(15, '0'), '111011111000100');
  assert.equal(formatBits('H', 7).toString(2).padStart(15, '0'), '000100000111011');
  assert.equal(versionBits(7), 0x07c94);
  assert.equal(versionBits(40), 0x28c69);
});

test('alignment positions and capacities', () => {
  assert.deepEqual(alignmentPositions(1), []);
  assert.deepEqual(alignmentPositions(7), [6, 22, 38]);
  assert.deepEqual(alignmentPositions(32), [6, 34, 60, 86, 112, 138]);
  assert.deepEqual(alignmentPositions(40), [6, 30, 58, 86, 114, 142, 170]);
  // Data codewords from the standard's capacity table.
  assert.deepEqual(['L', 'M', 'Q', 'H'].map(ec => dataCodewords(1, ec)), [19, 16, 13, 9]);
  assert.deepEqual(['L', 'M', 'Q', 'H'].map(ec => dataCodewords(40, ec)), [2956, 2334, 1666, 1276]);
  assert.equal(encodeQR('x'.repeat(2953), { ec: 'L' }).version, 40);
  assert.throws(() => encodeQR('x'.repeat(2954), { ec: 'L' }), /too long/);
  assert.equal(encodeQR('9'.repeat(41), { ec: 'L' }).version, 1);
  assert.equal(encodeQR('9'.repeat(42), { ec: 'L' }).version, 2);
});

test('mode selection and automatic mask picks the lowest penalty', () => {
  assert.equal(chooseMode('123'), 'numeric');
  assert.equal(chooseMode('HELLO WORLD'), 'alphanumeric');
  assert.equal(chooseMode('hello'), 'byte');
  const auto = encodeQR('https://example.com', { ec: 'M' });
  const scores = [0, 1, 2, 3, 4, 5, 6, 7].map(k => penalty(encodeQR('https://example.com', { ec: 'M', mask: k }).modules));
  assert.equal(scores[auto.mask], Math.min(...scores));
});

test('SVG has one square per dark module', () => {
  const q = encodeQR('HELLO WORLD', { ec: 'Q' });
  const dark = q.modules.flat().filter(Boolean).length;
  assert.equal(toSVG(q).match(/h1v1h-1z/g).length, dark);
});

test('payload builders escape special characters', () => {
  assert.equal(wifiPayload({ ssid: 'My;Net', password: 'p:a,s"s\\' }), 'WIFI:T:WPA;S:My\\;Net;P:p\\:a\\,s\\"s\\\\;;');
  assert.equal(wifiPayload({ ssid: 'Open', type: 'nopass' }), 'WIFI:T:nopass;S:Open;;');
  const v = vcardPayload({ first: 'Ada', last: 'Lovelace', org: 'A, B; C', email: 'ada@example.com' });
  assert.match(v, /^BEGIN:VCARD\r\nVERSION:3\.0\r\nN:Lovelace;Ada;;;\r\nFN:Ada Lovelace\r\nORG:A\\, B\\; C\r\n/);
  assert.match(v, /END:VCARD$/);
  assert.equal(emailPayload({ to: 'a@b.c', subject: 'Hi there' }), 'mailto:a@b.c?subject=Hi%20there');
  assert.equal(phonePayload({ number: '+1 (555) 010-0000' }), 'tel:+15550100000');
  assert.equal(smsPayload({ number: '+1 555', message: 'hey' }), 'SMSTO:+1555:hey');
});

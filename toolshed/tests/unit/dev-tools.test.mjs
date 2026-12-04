import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { md5, digest } from '../../tools/lib/dev-hash.js';
import { decodeJwt, verifyJwt } from '../../tools/lib/dev-jwt.js';
import { uuids, inspectUuid, formatUuid, nanoid } from '../../tools/lib/dev-ids.js';
import { parseTimestamp, relativeTime, describeTime } from '../../tools/lib/dev-time.js';
import { runRegex } from '../../tools/lib/dev-regex.js';
import { explainCron, nextRuns, parseCron } from '../../tools/lib/dev-cron.js';
import { bytesToHex, utf8ToBase64 } from '../../tools/lib/encoding.js';

const te = s => new TextEncoder().encode(s);

test('md5 matches RFC 1321 vectors and node:crypto', () => {
  assert.equal(bytesToHex(md5(te(''))), 'd41d8cd98f00b204e9800998ecf8427e');
  assert.equal(bytesToHex(md5(te('abc'))), '900150983cd24fb0d6963f7d28e17f72');
  for (const n of [55, 56, 63, 64, 65, 1000]) {
    const s = 'x'.repeat(n);
    assert.equal(bytesToHex(md5(te(s))), createHash('md5').update(s).digest('hex'), 'length ' + n);
  }
});

test('digest and HMAC match node:crypto', async () => {
  for (const alg of ['MD5', 'SHA-1', 'SHA-256', 'SHA-384', 'SHA-512']) {
    const n = alg.replace('-', '').toLowerCase();
    assert.equal(bytesToHex(await digest(alg, te('héllo'))), createHash(n).update('héllo').digest('hex'), alg);
    const longKey = 'k'.repeat(200);
    assert.equal(bytesToHex(await digest(alg, te('msg'), te(longKey))), createHmac(n, longKey).update('msg').digest('hex'), 'HMAC ' + alg);
  }
});

function sign(header, payload, secret, hash = 'sha256') {
  const b = o => utf8ToBase64(JSON.stringify(o), { urlSafe: true });
  const input = b(header) + '.' + b(payload);
  return input + '.' + createHmac(hash, secret).update(input).digest('base64url');
}

test('jwt decode, dates and HS signature verification', async () => {
  const jwt = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
  const d = decodeJwt(jwt);
  assert.equal(d.payload.name, 'John Doe');
  assert.equal(d.times.iat.toISOString(), '2018-01-18T01:30:22.000Z');
  assert.equal(d.expired, null);
  assert.equal(await verifyJwt(jwt, 'your-256-bit-secret'), true);
  assert.equal(await verifyJwt(jwt, 'nope'), false);
  for (const [alg, hash] of [['HS384', 'sha384'], ['HS512', 'sha512']]) {
    const t = sign({ alg, typ: 'JWT' }, { exp: 1000 }, 's3cret', hash);
    assert.equal(await verifyJwt(t, 's3cret'), true, alg);
    assert.equal(decodeJwt(t, 2_000_000).expired, true);
  }
  assert.equal(await verifyJwt(sign({ alg: 'HS256' }, {}, 'key'), utf8ToBase64('key'), { secretIsBase64: true }), true);
  await assert.rejects(verifyJwt(sign({ alg: 'RS256' }, {}, 'k'), 'k'), /Only HS256/);
  assert.throws(() => decodeJwt('a.b'), /3 dot-separated/);
  assert.throws(() => decodeJwt('e30.bm90IGpzb24.x'), /payload is not valid JSON/);
});

test('uuid v4/v7 format, v7 ordering and inspection', () => {
  const v4 = uuids(4, 50);
  v4.forEach(u => assert.match(u, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/));
  assert.equal(new Set(v4).size, 50);
  const v7 = uuids(7, 1000, { now: () => 1700000000000 });
  assert.deepEqual([...v7].sort(), v7);
  assert.equal(new Set(v7).size, 1000);
  const info = inspectUuid(v7[0]);
  assert.equal(info.version, 7); assert.match(info.variant, /RFC 9562/);
  assert.equal(info.timestamp.getTime(), 1700000000000);
  assert.equal(inspectUuid('{C232AB00-9414-11EC-B3C8-9F6BDECED846}').timestamp.toISOString(), '2022-02-22T19:22:22.000Z'); // RFC 9562 v1 example
  assert.equal(inspectUuid('00000000000000000000000000000000').special, 'nil');
  assert.equal(formatUuid('ab-cd', { upper: true, dashes: false }), 'ABCD');
  assert.throws(() => inspectUuid('xyz'), /Not a UUID/);
});

test('nanoid uses only the alphabet and the requested size', () => {
  assert.match(nanoid(), /^[A-Za-z0-9_-]{21}$/);
  const id = nanoid(500, 'abc');
  assert.equal(id.length, 500); assert.match(id, /^[abc]+$/);
  for (const c of 'abc') assert.ok(id.split(c).length > 100, 'roughly uniform');
  assert.throws(() => nanoid(5, 'a'), /at least 2/);
});

test('timestamps: units, ISO strings and relative time', () => {
  assert.equal(parseTimestamp('1700000000').date.toISOString(), '2023-11-14T22:13:20.000Z');
  assert.equal(parseTimestamp('1700000000123').unit, 'ms');
  assert.equal(parseTimestamp('1700000000123456').date.getTime(), 1700000000123);
  assert.equal(parseTimestamp('1700000000', 'ms').date.getTime(), 1700000000);
  assert.equal(parseTimestamp('2024-01-01T00:00:00Z').date.getTime(), 1704067200000);
  assert.throws(() => parseTimestamp('soon'), /Could not read/);
  const now = 1_000_000_000_000;
  assert.equal(relativeTime(new Date(now - 3 * 36e5), now), '3 hours ago');
  assert.equal(relativeTime(new Date(now + 2 * 864e5 + 5), now), 'in 2 days');
  assert.equal(relativeTime(new Date(now), now), 'just now');
  assert.equal(describeTime(new Date(1500), now).unixSeconds, 1);
});

test('runRegex: matches, groups, zero-length matches and replace', () => {
  const r = runRegex({ pattern: '(?<user>\\w+)@(\\w+)', flags: 'g', text: 'a@b, c@d', replacement: '$2/$<user>' });
  assert.deepEqual(r.matches.map(m => [m.index, m.text, m.groups]), [[0, 'a@b', ['a', 'b']], [5, 'c@d', ['c', 'd']]]);
  assert.deepEqual(r.matches[0].named, { user: 'a' });
  assert.equal(r.replaced, 'b/a, d/c');
  assert.equal(runRegex({ pattern: 'x*', flags: 'g', text: 'abc' }).matches.length, 4);
  assert.equal(runRegex({ pattern: '\\d', flags: '', text: '1 2' }).matches.length, 1);
  assert.equal(runRegex({ pattern: 'a', flags: 'g', text: 'a'.repeat(20), limit: 10 }).truncated, true);
  assert.throws(() => runRegex({ pattern: '(', text: '' }), /Unterminated group/);
  // The tool evaluates this function's source in a worker, so it must not depend on its module scope.
  const isolated = new Function(`return (${runRegex.toString()})`)();
  assert.equal(isolated({ pattern: 'b', flags: 'g', text: 'abc' }).matches[0].index, 1);
});

test('cron explanations', () => {
  assert.equal(explainCron('30 9 * * 1-5'), 'At 09:30, Monday through Friday');
  assert.equal(explainCron('*/15 * * * *'), 'Every 15 minutes');
  assert.equal(explainCron('0 0 1 1 *'), 'At 00:00, on day 1 of the month, only in January');
  assert.equal(explainCron('@hourly'), 'At minute 0 past every hour');
  assert.equal(explainCron('0 12 * * SUN'), 'At 12:00, only on Sunday');
  assert.equal(explainCron('5 9-17 1,15 * MON'), 'At minute 5, between 09:00 and 17:59, on days 1 and 15 of the month or on Monday');
  assert.throws(() => parseCron('* * *'), /Expected 5 fields/);
  assert.throws(() => parseCron('60 * * * *'), /out of range/);
});

test('cron next runs', () => {
  const from = new Date(Date.UTC(2024, 0, 1, 10, 0)); // Monday
  const iso = (e, n = 3) => nextRuns(e, from, n, { utc: true }).map(d => d.toISOString().slice(0, 16));
  assert.deepEqual(iso('30 9 * * 1-5'), ['2024-01-02T09:30', '2024-01-03T09:30', '2024-01-04T09:30']);
  assert.deepEqual(iso('*/20 * * * *'), ['2024-01-01T10:20', '2024-01-01T10:40', '2024-01-01T11:00']);
  assert.deepEqual(iso('0 0 29 2 *', 1), ['2024-02-29T00:00']);
  assert.deepEqual(iso('0 0 1 * 0', 2), ['2024-01-07T00:00', '2024-01-14T00:00']); // day-of-month OR weekday
  assert.deepEqual(iso('0 0 30 2 *'), []);
});

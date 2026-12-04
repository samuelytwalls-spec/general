import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sampleLimit, randomInt, generatePassword, randomString, chosenSets, entropyBits, strengthLabel, toHex, toBase64, toPem, SETS, AMBIGUOUS } from '../../tools/lib/password.js';

test('sampleLimit is the largest multiple of n within 2^32', () => {
  assert.equal(sampleLimit(1), 2 ** 32);
  assert.equal(sampleLimit(2), 2 ** 32);
  assert.equal(sampleLimit(3), 4294967295); // 3 * 1431655765
  assert.equal(sampleLimit(10), 4294967290);
  assert.equal(sampleLimit(62), 62 * Math.floor(2 ** 32 / 62));
  for (const n of [3, 7, 10, 26, 62, 94, 1000]) { const l = sampleLimit(n); assert.equal(l % n, 0); assert.ok(l <= 2 ** 32 && l + n > 2 ** 32); }
  for (const bad of [0, -1, 1.5, 2 ** 32 + 1, NaN]) assert.throws(() => sampleLimit(bad), RangeError);
});

test('randomInt rejects values at or above the limit and maps the rest mod n', () => {
  const limit = sampleLimit(10); // 4294967290
  const seq = [limit, 2 ** 32 - 1, limit - 1];
  let calls = 0;
  assert.equal(randomInt(10, () => seq[calls++]), (limit - 1) % 10);
  assert.equal(calls, 3);
  assert.equal(randomInt(10, () => 0), 0);
  // With the CSPRNG every value is in range.
  for (let i = 0; i < 2000; i++) { const v = randomInt(7); assert.ok(Number.isInteger(v) && v >= 0 && v < 7); }
});

test('randomInt is roughly uniform', () => {
  const counts = new Array(6).fill(0); const N = 60000;
  for (let i = 0; i < N; i++) counts[randomInt(6)]++;
  for (const c of counts) assert.ok(Math.abs(c - N / 6) < N / 6 * 0.08, String(counts));
});

test('generatePassword obeys length, sets, ambiguity and require-each', () => {
  for (let i = 0; i < 300; i++) {
    const p = generatePassword({ length: 4, upper: true, lower: true, digits: true, symbols: true, excludeAmbiguous: true, requireEach: true });
    assert.equal(p.length, 4);
    for (const s of Object.values(SETS)) assert.ok([...p].some(c => s.includes(c)), p);
    assert.ok(![...p].some(c => AMBIGUOUS.includes(c)), p);
  }
  assert.match(generatePassword({ length: 128, upper: false, lower: false, digits: true }), /^\d{128}$/);
  assert.throws(() => generatePassword({ length: 3 }), /between 4 and 128/);
  assert.throws(() => generatePassword({ length: 129 }), /between 4 and 128/);
  assert.throws(() => generatePassword({ upper: false, lower: false, digits: false, symbols: false }), /at least one/);
  assert.equal(chosenSets({ upper: true, lower: false, digits: true, excludeAmbiguous: true }).join(''), 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789');
});

test('randomString, entropy, labels and encoders', () => {
  assert.match(randomString('abc', 50), /^[abc]{50}$/);
  assert.throws(() => randomString('', 5), /empty/);
  assert.equal(entropyBits(64, 10), 60);
  assert.equal(entropyBits(1, 10), 0);
  assert.equal(strengthLabel(20), 'Very weak'); assert.equal(strengthLabel(80), 'Strong'); assert.equal(strengthLabel(128), 'Very strong');
  assert.equal(toHex(new Uint8Array([0xfb, 0xff, 0x00])), 'fbff00');
  assert.equal(toBase64(new Uint8Array([0xfb, 0xff, 0x00])), '+/8A');
  assert.equal(toBase64(new Uint8Array([0xfb, 0xff])), '+/8=');
  assert.equal(toBase64(new Uint8Array([0xfb, 0xff]), true), '-_8');
  assert.equal(toPem(new Uint8Array(48), 'PUBLIC KEY'), `-----BEGIN PUBLIC KEY-----\n${'A'.repeat(64)}\n-----END PUBLIC KEY-----\n`);
});

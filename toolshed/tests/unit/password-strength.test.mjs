import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzePassword, formatDuration, COMMON_PASSWORDS } from '../../tools/lib/password-strength.js';

test('common password list has about 200 unique entries', () => {
  assert.ok(COMMON_PASSWORDS.length >= 200);
  assert.equal(new Set(COMMON_PASSWORDS).size, COMMON_PASSWORDS.length);
});
test('common passwords are very weak and cracked instantly offline', () => {
  for (const p of ['password', 'Qwerty', '123456', 'letmein']) {
    const r = analyzePassword(p);
    assert.equal(r.label, 'Very weak', p); assert.ok(r.offline < 1, p);
    assert.ok(r.penalties.includes('is a very common password'), p);
  }
});
test('penalises repeats, sequences, keyboard rows and years', () => {
  const pen = p => analyzePassword(p).penalties.join('|');
  assert.match(pen('Zq#kkkkkk'), /repeat/);
  assert.match(pen('Zq#Hmnopq'), /sequence/);
  assert.match(pen('Zq#Hzxcvb'), /keyboard/);
  assert.match(pen('Zq#H1987k'), /year/);
  assert.match(pen('xY#lo2'), /shorter than 8/);
  assert.ok(analyzePassword('Kp4#xyzabc').bits < analyzePassword('Kp4#xq7Lmz').bits);
});
test('random-looking passwords keep full pool entropy', () => {
  const r = analyzePassword('Xk9#mP2$vL7qW4!z');
  assert.equal(r.penalties.length, 0);
  assert.ok(Math.abs(r.bits - 16 * Math.log2(95)) < 1e-9);
  assert.equal(r.label, 'Very strong');
  assert.equal(r.online / r.offline, 1e6);
});
test('formatDuration', () => {
  assert.equal(formatDuration(0.5), 'instantly');
  assert.equal(formatDuration(1), '1 second');
  assert.equal(formatDuration(7200), '2 hours');
  assert.equal(formatDuration(3 * 31556952), '3 years');
  assert.equal(formatDuration(1e30), 'more than a million centuries');
});

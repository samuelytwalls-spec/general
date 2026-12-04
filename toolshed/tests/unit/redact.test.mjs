import { test } from 'node:test';
import assert from 'node:assert/strict';
import { luhnValid, ibanValid, ipv6Valid, redact, findSensitive, mask } from '../../tools/lib/redact.js';

const types = (t, o) => findSensitive(t, o).map(m => m.type);

test('Luhn and IBAN checks', () => {
  assert.ok(luhnValid('4111111111111111')); assert.ok(luhnValid('79927398713'));
  assert.ok(!luhnValid('4111111111111112')); assert.ok(!luhnValid(''));
  assert.ok(ibanValid('GB82 WEST 1234 5698 7654 32')); assert.ok(ibanValid('DE89370400440532013000'));
  assert.ok(!ibanValid('GB82WEST12345698765433')); assert.ok(!ibanValid('GB82'));
});
test('IPv6 validation', () => {
  for (const ok of ['2001:db8::1', '::1', 'fe80::1:2:3:4', '2001:0db8:85a3:0000:0000:8a2e:0370:7334', '::ffff:192.0.2.1']) assert.ok(ipv6Valid(ok), ok);
  for (const bad of ['1::2::3', '12:30:45', '1:2:3:4:5:6:7:8:9', 'g::1', '::ffff:300.1.1.1']) assert.ok(!ipv6Valid(bad), bad);
});
test('detects each type', () => {
  assert.deepEqual(types('mail bob@example.com now'), ['email']);
  assert.deepEqual(types('card 4111 1111 1111 1111.'), ['card']);
  assert.deepEqual(types('card 4111 1111 1111 1112.'), []);
  assert.deepEqual(types('ssn 123-45-6789'), ['ssn']);
  assert.deepEqual(types('call +1 (555) 123-4567 or 020 7946 0958'), ['phone', 'phone']);
  assert.deepEqual(types('host 192.168.0.1, v6 2001:db8::ff00:42:8329'), ['ipv4', 'ipv6']);
  assert.deepEqual(types('IBAN GB82 WEST 1234 5698 7654 32 PAID'), ['iban']);
  assert.deepEqual(types('see https://example.com/a?b=1). ok'), ['url']);
  assert.deepEqual(types('at 12:30:45 on 2024-01-15 v1.2.3'), []);
});
test('redact masks with each style and counts per type', () => {
  const r = redact('Mail a@b.io, card 4111-1111-1111-1111, project Falcon', { style: 'type', custom: ['falcon'] });
  assert.equal(r.text, 'Mail [EMAIL], card [CARD], project [CUSTOM]');
  assert.deepEqual(r.counts, { email: 1, card: 1, custom: 1 });
  assert.equal(redact('x a@b.io', { style: 'block' }).text, 'x ██████');
  assert.equal(redact('x a@b.io', { style: 'redacted' }).text, 'x [REDACTED]');
  assert.equal(mask('4111 1111 1111 1111', 'card', 'last4'), '**** **** **** 1111');
  assert.equal(redact('a@b.io 4111111111111111', { enabled: ['card'] }).text, 'a@b.io ████████████████');
});

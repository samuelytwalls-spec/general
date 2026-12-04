import { test } from 'node:test';
import assert from 'node:assert/strict';
import { base32Encode, base32Decode, hotp, totp, parseOtpauth } from '../../tools/lib/otp.js';

const enc = s => new TextEncoder().encode(s);
const dec = b => new TextDecoder().decode(b);

test('RFC 4648 base32 vectors', () => {
  const v = [['', ''], ['f', 'MY======'], ['fo', 'MZXQ===='], ['foo', 'MZXW6==='], ['foob', 'MZXW6YQ='], ['fooba', 'MZXW6YTB'], ['foobar', 'MZXW6YTBOI======']];
  for (const [plain, b32] of v) { assert.equal(base32Encode(enc(plain)), b32); assert.equal(dec(base32Decode(b32)), plain); }
  assert.equal(dec(base32Decode('mzxw 6ytb oi')), 'foobar');
  assert.throws(() => base32Decode('MZ1W'), /Invalid Base32/);
});

test('RFC 4226 Appendix D HOTP vectors', async () => {
  const exp = ['755224', '287082', '359152', '969429', '338314', '254676', '287922', '162583', '399871', '520489'];
  for (let c = 0; c < 10; c++) assert.equal(await hotp(enc('12345678901234567890'), c), exp[c]);
});

test('RFC 6238 Appendix B TOTP vectors (8 digits)', async () => {
  const seeds = { SHA1: '12345678901234567890', SHA256: '12345678901234567890123456789012', SHA512: '1234567890123456789012345678901234567890123456789012345678901234' };
  const rows = [
    [59, '94287082', '46119246', '90693936'],
    [1111111109, '07081804', '68084774', '25091201'],
    [1111111111, '14050471', '67062674', '99943326'],
    [1234567890, '89005924', '91819424', '93441116'],
    [2000000000, '69279037', '90698825', '38618901'],
    [20000000000, '65353130', '77737706', '47863826'],
  ];
  for (const [time, ...codes] of rows) {
    for (const [i, algorithm] of ['SHA1', 'SHA256', 'SHA512'].entries()) {
      const { code } = await totp(enc(seeds[algorithm]), { time, digits: 8, algorithm });
      assert.equal(code, codes[i], `${algorithm} at ${time}`);
    }
  }
  assert.equal((await totp(enc(seeds.SHA1), { time: 59 })).remaining, 1);
});

test('parses otpauth URIs', () => {
  const p = parseOtpauth('otpauth://totp/ACME%20Co:jo@example.com?secret=JBSWY3DPEHPK3PXP&issuer=ACME&algorithm=sha256&digits=8&period=60');
  assert.deepEqual(p, { secret: 'JBSWY3DPEHPK3PXP', label: 'ACME Co:jo@example.com', issuer: 'ACME', algorithm: 'SHA256', digits: 8, period: 60 });
  assert.equal(parseOtpauth('otpauth://totp/x?secret=AB').digits, 6);
  assert.throws(() => parseOtpauth('otpauth://hotp/x?secret=AB'), /Only TOTP/);
  assert.throws(() => parseOtpauth('https://x'), /otpauth/);
  assert.throws(() => parseOtpauth('otpauth://totp/x'), /no secret/);
});

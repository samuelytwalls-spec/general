// HOTP / TOTP (RFC 4226 / RFC 6238) and Base32 (RFC 4648) using Web Crypto.

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(bytes) {
  let out = '', bits = 0, val = 0;
  for (const b of bytes) {
    val = (val << 8) | b; bits += 8;
    while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits) out += B32[(val << (5 - bits)) & 31];
  return out + '='.repeat((8 - (out.length % 8)) % 8);
}

/** Decode Base32 leniently: ignores spaces, dashes, case and padding. Throws on other characters. */
export function base32Decode(str) {
  const s = str.replace(/[\s-]+/g, '').replace(/=+$/, '').toUpperCase();
  const out = []; let bits = 0, val = 0;
  for (const c of s) {
    const i = B32.indexOf(c);
    if (i < 0) throw new Error(`Invalid Base32 character "${c}"`);
    val = ((val << 5) | i) & 0xffff; bits += 5;
    if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; }
  }
  return new Uint8Array(out);
}

const ALGOS = { SHA1: 'SHA-1', 'SHA-1': 'SHA-1', SHA256: 'SHA-256', 'SHA-256': 'SHA-256', SHA512: 'SHA-512', 'SHA-512': 'SHA-512' };

/** HOTP value for a key (bytes) and counter (number or BigInt). */
export async function hotp(key, counter, { digits = 6, algorithm = 'SHA1' } = {}) {
  const hash = ALGOS[String(algorithm).toUpperCase()];
  if (!hash) throw new Error('Unsupported algorithm ' + algorithm);
  if (!key.length) throw new Error('The secret is empty');
  const msg = new DataView(new ArrayBuffer(8));
  msg.setBigUint64(0, BigInt(counter));
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', k, msg.buffer));
  const off = mac[mac.length - 1] & 15;
  const bin = ((mac[off] & 0x7f) << 24) | (mac[off + 1] << 16) | (mac[off + 2] << 8) | mac[off + 3];
  return String(bin % 10 ** digits).padStart(digits, '0');
}

/** TOTP for a key at `time` (Unix seconds). Returns { code, remaining } (seconds left in the step). */
export async function totp(key, { time = Date.now() / 1000, period = 30, digits = 6, algorithm = 'SHA1' } = {}) {
  const counter = Math.floor(time / period);
  return { code: await hotp(key, counter, { digits, algorithm }), remaining: period - (Math.floor(time) % period) };
}

/** Parse an otpauth://totp/ URI into { secret, label, issuer, algorithm, digits, period }. */
export function parseOtpauth(uri) {
  let u;
  try { u = new URL(uri.trim()); } catch { throw new Error('Not a valid otpauth:// URI'); }
  if (u.protocol !== 'otpauth:') throw new Error('Not a valid otpauth:// URI');
  if (u.host.toLowerCase() !== 'totp') throw new Error('Only TOTP URIs are supported');
  const p = u.searchParams, secret = p.get('secret');
  if (!secret) throw new Error('The URI has no secret');
  return {
    secret, label: decodeURIComponent(u.pathname.replace(/^\//, '')), issuer: p.get('issuer') || '',
    algorithm: (p.get('algorithm') || 'SHA1').toUpperCase(), digits: Number(p.get('digits') || 6), period: Number(p.get('period') || 30),
  };
}

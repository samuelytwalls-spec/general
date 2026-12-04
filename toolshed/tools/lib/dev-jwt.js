// JWT decoding and HS256/384/512 signature verification (Web Crypto). Decoding does not verify.
import { base64ToUtf8, base64ToBytes, bytesToBase64 } from './encoding.js';

function part(segment, name) {
  let text;
  try { text = base64ToUtf8(segment); } catch { throw new Error(`The ${name} is not valid Base64URL`); }
  try { return JSON.parse(text); } catch { throw new Error(`The ${name} is not valid JSON`); }
}

/** Decode a JWT. now (ms) is used for the expired / not-yet-valid flags. */
export function decodeJwt(token, now = Date.now()) {
  const t = token.trim().replace(/^Bearer\s+/i, '');
  const segs = t.split('.');
  if (segs.length === 5) throw new Error('This looks like an encrypted JWE (5 parts); only signed JWTs (3 parts) can be decoded');
  if (segs.length !== 3) throw new Error(`A JWT has 3 dot-separated parts; this has ${segs.length}`);
  const header = part(segs[0], 'header');
  const payload = part(segs[1], 'payload');
  const times = {};
  for (const c of ['exp', 'iat', 'nbf']) {
    const v = payload?.[c];
    if (typeof v === 'number' && Number.isFinite(v)) times[c] = new Date(v * 1000);
  }
  return {
    header, payload, signature: segs[2], signingInput: segs[0] + '.' + segs[1], times,
    expired: times.exp ? times.exp.getTime() <= now : null,
    notYetValid: times.nbf ? times.nbf.getTime() > now : null,
  };
}

const HS = { HS256: 'SHA-256', HS384: 'SHA-384', HS512: 'SHA-512' };

/** Verify an HMAC-signed JWT. secret is a string (UTF-8) or, with secretIsBase64, Base64/Base64URL. Resolves to true/false. */
export async function verifyJwt(token, secret, { secretIsBase64 = false } = {}) {
  const { header, signingInput, signature } = decodeJwt(token);
  const hash = HS[header?.alg];
  if (!hash) throw new Error(`Only HS256, HS384 and HS512 can be verified with a secret; this token uses ${header?.alg ?? 'no alg'}`);
  const keyBytes = secretIsBase64 ? base64ToBytes(secret) : new TextEncoder().encode(secret);
  if (!keyBytes.length) throw new Error('Enter the secret');
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(signingInput)));
  return bytesToBase64(sig, { urlSafe: true }) === signature.replace(/=+$/, '');
}

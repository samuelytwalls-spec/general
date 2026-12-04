// Cryptographically secure random generation: unbiased integers, passwords, strings, key bytes.
// Pure apart from crypto.getRandomValues (available in browsers and Node 19+).

const RANGE = 2 ** 32;

/** Fill a Uint32Array of length n from the CSPRNG. */
export function cryptoUint32(n = 1) { return crypto.getRandomValues(new Uint32Array(n)); }

/**
 * Largest multiple of n that fits in the 32-bit range. Values at or above it are rejected so that
 * every residue mod n is equally likely (no modulo bias).
 */
export function sampleLimit(n) {
  if (!Number.isInteger(n) || n < 1 || n > RANGE) throw new RangeError('n must be an integer in 1..2^32');
  return RANGE - (RANGE % n);
}

/** Uniform integer in [0, n). `next()` returns a uniform uint32; defaults to the CSPRNG. */
export function randomInt(n, next = () => cryptoUint32(1)[0]) {
  const limit = sampleLimit(n);
  for (;;) { const v = next(); if (v < limit) return v % n; }
}

export function randomBytes(n) { return crypto.getRandomValues(new Uint8Array(n)); }

/** Fisher–Yates shuffle in place using unbiased indices. */
export function shuffle(arr, next) {
  for (let i = arr.length - 1; i > 0; i--) { const j = randomInt(i + 1, next); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
}

export const SETS = {
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  lower: 'abcdefghijklmnopqrstuvwxyz',
  digits: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{};:,.<>/?~',
};
export const AMBIGUOUS = 'Il1O0';

/** Character sets selected by opts, with ambiguous characters removed if asked. */
export function chosenSets({ upper = true, lower = true, digits = true, symbols = false, excludeAmbiguous = false } = {}) {
  const pick = { upper, lower, digits, symbols };
  return Object.keys(SETS).filter(k => pick[k])
    .map(k => excludeAmbiguous ? [...SETS[k]].filter(c => !AMBIGUOUS.includes(c)).join('') : SETS[k]);
}

/** Generate one password. opts: length (4–128), set toggles, excludeAmbiguous, requireEach. */
export function generatePassword(opts = {}, next) {
  const length = opts.length ?? 16;
  if (!Number.isInteger(length) || length < 4 || length > 128) throw new RangeError('Length must be between 4 and 128');
  const sets = chosenSets(opts);
  if (!sets.length) throw new Error('Choose at least one character set');
  const pool = sets.join('');
  const chars = [];
  if (opts.requireEach) for (const s of sets) chars.push(s[randomInt(s.length, next)]);
  while (chars.length < length) chars.push(pool[randomInt(pool.length, next)]);
  return shuffle(chars, next).join('');
}

/** Random string of `length` characters drawn uniformly from `alphabet` (deduplicated). */
export function randomString(alphabet, length, next) {
  const a = [...new Set(alphabet)];
  if (!a.length) throw new Error('The character set is empty');
  if (!Number.isInteger(length) || length < 1 || length > 4096) throw new RangeError('Length must be between 1 and 4096');
  let s = ''; for (let i = 0; i < length; i++) s += a[randomInt(a.length, next)];
  return s;
}

export const ALPHABETS = {
  hex: '0123456789abcdef',
  base64url: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_',
  alphanumeric: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',
  numeric: '0123456789',
};

/** Entropy in bits of `length` independent uniform picks from `poolSize` symbols. */
export const entropyBits = (poolSize, length) => poolSize > 1 ? length * Math.log2(poolSize) : 0;

export function strengthLabel(bits) {
  return bits < 28 ? 'Very weak' : bits < 36 ? 'Weak' : bits < 60 ? 'Fair' : bits < 100 ? 'Strong' : 'Very strong';
}

export const toHex = bytes => [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
export function toBase64(bytes, urlSafe = false) {
  let bin = ''; for (const b of bytes) bin += String.fromCharCode(b);
  const s = btoa(bin);
  return urlSafe ? s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : s;
}
/** PEM-armour DER bytes with the given label, 64 characters per line. */
export function toPem(der, label) {
  const b64 = toBase64(new Uint8Array(der)).match(/.{1,64}/g)?.join('\n') ?? '';
  return `-----BEGIN ${label}-----\n${b64}\n-----END ${label}-----\n`;
}

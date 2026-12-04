// UUID v4/v7 generation and inspection, and NanoID. rand(bytes) fills a Uint8Array (crypto.getRandomValues by default).
const defaultRand = b => crypto.getRandomValues(b);
const hex = b => Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
const dashed = h => `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;

export function uuidv4(rand = defaultRand) {
  const b = rand(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  return dashed(hex(b));
}

/**
 * Generate `count` UUIDs of version 4 or 7. v7 values from one call are strictly increasing: within the same
 * millisecond the 12-bit rand_a field is used as a counter (RFC 9562 method 1), borrowing from the clock on overflow.
 */
export function uuids(version, count, { now = Date.now, rand = defaultRand } = {}) {
  if (version === 4) return Array.from({ length: count }, () => uuidv4(rand));
  if (version !== 7) throw new Error('Unsupported UUID version: ' + version);
  const out = [];
  let lastMs = -1, seq = 0;
  for (let i = 0; i < count; i++) {
    let ms = now();
    if (ms <= lastMs) { seq++; ms = lastMs; if (seq > 0xfff) { ms = ++lastMs; seq = 0; } }
    else { seq = rand(new Uint16Array(1))[0] & 0x7ff; } // start low so the counter has room
    lastMs = ms;
    const b = rand(new Uint8Array(16));
    for (let j = 5; j >= 0; j--) { b[j] = ms % 256; ms = Math.floor(ms / 256); }
    b[6] = 0x70 | (seq >> 8); b[7] = seq & 0xff;
    b[8] = (b[8] & 0x3f) | 0x80;
    out.push(dashed(hex(b)));
  }
  return out;
}

export function formatUuid(u, { upper = false, dashes = true } = {}) {
  let s = dashes ? u : u.replace(/-/g, '');
  return upper ? s.toUpperCase() : s;
}

/** Validate and describe a UUID (with or without dashes, braces or a urn:uuid: prefix). */
export function inspectUuid(text) {
  const s = text.trim().replace(/^urn:uuid:/i, '').replace(/^\{(.*)\}$/, '$1');
  if (!/^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i.test(s)) throw new Error('Not a UUID: expected 32 hex digits, optionally as 8-4-4-4-12');
  const h = s.replace(/-/g, '').toLowerCase();
  const canonical = dashed(h);
  if (/^0+$/.test(h)) return { canonical, version: null, variant: 'Nil UUID', special: 'nil' };
  if (/^f+$/.test(h)) return { canonical, version: null, variant: 'Max UUID', special: 'max' };
  const version = parseInt(h[12], 16);
  const v = parseInt(h[16], 16);
  const variant = v < 8 ? 'NCS (reserved, legacy)' : v < 12 ? 'RFC 9562 / RFC 4122' : v < 14 ? 'Microsoft (reserved, legacy)' : 'Reserved for future use';
  const r = { canonical, version, variant };
  if (v >= 8 && v < 12) {
    if (version === 7) r.timestamp = new Date(parseInt(h.slice(0, 12), 16));
    if (version === 1 || version === 6) {
      // 60-bit count of 100 ns intervals since 1582-10-15
      const t = version === 1 ? h.slice(13, 16) + h.slice(8, 12) + h.slice(0, 8) : h.slice(0, 12) + h.slice(13, 16);
      r.timestamp = new Date(Number(BigInt('0x' + t) / 10000n) - 12219292800000);
    }
  }
  return r;
}

export const NANOID_ALPHABET = 'useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict';

/** NanoID-style random string: uniform over the alphabet (mask + rejection sampling). */
export function nanoid(size = 21, alphabet = NANOID_ALPHABET, rand = defaultRand) {
  const chars = [...new Set(Array.from(alphabet))];
  if (chars.length < 2) throw new Error('The alphabet needs at least 2 distinct characters');
  if (chars.length > 256) throw new Error('The alphabet can have at most 256 characters');
  if (!(size >= 1 && size <= 1024)) throw new Error('Size must be between 1 and 1024');
  const mask = (2 << Math.log2(chars.length - 1)) - 1;
  const step = Math.ceil((1.6 * mask * size) / chars.length);
  let id = '', n = 0;
  while (true) {
    const bytes = rand(new Uint8Array(step));
    for (let i = 0; i < step; i++) {
      const c = chars[bytes[i] & mask];
      if (c !== undefined) { id += c; if (++n === size) return id; }
    }
  }
}

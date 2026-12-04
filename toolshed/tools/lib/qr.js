// QR Code encoder (ISO/IEC 18004), written from the specification. Pure functions, no DOM.
// Supports numeric, alphanumeric and byte (UTF-8) mode, versions 1-40, EC levels L/M/Q/H,
// Reed-Solomon error correction, all 8 masks with penalty scoring, format and version information.

export const EC_LEVELS = ['L', 'M', 'Q', 'H'];
const EC_FORMAT_BITS = { L: 1, M: 0, Q: 3, H: 2 };

// Error-correction codewords per block, indexed [level][version].
const ECC_PER_BLOCK = {
  L: [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  M: [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  Q: [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  H: [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
};
// Number of error-correction blocks, indexed [level][version].
const NUM_BLOCKS = {
  L: [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  M: [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  Q: [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
  H: [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
};

const ALNUM = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
export const MODES = {
  numeric: { bits: 0b0001, count: [10, 12, 14] },
  alphanumeric: { bits: 0b0010, count: [9, 11, 13] },
  byte: { bits: 0b0100, count: [8, 16, 16] },
};
const countBits = (mode, ver) => MODES[mode].count[ver <= 9 ? 0 : ver <= 26 ? 1 : 2];

/** Pick the most compact single mode that can hold the whole text. */
export function chooseMode(text) {
  if (/^[0-9]*$/.test(text)) return 'numeric';
  if ([...text].every(c => ALNUM.includes(c))) return 'alphanumeric';
  return 'byte';
}

/** Size in modules of a symbol of the given version. */
export const symbolSize = ver => ver * 4 + 17;

/** Centre coordinates of alignment patterns along one axis. */
export function alignmentPositions(ver) {
  if (ver === 1) return [];
  const n = Math.floor(ver / 7) + 2;
  const step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2;
  const res = [6];
  for (let pos = symbolSize(ver) - 7; res.length < n; pos -= step) res.splice(1, 0, pos);
  return res;
}

/** Number of modules available for data and EC codewords (including remainder bits). */
function rawDataModules(ver) {
  let r = (16 * ver + 128) * ver + 64;
  if (ver >= 2) {
    const n = Math.floor(ver / 7) + 2;
    r -= (25 * n - 10) * n - 55;
    if (ver >= 7) r -= 36;
  }
  return r;
}
export const totalCodewords = ver => Math.floor(rawDataModules(ver) / 8);
export const dataCodewords = (ver, ec) => totalCodewords(ver) - ECC_PER_BLOCK[ec][ver] * NUM_BLOCKS[ec][ver];

// ---- Galois field GF(256) with polynomial x^8+x^4+x^3+x^2+1 (0x11D) and Reed-Solomon ----
function gfMul(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
}
/** Generator polynomial of the given degree, coefficients from highest to lowest power, leading 1 omitted. */
export function rsGenerator(degree) {
  const res = new Array(degree).fill(0);
  res[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < res.length; j++) {
      res[j] = gfMul(res[j], root);
      if (j + 1 < res.length) res[j] ^= res[j + 1];
    }
    root = gfMul(root, 2);
  }
  return res;
}
/** Reed-Solomon EC codewords for `data` (array of bytes) with `degree` EC codewords. */
export function rsEncode(data, degree) {
  const gen = rsGenerator(degree);
  const res = new Array(degree).fill(0);
  for (const b of data) {
    const factor = b ^ res.shift();
    res.push(0);
    gen.forEach((c, i) => { res[i] ^= gfMul(c, factor); });
  }
  return res;
}

// ---- Bit stream ----
function pushBits(arr, val, len) { for (let i = len - 1; i >= 0; i--) arr.push((val >>> i) & 1); }

function segmentBits(mode, text) {
  const bits = [];
  if (mode === 'numeric') {
    for (let i = 0; i < text.length; i += 3) {
      const chunk = text.slice(i, i + 3);
      pushBits(bits, Number(chunk), chunk.length * 3 + 1);
    }
    return { bits, count: text.length };
  }
  if (mode === 'alphanumeric') {
    let i = 0;
    for (; i + 1 < text.length; i += 2) pushBits(bits, ALNUM.indexOf(text[i]) * 45 + ALNUM.indexOf(text[i + 1]), 11);
    if (i < text.length) pushBits(bits, ALNUM.indexOf(text[i]), 6);
    return { bits, count: text.length };
  }
  const bytes = new TextEncoder().encode(text);
  for (const b of bytes) pushBits(bits, b, 8);
  return { bits, count: bytes.length };
}

/** Data codewords (before EC) for text in the given mode, version and level. Returns null if it does not fit. */
export function encodeData(text, mode, ver, ec) {
  const seg = segmentBits(mode, text);
  const cb = countBits(mode, ver);
  if (seg.count >= 1 << cb) return null;
  const capacity = dataCodewords(ver, ec) * 8;
  const bits = [];
  pushBits(bits, MODES[mode].bits, 4);
  pushBits(bits, seg.count, cb);
  bits.push(...seg.bits);
  if (bits.length > capacity) return null;
  pushBits(bits, 0, Math.min(4, capacity - bits.length));
  pushBits(bits, 0, (8 - bits.length % 8) % 8);
  for (let pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) pushBits(bits, pad, 8);
  const bytes = [];
  for (let i = 0; i < bits.length; i += 8) bytes.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  return bytes;
}

/** Split data into blocks, add EC codewords and interleave. */
export function interleave(data, ver, ec) {
  const numBlocks = NUM_BLOCKS[ec][ver], eccLen = ECC_PER_BLOCK[ec][ver];
  const raw = totalCodewords(ver);
  const numShort = numBlocks - raw % numBlocks;
  const shortLen = Math.floor(raw / numBlocks);
  const blocks = [];
  for (let i = 0, k = 0; i < numBlocks; i++) {
    const dat = data.slice(k, k + shortLen - eccLen + (i < numShort ? 0 : 1));
    k += dat.length;
    const ecc = rsEncode(dat, eccLen);
    if (i < numShort) dat.push(0);
    blocks.push(dat.concat(ecc));
  }
  const out = [];
  for (let i = 0; i < blocks[0].length; i++)
    blocks.forEach((b, j) => { if (i !== shortLen - eccLen || j >= numShort) out.push(b[i]); });
  return out;
}

// ---- Matrix construction ----
const MASKS = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
  (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0,
  (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0,
];

/** 15-bit format information (EC level + mask, BCH coded and masked). */
export function formatBits(ec, mask) {
  const data = (EC_FORMAT_BITS[ec] << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}
/** 18-bit version information (versions 7 and up). */
export function versionBits(ver) {
  let rem = ver;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  return (ver << 12) | rem;
}

function baseMatrix(ver) {
  const size = symbolSize(ver);
  const m = Array.from({ length: size }, () => new Array(size).fill(false));
  const fn = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (x, y, dark) => { m[y][x] = dark; fn[y][x] = true; };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]])
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy));
      if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4);
    }
  const al = alignmentPositions(ver), n = al.length;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++)
      set(al[i] + dx, al[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  drawFormat(m, fn, 'L', 0); // reserve format areas; real bits drawn after masking
  if (ver >= 7) {
    const bits = versionBits(ver);
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) === 1, a = size - 11 + (i % 3), b = Math.floor(i / 3);
      set(a, b, dark); set(b, a, dark);
    }
  }
  return { m, fn, size };
}

function drawFormat(m, fn, ec, mask) {
  const size = m.length, bits = formatBits(ec, mask);
  const bit = i => ((bits >>> i) & 1) === 1;
  const set = (x, y, d) => { m[y][x] = d; fn[y][x] = true; };
  for (let i = 0; i <= 5; i++) set(8, i, bit(i));
  set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
  set(8, size - 8, true);
}

function placeData(m, fn, codewords) {
  const size = m.length;
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((right + 1) & 2) === 0;
    for (let v = 0; v < size; v++) for (let j = 0; j < 2; j++) {
      const x = right - j, y = upward ? size - 1 - v : v;
      if (fn[y][x]) continue;
      m[y][x] = i < codewords.length * 8 && ((codewords[i >>> 3] >>> (7 - (i & 7))) & 1) === 1;
      i++;
    }
  }
}

function applyMask(m, fn, mask) {
  const f = MASKS[mask];
  for (let y = 0; y < m.length; y++) for (let x = 0; x < m.length; x++) if (!fn[y][x] && f(x, y)) m[y][x] = !m[y][x];
}

/** Mask penalty score (rules N1-N4 of the specification). Lower is better. */
export function penalty(m) {
  const size = m.length;
  let score = 0;
  const line = (get) => {
    for (let a = 0; a < size; a++) {
      let run = 1;
      for (let b = 1; b <= size; b++) {
        if (b < size && get(a, b) === get(a, b - 1)) run++;
        else { if (run >= 5) score += 3 + run - 5; run = 1; }
      }
      // Finder-like pattern 1:1:3:1:1 preceded or followed by four light modules
      // (ISO/IEC 18004:2015; the area outside the symbol counts as light).
      const s = Array.from({ length: size }, (_, b) => get(a, b) ? '1' : '0').join('');
      const light = (from, to) => !s.slice(Math.max(from, 0), Math.min(to, size)).includes('1');
      let idx = s.indexOf('1011101');
      while (idx !== -1) {
        let next = idx + 4;
        if (light(idx - 4, idx) || light(idx + 7, idx + 11)) { score += 40; next = idx + 7; }
        idx = s.indexOf('1011101', next);
      }
    }
  };
  line((y, x) => m[y][x]);
  line((x, y) => m[y][x]);
  for (let y = 0; y + 1 < size; y++) for (let x = 0; x + 1 < size; x++) {
    const c = m[y][x];
    if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) score += 3;
  }
  let dark = 0;
  for (const r of m) for (const c of r) if (c) dark++;
  score += Math.floor(Math.abs(dark * 100 / (size * size) - 50) / 5) * 10;
  return score;
}

/**
 * Encode text into a QR symbol.
 * opts: { ec: 'L'|'M'|'Q'|'H' (default 'M'), mask: 0-7 or -1 for automatic, minVersion, maxVersion, mode }
 * Returns { version, ec, mask, mode, size, modules: boolean[][] (row-major, true = dark) }.
 */
export function encodeQR(text, opts = {}) {
  const ec = opts.ec || 'M';
  if (!EC_LEVELS.includes(ec)) throw new Error('Unknown error correction level ' + ec);
  const mode = opts.mode || chooseMode(text);
  const minV = opts.minVersion || 1, maxV = opts.maxVersion || 40;
  let ver, data;
  for (ver = minV; ver <= maxV; ver++) if ((data = encodeData(text, mode, ver, ec))) break;
  if (!data) throw new Error('Text is too long for a QR code at error correction level ' + ec + ' (max about ' + dataCodewords(maxV, ec) + ' bytes)');
  const codewords = interleave(data, ver, ec);
  const { m, fn, size } = baseMatrix(ver);
  placeData(m, fn, codewords);
  let mask = opts.mask ?? -1;
  if (mask < 0) {
    let best = Infinity;
    for (let k = 0; k < 8; k++) {
      applyMask(m, fn, k); drawFormat(m, fn, ec, k);
      const p = penalty(m);
      if (p < best) { best = p; mask = k; }
      applyMask(m, fn, k);
    }
  }
  applyMask(m, fn, mask);
  drawFormat(m, fn, ec, mask);
  return { version: ver, ec, mask, mode, size, modules: m };
}

/** SVG markup for a symbol: one unit square per dark module. */
export function toSVG(qr, { margin = 4, fg = '#000000', bg = '#ffffff', size } = {}) {
  const dim = qr.size + margin * 2;
  let d = '';
  qr.modules.forEach((r, y) => r.forEach((c, x) => { if (c) d += `M${x + margin} ${y + margin}h1v1h-1z`; }));
  const wh = size ? ` width="${size}" height="${size}"` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}"${wh} shape-rendering="crispEdges">` +
    `<rect width="${dim}" height="${dim}" fill="${bg}"/><path fill="${fg}" d="${d}"/></svg>`;
}

// ---- Payload builders for common QR contents ----
const wifiEsc = s => String(s).replace(/([\\;,:"])/g, '\\$1');
export function wifiPayload({ ssid, password = '', type = 'WPA', hidden = false }) {
  const t = type === 'nopass' ? 'nopass' : type;
  return `WIFI:T:${t};S:${wifiEsc(ssid)};` + (t === 'nopass' ? '' : `P:${wifiEsc(password)};`) + (hidden ? 'H:true;' : '') + ';';
}
const vEsc = s => String(s).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
export function vcardPayload({ first = '', last = '', org = '', title = '', phone = '', email = '', url = '', address = '', note = '' }) {
  const lines = ['BEGIN:VCARD', 'VERSION:3.0', `N:${vEsc(last)};${vEsc(first)};;;`, `FN:${vEsc([first, last].filter(Boolean).join(' '))}`];
  if (org) lines.push('ORG:' + vEsc(org));
  if (title) lines.push('TITLE:' + vEsc(title));
  if (phone) lines.push('TEL;TYPE=CELL:' + vEsc(phone));
  if (email) lines.push('EMAIL;TYPE=INTERNET:' + vEsc(email));
  if (url) lines.push('URL:' + vEsc(url));
  if (address) lines.push('ADR;TYPE=WORK:;;' + vEsc(address) + ';;;;');
  if (note) lines.push('NOTE:' + vEsc(note));
  lines.push('END:VCARD');
  return lines.join('\r\n');
}
export function emailPayload({ to, subject = '', body = '' }) {
  const q = [subject && 'subject=' + encodeURIComponent(subject), body && 'body=' + encodeURIComponent(body)].filter(Boolean).join('&');
  return 'mailto:' + to + (q ? '?' + q : '');
}
export const phonePayload = ({ number }) => 'tel:' + String(number).replace(/[^\d+*#]/g, '');
export const smsPayload = ({ number, message = '' }) => `SMSTO:${String(number).replace(/[^\d+]/g, '')}:${message}`;

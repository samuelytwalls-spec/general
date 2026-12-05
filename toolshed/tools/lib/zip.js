// ZIP archive writer and reader, and CRC-32 (pure, no DOM). Deflate uses the platform's
// CompressionStream / DecompressionStream ('deflate-raw'), available in browsers and Node 18+.
// Supports stored (0) and deflated (8) entries; no encryption, no ZIP64, no multi-disk archives.

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

/** CRC-32 (IEEE) of bytes. Pass the previous result as `crc` to continue over several chunks. */
export function crc32(bytes, crc = 0) {
  let c = (crc ^ 0xFFFFFFFF) >>> 0;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

async function pipe(bytes, stream) {
  const out = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}
export const deflateRaw = bytes => pipe(bytes, new CompressionStream('deflate-raw'));
export const inflateRaw = bytes => pipe(bytes, new DecompressionStream('deflate-raw'));

/** Largest entry extractEntry will unpack, to keep a hostile archive from exhausting memory. */
export const MAX_ENTRY_SIZE = 1024 * 1024 * 1024;

/** Inflate, but stop as soon as the output would exceed `limit` bytes (zip bomb guard). */
export async function inflateRawLimited(bytes, limit) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const out = new Uint8Array(limit);
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return out.subarray(0, n);
    if (n + value.length > limit) { reader.cancel().catch(() => {}); throw new RangeError('larger than declared'); }
    out.set(value, n); n += value.length;
  }
}

const METHODS = { 0: 'stored', 1: 'shrunk', 6: 'imploded', 8: 'deflate', 9: 'deflate64', 12: 'bzip2', 14: 'LZMA', 93: 'zstd', 95: 'xz', 98: 'PPMd', 99: 'AES encryption' };
export const methodName = m => METHODS[m] || `method ${m}`;

function dosDateTime(d) {
  const y = d.getFullYear();
  if (y < 1980) return { date: (1 << 5) | 1, time: 0 }; // 1980-01-01, the earliest DOS date
  return {
    date: ((Math.min(y, 2107) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
  };
}
function fromDos(date, time) {
  return new Date(1980 + (date >> 9), ((date >> 5) & 15) - 1, date & 31, time >> 11, (time >> 5) & 63, (time & 31) * 2);
}

/**
 * Build a ZIP archive. files: [{ name, data: Uint8Array, date?: Date }]. A name ending in '/' is a folder.
 * method: 'deflate' (an entry is stored anyway when deflating does not make it smaller) or 'store'.
 */
export async function createZip(files, { method = 'deflate' } = {}) {
  const enc = new TextEncoder();
  const locals = [], centrals = [];
  let offset = 0;
  const seen = new Set();
  for (const f of files) {
    const name = String(f.name).replace(/\\/g, '/').replace(/^\/+/, '');
    if (!name) throw new Error('Every entry needs a name');
    if (seen.has(name)) throw new Error(`Duplicate entry name: ${name}`);
    seen.add(name);
    const data = f.data instanceof Uint8Array ? f.data : new Uint8Array(f.data ?? 0);
    const nameBytes = enc.encode(name);
    const crc = crc32(data);
    let body = data, m = 0;
    if (method === 'deflate' && data.length) {
      const d = await deflateRaw(data);
      if (d.length < data.length) { body = d; m = 8; }
    }
    if (body.length > 0xFFFFFFFE || data.length > 0xFFFFFFFE || offset > 0xFFFFFFFE) throw new Error('Archive too large: ZIP64 is not supported');
    const { date, time } = dosDateTime(f.date instanceof Date && !isNaN(f.date) ? f.date : new Date());
    const flags = 0x0800; // names are UTF-8
    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, flags, true); lv.setUint16(8, m, true);
    lv.setUint16(10, time, true); lv.setUint16(12, date, true); lv.setUint32(14, crc, true);
    lv.setUint32(18, body.length, true); lv.setUint32(22, data.length, true); lv.setUint16(26, nameBytes.length, true); lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);
    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, (3 << 8) | 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, flags, true);
    cv.setUint16(10, m, true); cv.setUint16(12, time, true); cv.setUint16(14, date, true); cv.setUint32(16, crc, true);
    cv.setUint32(20, body.length, true); cv.setUint32(24, data.length, true); cv.setUint16(28, nameBytes.length, true);
    const isDir = name.endsWith('/');
    cv.setUint32(38, ((isDir ? 0o40755 : 0o100644) << 16 | (isDir ? 0x10 : 0)) >>> 0, true); // Unix mode + MS-DOS dir bit
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    locals.push(local, body); centrals.push(central);
    offset += local.length + body.length;
  }
  if (files.length > 0xFFFE) throw new Error('Too many entries: ZIP64 is not supported');
  const cdSize = centrals.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true); ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + cdSize + 22);
  let p = 0;
  for (const part of [...locals, ...centrals, end]) { out.set(part, p); p += part.length; }
  return out;
}

function decodeName(bytes, utf8Flag) {
  if (utf8Flag) return new TextDecoder().decode(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { return String.fromCharCode(...bytes); }
}

/**
 * Read the central directory of a ZIP archive. Returns entries:
 * { name, size, compressedSize, method, crc, date, isDir, encrypted, offset }.
 * Throws a clear error for files that are not ZIPs, ZIP64 and multi-disk archives.
 */
export function readZip(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 22 - 0xFFFF); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Not a ZIP archive (no end-of-central-directory record found)');
  if (eocd >= 20 && dv.getUint32(eocd - 20, true) === 0x07064b50) throw new Error('ZIP64 archives are not supported');
  const disk = dv.getUint16(eocd + 4, true), cdDisk = dv.getUint16(eocd + 6, true);
  const count = dv.getUint16(eocd + 10, true);
  const cdSize = dv.getUint32(eocd + 12, true), cdOffset = dv.getUint32(eocd + 16, true);
  if (count === 0xFFFF || cdSize === 0xFFFFFFFF || cdOffset === 0xFFFFFFFF) throw new Error('ZIP64 archives are not supported');
  if (disk !== 0 || cdDisk !== 0) throw new Error('Multi-part (split) ZIP archives are not supported');
  if (cdOffset + cdSize > eocd) throw new Error('Corrupt ZIP archive: central directory is out of bounds');
  const entries = [];
  let p = cdOffset;
  for (let i = 0; i < count; i++) {
    if (p + 46 > u8.length || dv.getUint32(p, true) !== 0x02014b50) throw new Error('Corrupt ZIP archive: bad central directory entry');
    const flags = dv.getUint16(p + 8, true), method = dv.getUint16(p + 10, true);
    const time = dv.getUint16(p + 12, true), date = dv.getUint16(p + 14, true);
    const crc = dv.getUint32(p + 16, true), compressedSize = dv.getUint32(p + 20, true), size = dv.getUint32(p + 24, true);
    const nLen = dv.getUint16(p + 28, true), xLen = dv.getUint16(p + 30, true), cLen = dv.getUint16(p + 32, true);
    const offset = dv.getUint32(p + 42, true);
    if (compressedSize === 0xFFFFFFFF || size === 0xFFFFFFFF || offset === 0xFFFFFFFF) throw new Error('ZIP64 archives are not supported');
    const name = decodeName(u8.subarray(p + 46, p + 46 + nLen), flags & 0x0800);
    entries.push({ name, size, compressedSize, method, crc, date: fromDos(date, time), isDir: name.endsWith('/'), encrypted: !!(flags & 1) || method === 99, offset });
    p += 46 + nLen + xLen + cLen;
  }
  return entries;
}

/** Decompress one entry (from readZip) and verify its CRC-32. */
export async function extractEntry(bytes, entry) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (entry.encrypted) throw new Error(`${entry.name}: encrypted entries are not supported`);
  if (entry.method !== 0 && entry.method !== 8) throw new Error(`${entry.name}: compression ${methodName(entry.method)} is not supported (only stored and deflate)`);
  const p = entry.offset;
  if (p + 30 > u8.length || dv.getUint32(p, true) !== 0x04034b50) throw new Error(`${entry.name}: corrupt local header`);
  const start = p + 30 + dv.getUint16(p + 26, true) + dv.getUint16(p + 28, true);
  if (start + entry.compressedSize > u8.length) throw new Error(`${entry.name}: data is truncated`);
  const raw = u8.subarray(start, start + entry.compressedSize);
  if (entry.size > MAX_ENTRY_SIZE) throw new Error(`${entry.name}: too large to extract in the browser (over 1 GB)`);
  let data;
  try { data = entry.method === 8 ? await inflateRawLimited(raw, entry.size) : raw.slice(); }
  catch (e) {
    if (e instanceof RangeError) throw new Error(`${entry.name}: expands beyond its declared size, so it was not extracted (possible zip bomb)`);
    throw new Error(`${entry.name}: compressed data is corrupt`);
  }
  if (data.length !== entry.size || crc32(data) !== entry.crc) throw new Error(`${entry.name}: CRC or size check failed, the data is corrupt`);
  return data;
}

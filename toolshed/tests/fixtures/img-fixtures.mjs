// Generates small image fixtures in Node for unit and smoke tests: PNGs (with optional text
// chunks) and EXIF blocks that can be spliced into a JPEG.
import { deflateSync } from 'node:zlib';

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(buf) { let c = 0xFFFFFFFF; for (const b of buf) c = CRC[(c ^ b) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0); out.write(type, 4, 'latin1'); Buffer.from(data).copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

/**
 * An RGBA PNG of w×h. `pixel(x, y)` returns [r, g, b, a] (default opaque red).
 * `text` adds tEXt chunks: { keyword: value }.
 */
export function makePng(w, h, { pixel = () => [255, 0, 0, 255], text = {} } = {}) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(pixel(x, y), y * (w * 4 + 1) + 1 + x * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), chunk('IHDR', ihdr),
    ...Object.entries(text).map(([k, v]) => chunk('tEXt', Buffer.from(k + '\0' + v, 'latin1'))),
    chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Width and height of a PNG buffer. */
export const pngSize = b => ({ width: b.readUInt32BE(16), height: b.readUInt32BE(20) });

// ---------- EXIF ----------
const SIZE = { 2: 1, 3: 2, 4: 4, 5: 8 };
function encode(type, value, le) {
  if (type === 2) return Buffer.from(value + '\0', 'latin1');
  const vals = [value].flat(), b = Buffer.alloc(SIZE[type] * vals.length);
  vals.forEach((v, i) => {
    const p = i * SIZE[type];
    if (type === 3) le ? b.writeUInt16LE(v, p) : b.writeUInt16BE(v, p);
    else if (type === 4) le ? b.writeUInt32LE(v, p) : b.writeUInt32BE(v, p);
    else { const [n, d] = v; le ? (b.writeUInt32LE(n, p), b.writeUInt32LE(d, p + 4)) : (b.writeUInt32BE(n, p), b.writeUInt32BE(d, p + 4)); }
  });
  return b;
}
/**
 * A TIFF block with IFD0 and optional Exif and GPS sub-IFDs. Each IFD is a list of
 * [tag, type, value] (type 2 ASCII, 3 SHORT, 4 LONG, 5 RATIONAL given as [num, den] pairs).
 */
export function makeTiff({ ifd0 = [], exif = [], gps = [] }, { le = false } = {}) {
  const ifds = [[...ifd0], exif, gps];
  if (exif.length) ifds[0].push([0x8769, 4, 0]);
  if (gps.length) ifds[0].push([0x8825, 4, 0]);
  const enc = ifds.map(list => list.map(([tag, type, value]) => ({ tag, type, data: encode(type, value, le), count: type === 2 ? value.length + 1 : [value].flat().length })));
  const sizes = enc.map(list => list.length ? 2 + 12 * list.length + 4 + list.reduce((n, e) => n + (e.data.length > 4 ? e.data.length + (e.data.length & 1) : 0), 0) : 0);
  const offs = [8, 8 + sizes[0], 8 + sizes[0] + sizes[1]];
  for (const e of enc[0]) { if (e.tag === 0x8769) e.data = encode(4, offs[1], le); if (e.tag === 0x8825) e.data = encode(4, offs[2], le); }
  const out = Buffer.alloc(8 + sizes.reduce((a, b) => a + b, 0));
  out.write(le ? 'II' : 'MM', 0, 'latin1');
  const u16 = (v, p) => le ? out.writeUInt16LE(v, p) : out.writeUInt16BE(v, p);
  const u32 = (v, p) => le ? out.writeUInt32LE(v, p) : out.writeUInt32BE(v, p);
  u16(42, 2); u32(8, 4);
  enc.forEach((list, k) => {
    if (!list.length) return;
    let p = offs[k], data = p + 2 + 12 * list.length + 4;
    u16(list.length, p); p += 2;
    for (const e of list) {
      u16(e.tag, p); u16(e.type, p + 2); u32(e.count, p + 4);
      if (e.data.length <= 4) e.data.copy(out, p + 8);
      else { u32(data, p + 8); e.data.copy(out, data); data += e.data.length + (e.data.length & 1); }
      p += 12;
    }
    u32(0, p);
  });
  return out;
}

/** Sample camera EXIF: Make, Model, Orientation, Software, date, exposure, ISO, focal length, GPS. */
export function sampleTiff(opts) {
  return makeTiff({
    ifd0: [[0x010F, 2, 'TestCam'], [0x0110, 2, 'Model X100'], [0x0112, 3, 6], [0x0131, 2, 'Toolshed 1.0']],
    exif: [[0x9003, 2, '2024:05:06 07:08:09'], [0x829A, 5, [[1, 250]]], [0x829D, 5, [[28, 10]]], [0x8827, 3, 400], [0x920A, 5, [[42, 10]]]],
    gps: [[1, 2, 'N'], [2, 5, [[51, 1], [30, 1], [0, 1]]], [3, 2, 'W'], [4, 5, [[0, 1], [7, 1], [3960, 100]]]],
  }, opts);
}

/** Insert an APP1 EXIF segment right after the SOI marker of a JPEG. */
export function insertExif(jpeg, tiff) {
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const head = Buffer.from([0xFF, 0xE1, 0, 0]); head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), head, body, jpeg.subarray(2)]);
}

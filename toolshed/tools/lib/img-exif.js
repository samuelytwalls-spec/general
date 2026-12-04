// Pure image metadata readers (no DOM): EXIF in JPEG / PNG / WebP, PNG text chunks, and which
// other metadata blocks (XMP, ICC profile, IPTC, comments) a file carries.

const ascii = (b, start, end) => String.fromCharCode(...b.subarray(start, end));
const u16be = (b, i) => (b[i] << 8) | b[i + 1];
const u32be = (b, i) => ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
const u32le = (b, i) => b[i] + (b[i + 1] << 8) + (b[i + 2] << 16) + ((b[i + 3] << 24) >>> 0);

const TAGS = {
  ifd0: { 0x010F: 'Make', 0x0110: 'Model', 0x0112: 'Orientation', 0x0131: 'Software', 0x0132: 'DateTime', 0x013B: 'Artist', 0x8298: 'Copyright', 0x010E: 'ImageDescription' },
  exif: { 0x9003: 'DateTimeOriginal', 0x829A: 'ExposureTime', 0x829D: 'FNumber', 0x8827: 'ISO', 0x920A: 'FocalLength', 0xA405: 'FocalLengthIn35mmFilm', 0xA434: 'LensModel', 0x9209: 'Flash', 0xA002: 'PixelXDimension', 0xA003: 'PixelYDimension' },
  gps: { 0x0001: 'GPSLatitudeRef', 0x0002: 'GPSLatitude', 0x0003: 'GPSLongitudeRef', 0x0004: 'GPSLongitude', 0x0005: 'GPSAltitudeRef', 0x0006: 'GPSAltitude' },
};
const TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8 };

/**
 * Parse a TIFF/EXIF block (starting at the "II"/"MM" byte-order mark). Returns named tags, with
 * GPSLatitude/GPSLongitude converted to signed decimal degrees, plus `tagCount`. Unknown tags are
 * counted but not named. Returns null when the block is not TIFF.
 */
export function parseTiff(bytes) {
  if (bytes.length < 8) return null;
  const mark = ascii(bytes, 0, 2);
  if (mark !== 'II' && mark !== 'MM') return null;
  const le = mark === 'II';
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint16(2, le) !== 42) return null;
  const out = {}; let tagCount = 0;
  const seen = new Set();
  const readIfd = (offset, names) => {
    if (seen.has(offset) || offset + 2 > bytes.length) return {};
    seen.add(offset);
    const raw = {};
    const n = view.getUint16(offset, le);
    for (let i = 0; i < n; i++) {
      const e = offset + 2 + i * 12;
      if (e + 12 > bytes.length) break;
      const tag = view.getUint16(e, le), type = view.getUint16(e + 2, le), count = view.getUint32(e + 4, le);
      const size = (TYPE_SIZE[type] || 0) * count;
      if (!size) continue;
      const at = size > 4 ? view.getUint32(e + 8, le) : e + 8;
      if (at + size > bytes.length) continue;
      tagCount++;
      raw[tag] = readValue(view, bytes, at, type, count, le);
      if (names[tag]) out[names[tag]] = raw[tag];
    }
    return raw;
  };
  const ifd0 = readIfd(view.getUint32(4, le), TAGS.ifd0);
  if (typeof ifd0[0x8769] === 'number') readIfd(ifd0[0x8769], TAGS.exif);
  if (typeof ifd0[0x8825] === 'number') {
    readIfd(ifd0[0x8825], TAGS.gps);
    for (const k of ['Latitude', 'Longitude']) {
      const v = out['GPS' + k];
      if (Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)) {
        const deg = v[0] + v[1] / 60 + v[2] / 3600;
        out['GPS' + k] = /[SW]/i.test(out[`GPS${k}Ref`] || '') ? -deg : deg;
      } else delete out['GPS' + k];
    }
    if (typeof out.GPSAltitude === 'number' && out.GPSAltitudeRef === 1) out.GPSAltitude = -out.GPSAltitude;
  }
  for (const k of Object.keys(out)) if (k.endsWith('Ref')) delete out[k];
  out.tagCount = tagCount;
  return out;
}
function readValue(view, bytes, at, type, count, le) {
  if (type === 2) return ascii(bytes, at, at + count).replace(/\0[\s\S]*$/, '').trim();
  if (type === 1 || type === 6 || type === 7) return count === 1 ? bytes[at] : bytes.slice(at, at + count);
  const vals = [];
  for (let i = 0; i < count; i++) {
    const p = at + i * TYPE_SIZE[type];
    if (type === 3) vals.push(view.getUint16(p, le));
    else if (type === 8) vals.push(view.getInt16(p, le));
    else if (type === 4) vals.push(view.getUint32(p, le));
    else if (type === 9) vals.push(view.getInt32(p, le));
    else if (type === 5) { const d = view.getUint32(p + 4, le); vals.push(d ? view.getUint32(p, le) / d : NaN); }
    else if (type === 10) { const d = view.getInt32(p + 4, le); vals.push(d ? view.getInt32(p, le) / d : NaN); }
  }
  return count === 1 ? vals[0] : vals;
}

const EXIF_HEADER = [0x45, 0x78, 0x69, 0x66, 0, 0]; // "Exif\0\0"
const startsWith = (b, sig, at = 0) => sig.every((v, i) => b[at + i] === v);
const startsWithText = (b, s, at = 0) => b.length >= at + s.length && ascii(b, at, at + s.length) === s;

function emptyInfo(format) {
  return { format, width: null, height: null, exif: null, xmp: false, icc: false, iptc: false, comment: null, text: [] };
}

/** Read JPEG markers up to the image data. */
export function parseJpeg(b) {
  const info = emptyInfo('jpeg');
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xFF) break;
    const m = b[i + 1];
    if (m === 0xFF) { i++; continue; }
    if (m === 0xD8 || m === 0x01 || (m >= 0xD0 && m <= 0xD7)) { i += 2; continue; }
    if (m === 0xD9 || m === 0xDA) break;
    const len = u16be(b, i + 2), seg = b.subarray(i + 4, Math.min(b.length, i + 2 + len));
    if (m === 0xE1 && startsWith(seg, EXIF_HEADER)) info.exif = parseTiff(seg.subarray(6)) || info.exif;
    else if (m === 0xE1 && /ns\.adobe\.com\/xap/.test(ascii(seg, 0, Math.min(seg.length, 40)))) info.xmp = true;
    else if (m === 0xE2 && startsWithText(seg, 'ICC_PROFILE')) info.icc = true;
    else if (m === 0xED && startsWithText(seg, 'Photoshop 3.0')) info.iptc = true;
    else if (m === 0xFE) info.comment = new TextDecoder().decode(seg);
    else if ((m >= 0xC0 && m <= 0xCF) && m !== 0xC4 && m !== 0xC8 && m !== 0xCC && seg.length >= 5) { info.height = u16be(seg, 1); info.width = u16be(seg, 3); }
    i += 2 + len;
  }
  return info;
}

/**
 * Read PNG chunks. Text chunks become { keyword, text } (tEXt, uncompressed iTXt) or
 * { keyword, compressed: Uint8Array } (zTXt, compressed iTXt: zlib data the caller may inflate).
 */
export function parsePng(b) {
  const info = emptyInfo('png');
  info.chunks = [];
  let i = 8;
  const latin1 = s => new TextDecoder('latin1').decode(s);
  while (i + 8 <= b.length) {
    const len = u32be(b, i), type = ascii(b, i + 4, i + 8), d = b.subarray(i + 8, Math.min(b.length, i + 8 + len));
    info.chunks.push(type);
    if (type === 'IHDR' && d.length >= 8) { info.width = u32be(d, 0); info.height = u32be(d, 4); }
    else if (type === 'tEXt' || type === 'zTXt' || type === 'iTXt') {
      const z = d.indexOf(0);
      if (z > 0) {
        const keyword = latin1(d.subarray(0, z));
        if (type === 'tEXt') info.text.push({ keyword, text: latin1(d.subarray(z + 1)) });
        else if (type === 'zTXt') info.text.push({ keyword, compressed: d.slice(z + 2) });
        else {
          const flag = d[z + 1], lang = d.indexOf(0, z + 3), tkw = d.indexOf(0, lang + 1);
          const body = d.subarray(tkw + 1);
          if (flag) info.text.push({ keyword, compressed: body.slice(), utf8: true });
          else info.text.push({ keyword, text: new TextDecoder().decode(body) });
        }
      }
      if (/^XML:com\.adobe\.xmp$/.test(info.text.at(-1)?.keyword)) info.xmp = true;
    }
    else if (type === 'eXIf') info.exif = parseTiff(d);
    else if (type === 'iCCP') info.icc = true;
    else if (type === 'IEND') break;
    i += 12 + len;
  }
  return info;
}

/** Read WebP RIFF chunks (VP8X canvas size, EXIF, XMP, ICCP). */
export function parseWebp(b) {
  const info = emptyInfo('webp');
  let i = 12;
  while (i + 8 <= b.length) {
    const type = ascii(b, i, i + 4), len = u32le(b, i + 4), d = b.subarray(i + 8, Math.min(b.length, i + 8 + len));
    if (type === 'VP8X' && d.length >= 10) { info.width = 1 + d[4] + (d[5] << 8) + (d[6] << 16); info.height = 1 + d[7] + (d[8] << 8) + (d[9] << 16); }
    else if (type === 'VP8 ' && d.length >= 10) { info.width = (d[6] | (d[7] << 8)) & 0x3FFF; info.height = (d[8] | (d[9] << 8)) & 0x3FFF; }
    else if (type === 'VP8L' && d.length >= 5) { const v = u32le(d, 1); info.width = (v & 0x3FFF) + 1; info.height = ((v >> 14) & 0x3FFF) + 1; }
    else if (type === 'EXIF') info.exif = parseTiff(startsWith(d, EXIF_HEADER) ? d.subarray(6) : d);
    else if (type === 'XMP ') info.xmp = true;
    else if (type === 'ICCP') info.icc = true;
    i += 8 + len + (len & 1);
  }
  return info;
}

/** Detect the format from the bytes and read its metadata. */
export function inspectImage(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (startsWith(b, [0xFF, 0xD8])) return parseJpeg(b);
  if (startsWith(b, [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])) return parsePng(b);
  if (startsWithText(b, 'RIFF') && startsWithText(b, 'WEBP', 8)) return parseWebp(b);
  if (startsWithText(b, 'GIF8')) { const info = emptyInfo('gif'); info.width = b[6] | (b[7] << 8); info.height = b[8] | (b[9] << 8); return info; }
  return emptyInfo('other');
}

/** Human-readable list of the metadata blocks found, e.g. ['EXIF (12 tags)', 'GPS location']. */
export function metadataSummary(info) {
  const out = [];
  if (info.exif) {
    out.push(`EXIF (${info.exif.tagCount} tags)`);
    if ('GPSLatitude' in info.exif || 'GPSLongitude' in info.exif) out.push('GPS location');
    if (info.exif.Make || info.exif.Model) out.push('Camera make/model');
    if (info.exif.DateTimeOriginal || info.exif.DateTime) out.push('Date and time');
  }
  if (info.xmp) out.push('XMP');
  if (info.iptc) out.push('IPTC');
  if (info.icc) out.push('ICC color profile');
  if (info.comment) out.push('Comment');
  if (info.text.length) out.push(`PNG text (${info.text.length})`);
  return out;
}

const ORIENTATION = ['', 'Normal', 'Mirrored horizontally', 'Rotated 180°', 'Mirrored vertically', 'Mirrored, rotated 90° CCW', 'Rotated 90° CW', 'Mirrored, rotated 90° CW', 'Rotated 90° CCW'];
const r = (x, d) => String(Math.round(x * 10 ** d) / 10 ** d);
export function formatExposure(sec) {
  if (!Number.isFinite(sec) || sec <= 0) return '';
  return sec >= 1 ? r(sec, 1) + ' s' : '1/' + Math.round(1 / sec) + ' s';
}
/** EXIF tags as [label, value] rows for display. */
export function exifRows(t) {
  if (!t) return [];
  const rows = [];
  const add = (label, v) => { if (v !== undefined && v !== '' && v !== null) rows.push([label, String(v)]); };
  add('Camera make', t.Make); add('Camera model', t.Model); add('Lens', t.LensModel);
  add('Date taken', t.DateTimeOriginal); add('Date modified', t.DateTime);
  if (t.Orientation) add('Orientation', `${t.Orientation} (${ORIENTATION[t.Orientation] || 'unknown'})`);
  if (t.ExposureTime) add('Exposure', formatExposure(t.ExposureTime));
  if (t.FNumber) add('Aperture', 'f/' + r(t.FNumber, 1));
  add('ISO', Array.isArray(t.ISO) ? t.ISO[0] : t.ISO);
  if (t.FocalLength) add('Focal length', r(t.FocalLength, 1) + ' mm' + (t.FocalLengthIn35mmFilm ? ` (${t.FocalLengthIn35mmFilm} mm in 35 mm terms)` : ''));
  add('Software', t.Software); add('Artist', t.Artist); add('Copyright', t.Copyright); add('Description', t.ImageDescription);
  if (Number.isFinite(t.GPSLatitude) && Number.isFinite(t.GPSLongitude)) add('GPS location', `${t.GPSLatitude.toFixed(6)}, ${t.GPSLongitude.toFixed(6)}`);
  if (Number.isFinite(t.GPSAltitude)) add('GPS altitude', r(t.GPSAltitude, 1) + ' m');
  return rows;
}

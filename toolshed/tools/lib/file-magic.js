// File type detection from magic bytes, and hex dumps (pure, no DOM).

const ascii = (u8, at, len) => String.fromCharCode(...u8.subarray(at, at + len));
const starts = (u8, sig, at = 0) => sig.every((b, i) => b === null || u8[at + i] === b);
const has = (u8, text, limit = u8.length) => {
  const t = [...text].map(c => c.charCodeAt(0));
  outer: for (let i = 0; i + t.length <= Math.min(u8.length, limit); i++) {
    for (let j = 0; j < t.length; j++) if (u8[i + j] !== t[j]) continue outer;
    return true;
  }
  return false;
};
const T = (name, mime, ext) => ({ name, mime, ext });

function zipKind(u8) {
  // Look at the first entries' names (and an ODF/EPUB 'mimetype' entry) to tell Office formats apart.
  if (ascii(u8, 30, 8) === 'mimetype') {
    const m = ascii(u8, 38, 60);
    if (m.startsWith('application/epub+zip')) return T('EPUB e-book', 'application/epub+zip', 'epub');
    if (m.startsWith('application/vnd.oasis.opendocument.text')) return T('OpenDocument text', 'application/vnd.oasis.opendocument.text', 'odt');
    if (m.startsWith('application/vnd.oasis.opendocument.spreadsheet')) return T('OpenDocument spreadsheet', 'application/vnd.oasis.opendocument.spreadsheet', 'ods');
    if (m.startsWith('application/vnd.oasis.opendocument.presentation')) return T('OpenDocument presentation', 'application/vnd.oasis.opendocument.presentation', 'odp');
  }
  if (has(u8, 'word/')) return T('Word document (DOCX)', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'docx');
  if (has(u8, 'xl/')) return T('Excel workbook (XLSX)', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'xlsx');
  if (has(u8, 'ppt/')) return T('PowerPoint presentation (PPTX)', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'pptx');
  if (has(u8, 'AndroidManifest.xml')) return T('Android package (APK)', 'application/vnd.android.package-archive', 'apk');
  if (has(u8, 'META-INF/MANIFEST.MF')) return T('Java archive (JAR)', 'application/java-archive', 'jar');
  return T('ZIP archive', 'application/zip', 'zip');
}

function ftypKind(brand) {
  const b = brand.trim();
  if (['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx'].includes(b)) return T('HEIC image', 'image/heic', 'heic');
  if (b === 'mif1' || b === 'msf1') return T('HEIF image', 'image/heif', 'heif');
  if (b === 'avif' || b === 'avis') return T('AVIF image', 'image/avif', 'avif');
  if (b === 'qt') return T('QuickTime movie', 'video/quicktime', 'mov');
  if (b === 'M4A' || b === 'M4B') return T('MPEG-4 audio (M4A)', 'audio/mp4', 'm4a');
  if (b.startsWith('3gp') || b.startsWith('3g2')) return T('3GPP video', 'video/3gpp', '3gp');
  if (b === 'crx') return T('Canon raw image (CR3)', 'image/x-canon-cr3', 'cr3');
  return T('MPEG-4 video', 'video/mp4', 'mp4');
}

/**
 * Detect a file's type from its first bytes (pass at least 4 KB for ZIP-based formats).
 * Returns { name, mime, ext } or null when the signature is unknown.
 */
export function detectType(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (u8.length < 2) return null;
  if (starts(u8, [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])) return T('PNG image', 'image/png', 'png');
  if (starts(u8, [0xFF, 0xD8, 0xFF])) return T('JPEG image', 'image/jpeg', 'jpg');
  if (ascii(u8, 0, 6) === 'GIF87a' || ascii(u8, 0, 6) === 'GIF89a') return T('GIF image', 'image/gif', 'gif');
  if (ascii(u8, 0, 4) === 'RIFF') {
    const f = ascii(u8, 8, 4);
    if (f === 'WEBP') return T('WebP image', 'image/webp', 'webp');
    if (f === 'WAVE') return T('WAV audio', 'audio/wav', 'wav');
    if (f === 'AVI ') return T('AVI video', 'video/x-msvideo', 'avi');
  }
  if (ascii(u8, 0, 5) === '%PDF-') return T('PDF document', 'application/pdf', 'pdf');
  if (starts(u8, [0x50, 0x4B, 0x03, 0x04]) || starts(u8, [0x50, 0x4B, 0x05, 0x06])) return zipKind(u8);
  if (starts(u8, [0x1F, 0x8B])) return T('GZIP archive', 'application/gzip', 'gz');
  if (ascii(u8, 0, 3) === 'BZh') return T('BZIP2 archive', 'application/x-bzip2', 'bz2');
  if (starts(u8, [0xFD, 0x37, 0x7A, 0x58, 0x5A, 0x00])) return T('XZ archive', 'application/x-xz', 'xz');
  if (starts(u8, [0x28, 0xB5, 0x2F, 0xFD])) return T('Zstandard archive', 'application/zstd', 'zst');
  if (starts(u8, [0x37, 0x7A, 0xBC, 0xAF, 0x27, 0x1C])) return T('7-Zip archive', 'application/x-7z-compressed', '7z');
  if (ascii(u8, 0, 6) === 'Rar!\x1a\x07') return T('RAR archive', 'application/vnd.rar', 'rar');
  if (ascii(u8, 257, 5) === 'ustar') return T('TAR archive', 'application/x-tar', 'tar');
  if (ascii(u8, 4, 4) === 'ftyp') return ftypKind(ascii(u8, 8, 4));
  if (starts(u8, [0x1A, 0x45, 0xDF, 0xA3])) return has(u8, 'webm', 64) ? T('WebM video', 'video/webm', 'webm') : T('Matroska video', 'video/x-matroska', 'mkv');
  if (ascii(u8, 0, 4) === 'OggS') return has(u8, 'OpusHead', 64) ? T('Ogg Opus audio', 'audio/ogg', 'opus') : has(u8, '\x80theora', 64) ? T('Ogg video', 'video/ogg', 'ogv') : T('Ogg audio', 'audio/ogg', 'ogg');
  if (ascii(u8, 0, 4) === 'fLaC') return T('FLAC audio', 'audio/flac', 'flac');
  if (ascii(u8, 0, 3) === 'ID3') return T('MP3 audio', 'audio/mpeg', 'mp3');
  if (u8[0] === 0xFF && (u8[1] & 0xF6) === 0xF0) return T('AAC audio (ADTS)', 'audio/aac', 'aac');
  if (u8[0] === 0xFF && (u8[1] & 0xE0) === 0xE0 && (u8[1] & 0x06) !== 0) return T('MP3 audio', 'audio/mpeg', 'mp3');
  if (ascii(u8, 0, 4) === 'MThd') return T('MIDI audio', 'audio/midi', 'mid');
  if (ascii(u8, 0, 4) === 'FORM' && ascii(u8, 8, 4).startsWith('AIF')) return T('AIFF audio', 'audio/aiff', 'aiff');
  if (starts(u8, [0x7F, 0x45, 0x4C, 0x46])) return T('ELF executable (Linux)', 'application/x-elf', '');
  if (ascii(u8, 0, 2) === 'MZ') return T('Windows executable (EXE/DLL)', 'application/vnd.microsoft.portable-executable', 'exe');
  if (starts(u8, [0xFE, 0xED, 0xFA, 0xCE]) || starts(u8, [0xFE, 0xED, 0xFA, 0xCF]) || starts(u8, [0xCE, 0xFA, 0xED, 0xFE]) || starts(u8, [0xCF, 0xFA, 0xED, 0xFE]))
    return T('Mach-O executable (macOS)', 'application/x-mach-binary', '');
  if (starts(u8, [0xCA, 0xFE, 0xBA, 0xBE])) return T('Java class or Mach-O universal binary', 'application/octet-stream', '');
  if (ascii(u8, 0, 4) === '\0asm') return T('WebAssembly module', 'application/wasm', 'wasm');
  if (ascii(u8, 0, 16) === 'SQLite format 3\0') return T('SQLite database', 'application/vnd.sqlite3', 'sqlite');
  if (starts(u8, [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1])) return T('Legacy Microsoft Office document (DOC/XLS/PPT/MSI)', 'application/x-ole-storage', '');
  if (ascii(u8, 0, 2) === 'BM' && u8.length >= 14) return T('BMP image', 'image/bmp', 'bmp');
  if (starts(u8, [0x00, 0x00, 0x01, 0x00])) return T('Windows icon', 'image/x-icon', 'ico');
  if (ascii(u8, 0, 4) === 'II*\0' || ascii(u8, 0, 4) === 'MM\0*') return T('TIFF image', 'image/tiff', 'tif');
  if (ascii(u8, 0, 4) === '8BPS') return T('Photoshop document', 'image/vnd.adobe.photoshop', 'psd');
  if (ascii(u8, 0, 4) === 'wOFF') return T('WOFF font', 'font/woff', 'woff');
  if (ascii(u8, 0, 4) === 'wOF2') return T('WOFF2 font', 'font/woff2', 'woff2');
  if (ascii(u8, 0, 4) === 'OTTO') return T('OpenType font', 'font/otf', 'otf');
  if (starts(u8, [0x00, 0x01, 0x00, 0x00, 0x00])) return T('TrueType font', 'font/ttf', 'ttf');
  if (ascii(u8, 0, 5) === '{\\rtf') return T('Rich Text document', 'application/rtf', 'rtf');
  return textKind(u8);
}

function textKind(u8) {
  let i = 0;
  if (starts(u8, [0xEF, 0xBB, 0xBF])) i = 3;
  else if (starts(u8, [0xFF, 0xFE]) || starts(u8, [0xFE, 0xFF])) return T('UTF-16 text', 'text/plain', 'txt');
  const sample = u8.subarray(i, Math.min(u8.length, 4096));
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(sample.length === 4096 ? sample.subarray(0, 4090) : sample); }
  catch { return null; }
  if (/[\0-\x08\x0E-\x1F]/.test(text)) return null;
  const head = text.trimStart().slice(0, 512).toLowerCase();
  if (head.startsWith('<?xml') && head.includes('<svg') || head.startsWith('<svg')) return T('SVG image', 'image/svg+xml', 'svg');
  if (head.startsWith('<!doctype html') || head.startsWith('<html')) return T('HTML document', 'text/html', 'html');
  if (head.startsWith('<?xml')) return T('XML document', 'application/xml', 'xml');
  if (/^[[{]/.test(head)) { try { JSON.parse(text); return T('JSON', 'application/json', 'json'); } catch { /* not JSON */ } }
  if (head.startsWith('#!')) return T('Script (shebang)', 'text/plain', '');
  return T('Plain text (UTF-8)', 'text/plain', 'txt');
}

/** Classic hex dump: offset, 16 hex bytes, ASCII column. */
export function hexDump(bytes, { offset = 0, width = 16 } = {}) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const lines = [];
  for (let i = 0; i < u8.length; i += width) {
    const chunk = u8.subarray(i, i + width);
    const hex = [...chunk].map(b => b.toString(16).padStart(2, '0'));
    const half = Math.ceil(width / 2);
    const hexStr = (hex.slice(0, half).join(' ') + '  ' + hex.slice(half).join(' ')).padEnd(width * 3, ' ');
    const asc = [...chunk].map(b => b >= 0x20 && b < 0x7F ? String.fromCharCode(b) : '.').join('');
    lines.push(`${(offset + i).toString(16).padStart(8, '0')}  ${hexStr} |${asc}|`);
  }
  return lines.join('\n');
}

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectType, hexDump } from '../../tools/lib/file-magic.js';
import { createZip } from '../../tools/lib/zip.js';
import { encodeWav } from '../../tools/lib/audio-wav.js';
import { bytesToBase64, base64ToBytes } from '../../tools/lib/file-base64.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const bytes = (...parts) => {
  const out = [];
  for (const p of parts) typeof p === 'string' ? out.push(...[...p].map(c => c.charCodeAt(0))) : out.push(...p);
  return new Uint8Array([...out, ...new Array(64).fill(0)]);
};
const ext = b => detectType(b)?.ext;

test('detects images', () => {
  assert.equal(ext(bytes([0x89], 'PNG\r\n\x1a\n')), 'png');
  assert.equal(ext(bytes([0xFF, 0xD8, 0xFF, 0xE0])), 'jpg');
  assert.equal(ext(bytes('GIF89a')), 'gif');
  assert.equal(ext(bytes('RIFF', [1, 2, 3, 4], 'WEBPVP8 ')), 'webp');
  assert.equal(ext(bytes('BM', [0, 0, 0, 0])), 'bmp');
  assert.equal(ext(bytes('II*\0')), 'tif');
  assert.equal(ext(bytes([0, 0, 0, 0x1C], 'ftypheic')), 'heic');
  assert.equal(ext(bytes([0, 0, 0, 0x1C], 'ftypavif')), 'avif');
});
test('detects documents and archives', async () => {
  assert.equal(ext(bytes('%PDF-1.7\n')), 'pdf');
  assert.equal(ext(new Uint8Array(readFileSync(join(root, 'tests/fixtures/zip-sample.zip')))), 'zip');
  const docx = await createZip([{ name: '[Content_Types].xml', data: bytes('<Types/>') }, { name: 'word/document.xml', data: bytes('<w/>') }], { method: 'store' });
  assert.equal(ext(docx), 'docx');
  const xlsx = await createZip([{ name: '[Content_Types].xml', data: bytes('<Types/>') }, { name: 'xl/workbook.xml', data: bytes('<x/>') }], { method: 'store' });
  assert.equal(ext(xlsx), 'xlsx');
  const epub = await createZip([{ name: 'mimetype', data: new TextEncoder().encode('application/epub+zip') }], { method: 'store' });
  assert.equal(ext(epub), 'epub');
  assert.equal(ext(bytes([0x1F, 0x8B, 0x08])), 'gz');
  assert.equal(ext(bytes([0x37, 0x7A, 0xBC, 0xAF, 0x27, 0x1C])), '7z');
  const tar = new Uint8Array(600); tar.set(new TextEncoder().encode('ustar'), 257);
  assert.equal(ext(tar), 'tar');
  assert.equal(ext(bytes('SQLite format 3\0')), 'sqlite');
});
test('detects audio and video', () => {
  assert.equal(ext(bytes('ID3', [4, 0])), 'mp3');
  assert.equal(ext(bytes([0xFF, 0xFB, 0x90, 0x64])), 'mp3');
  assert.equal(ext(bytes([0xFF, 0xF1, 0x50, 0x80])), 'aac');
  assert.equal(ext(encodeWav([new Float32Array(10)], 8000)), 'wav');
  assert.equal(ext(bytes('OggS', [0, 2])), 'ogg');
  assert.equal(ext(bytes('fLaC')), 'flac');
  assert.equal(ext(bytes([0, 0, 0, 0x20], 'ftypisom')), 'mp4');
  assert.equal(ext(bytes([0, 0, 0, 0x20], 'ftypM4A ')), 'm4a');
  assert.equal(ext(bytes([0, 0, 0, 0x14], 'ftypqt  ')), 'mov');
  assert.equal(ext(bytes([0x1A, 0x45, 0xDF, 0xA3, 0x9F, 0x42, 0x82, 0x84], 'webm')), 'webm');
});
test('detects executables', () => {
  assert.match(detectType(bytes([0x7F], 'ELF', [2, 1])).name, /ELF/);
  assert.equal(ext(bytes('MZ', [0x90, 0])), 'exe');
  assert.match(detectType(bytes([0xCF, 0xFA, 0xED, 0xFE])).name, /Mach-O/);
  assert.equal(ext(bytes('\0asm', [1, 0, 0, 0])), 'wasm');
});
test('text heuristics and unknown binaries', () => {
  const t = s => detectType(new TextEncoder().encode(s));
  assert.equal(t('{"a":[1,2]}').ext, 'json');
  assert.equal(t('<svg xmlns="http://www.w3.org/2000/svg"></svg>').ext, 'svg');
  assert.equal(t('<!DOCTYPE html><title>x</title>').ext, 'html');
  assert.equal(t('hello, world\n').ext, 'txt');
  assert.equal(detectType(new Uint8Array([0x00, 0x13, 0x37, 0x99, 0x02, 0x00, 0xAB])), null);
  assert.equal(detectType(new Uint8Array([1])), null);
});
test('hex dump layout', () => {
  const d = hexDump(new TextEncoder().encode('Hello, hex dump!\n\0'));
  assert.equal(d, '00000000  48 65 6c 6c 6f 2c 20 68  65 78 20 64 75 6d 70 21 |Hello, hex dump!|\n' +
                  '00000010  0a 00                                            |..|');
  assert.equal(hexDump(new Uint8Array([0x41]), { offset: 0x200 }).slice(0, 13), '00000200  41 ');
});
test('base64 of binary data and data URLs', () => {
  const b = Uint8Array.from({ length: 256 }, (_, i) => i);
  const s = bytesToBase64(b);
  assert.deepEqual(base64ToBytes(s).bytes, b);
  assert.deepEqual(base64ToBytes(s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')).bytes, b);
  const r = base64ToBytes('data:image/png;base64,iVBO\nRw0K');
  assert.equal(r.mime, 'image/png');
  assert.deepEqual([...r.bytes], [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A]);
  assert.throws(() => base64ToBytes('ab$c'), /not Base64/);
  assert.throws(() => base64ToBytes('abcde'), /impossible length/);
  assert.throws(() => base64ToBytes('data:text/plain,hello'), /not Base64-encoded/);
  assert.throws(() => base64ToBytes('  '), /Paste some/);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, createZip, readZip, extractEntry } from '../../tools/lib/zip.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const fixture = name => new Uint8Array(readFileSync(join(root, 'tests/fixtures', name)));
const enc = s => new TextEncoder().encode(s);
const dec = b => new TextDecoder().decode(b);

test('crc32 known values and chaining', () => {
  assert.equal(crc32(enc('')), 0);
  assert.equal(crc32(enc('123456789')), 0xCBF43926);
  assert.equal(crc32(enc('The quick brown fox jumps over the lazy dog')), 0x414FA339);
  assert.equal(crc32(enc('6789'), crc32(enc('12345'))), 0xCBF43926);
});

const sample = () => [
  { name: 'hello.txt', data: enc('hello '.repeat(200)), date: new Date(2024, 4, 17, 13, 45, 30) },
  { name: 'dir/', data: new Uint8Array(0) },
  { name: 'dir/ünïcode ✓.bin', data: Uint8Array.from({ length: 300 }, (_, i) => (i * 7919) & 255) },
  { name: 'empty.txt', data: new Uint8Array(0) },
];

for (const method of ['deflate', 'store']) {
  test(`round-trip (${method}) through the reader`, async () => {
    const files = sample();
    const zip = await createZip(files, { method });
    const entries = readZip(zip);
    assert.deepEqual(entries.map(e => e.name), files.map(f => f.name));
    assert.equal(entries[0].method, method === 'deflate' ? 8 : 0);
    if (method === 'deflate') assert.ok(entries[0].compressedSize < entries[0].size);
    assert.equal(entries[0].date.getTime(), new Date(2024, 4, 17, 13, 45, 30).getTime());
    assert.ok(entries[1].isDir);
    for (let i = 0; i < files.length; i++) assert.deepEqual(await extractEntry(zip, entries[i]), files[i].data);
  });
}

test('archive passes system `unzip -t` (skipped when unzip is missing)', async t => {
  const has = spawnSync('unzip', ['-v'], { encoding: 'utf8' });
  if (has.error) return t.skip('unzip not installed');
  const dir = join(root, '.scratch/zip-test');
  mkdirSync(dir, { recursive: true });
  for (const method of ['deflate', 'store']) {
    const path = join(dir, `${method}.zip`);
    writeFileSync(path, await createZip(sample(), { method }));
    const r = spawnSync('unzip', ['-t', path], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /No errors detected/);
    const l = spawnSync('unzip', ['-Z1', path], { encoding: 'utf8' });
    assert.match(l.stdout, /dir\/ünïcode ✓\.bin/);
  }
});

test('reads an archive made by Info-ZIP', async () => {
  const zip = fixture('zip-sample.zip');
  const entries = readZip(zip);
  const byName = Object.fromEntries(entries.map(e => [e.name, e]));
  assert.ok(byName['readme.txt'] && byName['data/numbers.csv']);
  assert.equal(byName['readme.txt'].method, 8);
  assert.match(dec(await extractEntry(zip, byName['readme.txt'])), /^Toolshed ZIP fixture/);
  assert.equal(dec(await extractEntry(zip, byName['data/numbers.csv'])).split('\n')[0], 'n,square');
});

test('clear errors for encrypted, unsupported, corrupt and non-ZIP input', async () => {
  const enczip = fixture('zip-encrypted.zip');
  const [e] = readZip(enczip);
  assert.ok(e.encrypted);
  await assert.rejects(extractEntry(enczip, e), /encrypted entries are not supported/);
  const zip = await createZip([{ name: 'a.txt', data: enc('aaaa') }], { method: 'store' });
  const [a] = readZip(zip);
  await assert.rejects(extractEntry(zip, { ...a, method: 12 }), /compression bzip2 is not supported/);
  const bad = zip.slice(); bad[30 + 5] ^= 0xFF; // flip a data byte
  await assert.rejects(extractEntry(bad, a), /CRC or size check failed/);
  assert.throws(() => readZip(enc('just some text, not a zip')), /Not a ZIP archive/);
  const z64 = new Uint8Array(zip); new DataView(z64.buffer).setUint16(z64.length - 22 + 10, 0xFFFF, true);
  assert.throws(() => readZip(z64), /ZIP64 archives are not supported/);
});

test('stops an entry that expands beyond its declared size (zip bomb)', async () => {
  const big = new Uint8Array(8 * 1024 * 1024); // 8 MB of zeros deflates to a few KB
  const zip = await createZip([{ name: 'bomb.bin', data: big }], { method: 'deflate' });
  const [e] = readZip(zip);
  // Lie about the size, as a bomb does: the real data is far larger than declared.
  await assert.rejects(extractEntry(zip, { ...e, size: 1024 }), /expands beyond its declared size/);
  await assert.rejects(extractEntry(zip, { ...e, size: 2 ** 31 }), /too large to extract/);
  assert.equal((await extractEntry(zip, e)).length, big.length);
});

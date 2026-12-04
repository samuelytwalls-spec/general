// Functional browser checks for the media tools. Each receives a Playwright page already on the tool.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { encodeWav, parseWav } from '../../tools/lib/audio-wav.js';
import { readZip } from '../../tools/lib/zip.js';

async function choose(page, files) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.drop button').click()]);
  await chooser.setFiles(files);
}
async function downloadFrom(page, name) {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name, exact: true }).click()]);
  return { name: dl.suggestedFilename(), bytes: new Uint8Array(await readFile(await dl.path())) };
}
/** 1 s, mono, 22.05 kHz, 440 Hz sine at half amplitude. */
function tone() {
  const rate = 22050, s = Float32Array.from({ length: rate }, (_, i) => 0.5 * Math.sin(2 * Math.PI * 440 * i / rate));
  return { name: 'tone.wav', mimeType: 'audio/wav', buffer: Buffer.from(encodeWav([s], rate)) };
}
const peak16 = (bytes, info) => { const dv = new DataView(bytes.buffer, bytes.byteOffset + info.dataOffset, info.dataSize); let m = 0; for (let i = 0; i < dv.byteLength; i += 2) m = Math.max(m, Math.abs(dv.getInt16(i, true))); return m; };
const clip = ctx => join(ctx.fixtures, 'media-clip.webm');

export default {
  async 'audio-inspect'(page) {
    await choose(page, [tone()]);
    await page.waitForSelector('td:has-text("22050 Hz")');
    assert.match(await page.locator('table.kv').innerText(), /Duration\s+0:01\.000[\s\S]*Channels\s+1/);
    const inked = await page.locator('canvas[aria-label=Waveform]').evaluate(c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 3 && v));
    assert.ok(inked, 'waveform was drawn');
    assert.equal(await page.locator('audio').count(), 1);
  },
  async 'audio-trim'(page) {
    await choose(page, [tone()]);
    await page.waitForSelector('canvas[aria-label=Waveform]');
    // Clicking near the left edge moves the start marker.
    const box = await page.locator('canvas[aria-label=Waveform]').boundingBox();
    await page.mouse.click(box.x + box.width * 0.1, box.y + box.height / 2);
    const start = Number(await page.locator('label.f', { hasText: 'Start' }).locator('input').inputValue());
    assert.ok(Math.abs(start - 0.1) < 0.01, `start set by click: ${start}`);
    await page.locator('label.f', { hasText: 'Start' }).locator('input').fill('0.25');
    await page.locator('label.f', { hasText: 'End' }).locator('input').fill('0.75');
    await page.getByLabel('Normalize').check();
    const { name, bytes } = await downloadFrom(page, 'Export WAV');
    assert.equal(name, 'tone-trimmed.wav');
    const info = parseWav(bytes);
    assert.equal(info.sampleRate, 22050); assert.equal(info.channels, 1);
    assert.ok(Math.abs(info.duration - 0.5) < 0.001, `duration ${info.duration}`);
    assert.ok(peak16(bytes, info) > 32000, 'normalized to full scale');
  },
  async 'audio-convert-wav'(page) {
    await choose(page, [tone()]);
    await page.locator('label.f', { hasText: 'Sample rate' }).locator('select').selectOption('48000');
    const { name, bytes } = await downloadFrom(page, 'Convert');
    assert.equal(name, 'tone.wav');
    const info = parseWav(bytes);
    assert.deepEqual([info.sampleRate, info.channels, info.bitsPerSample], [48000, 2, 16]);
    assert.ok(Math.abs(info.duration - 1) < 0.01, `duration ${info.duration}`);
    assert.ok(peak16(bytes, info) > 14000, 'audio content survives resampling');
  },
  async 'video-frame'(page, ctx) {
    await choose(page, [clip(ctx)]);
    await page.waitForSelector('video');
    await page.waitForFunction(() => document.querySelector('video').readyState >= 2);
    let { name, bytes } = await downloadFrom(page, 'Capture frame');
    assert.match(name, /^media-clip-0\.00s\.png$/);
    assert.deepEqual([...bytes.subarray(0, 4)], [0x89, 0x50, 0x4E, 0x47]);
    assert.equal(new DataView(bytes.buffer, bytes.byteOffset).getUint32(16), 160); // PNG width
    await page.locator('label.f', { hasText: 'Format' }).locator('select').selectOption('image/jpeg');
    ({ name, bytes } = await downloadFrom(page, 'Capture every N seconds (ZIP)'));
    assert.equal(name, 'media-clip-frames.zip');
    const entries = readZip(bytes);
    assert.deepEqual(entries.map(e => e.name), ['frame-0001-0.00s.jpg', 'frame-0002-1.00s.jpg', 'frame-0003-2.00s.jpg']);
    assert.ok(entries.every(e => e.size > 500));
  },
  async 'video-info'(page, ctx) {
    await choose(page, [clip(ctx)]);
    await page.waitForSelector('td:has-text("160 × 120")');
    assert.match(await page.locator('table.kv').innerText(), /Duration\s+0:03\.000/);
    await page.waitForFunction(() => document.querySelectorAll('[aria-label=Thumbnails] canvas').length === 6);
  },
  async 'audio-record'(page) {
    assert.equal(await page.locator('meter[aria-label="Input level"]').count(), 1);
    await page.getByRole('button', { name: 'Record', exact: true }).click();
    // Headless Chromium has no microphone permission or device: the error must be shown, not thrown.
    await page.waitForFunction(() => /microphone|Recording is not available/i.test(document.querySelector('.tool-body .err')?.textContent || ''), null, { timeout: 10000 });
    assert.equal(await page.getByRole('button', { name: 'Record', exact: true }).isEnabled(), true);
  },
};

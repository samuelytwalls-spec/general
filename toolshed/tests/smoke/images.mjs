// Functional browser checks for the image tools. Each receives a Playwright page already on the tool.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { makePng, pngSize, sampleTiff, insertExif } from '../fixtures/img-fixtures.mjs';
import { inspectImage } from '../../tools/lib/img-exif.js';
import { readZip, extractEntry } from '../../tools/lib/zip.js';

const png = (name = 'a.png', w = 40, h = 20, opts) => ({ name, mimeType: 'image/png', buffer: makePng(w, h, opts) });
async function upload(page, files) {
  const fc = page.waitForEvent('filechooser');
  await page.click('.tool-body .drop button');
  await (await fc).setFiles(files);
}
async function downloadFrom(page, locator) {
  const dl = page.waitForEvent('download');
  await locator.click();
  const d = await dl;
  return { name: d.suggestedFilename(), buf: await readFile(await d.path()) };
}
const button = (page, name) => page.getByRole('button', { name, exact: true });
const input = (page, label) => page.locator('.tool-body label.f', { hasText: label }).locator('input, select');
const isJpeg = b => b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF;
const isPng = b => b.subarray(1, 4).toString('latin1') === 'PNG';
const pixel = (page, x, y) => page.evaluate(([x, y]) => [...document.querySelector('.tool-body canvas.preview').getContext('2d').getImageData(x, y, 1, 1).data], [x, y]);

/** A JPEG made by the browser's canvas with a camera EXIF block (including GPS) spliced in. */
async function exifJpeg(page) {
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 40; c.height = 20;
    const g = c.getContext('2d'); g.fillStyle = '#3a7'; g.fillRect(0, 0, 40, 20);
    return c.toDataURL('image/jpeg').split(',')[1];
  });
  return { name: 'photo.jpg', mimeType: 'image/jpeg', buffer: insertExif(Buffer.from(b64, 'base64'), sampleTiff()) };
}

export default {
  async 'image-convert'(page) {
    await upload(page, [png('a.png'), png('b.png', 10, 30)]);
    await input(page, 'Output format').selectOption('image/jpeg');
    await button(page, 'Convert').click();
    await page.waitForSelector('.tool-body .out:has-text("Converted 2 images")');
    const one = await downloadFrom(page, page.getByRole('row', { name: /b\.png/ }).getByRole('button', { name: 'Download', exact: true }));
    assert.equal(one.name, 'b.jpg');
    assert.ok(isJpeg(one.buf));
    assert.deepEqual([inspectImage(one.buf).width, inspectImage(one.buf).height], [10, 30]);
    const zip = await downloadFrom(page, button(page, 'Download all as ZIP'));
    const bytes = new Uint8Array(zip.buf), entries = readZip(bytes);
    assert.deepEqual(entries.map(e => e.name), ['a.jpg', 'b.jpg']);
    const a = Buffer.from(await extractEntry(bytes, entries[0]));
    assert.ok(isJpeg(a));
    assert.equal(inspectImage(a).width, 40);
    assert.match(await page.getByRole('row', { name: /a\.png/ }).innerText(), /B.*B/s);
  },
  async 'image-compress'(page) {
    const noisy = (x, y) => [(x * 37 + y * 91) % 256, (x * x + y * 7) % 256, (x * y * 13) % 256, 255];
    const src = png('photo.png', 200, 100, { pixel: noisy });
    await upload(page, [src]);
    await page.waitForSelector('.tool-body .out:has-text("→")');
    await input(page, 'Max long edge').fill('50');
    await page.waitForSelector('.tool-body .out:has-text("50×25")');
    const text = await page.locator('.tool-body .out').innerText();
    const { name, buf } = await downloadFrom(page, button(page, 'Download'));
    assert.equal(name, 'photo-compressed.jpg');
    assert.ok(isJpeg(buf));
    assert.deepEqual([inspectImage(buf).width, inspectImage(buf).height], [50, 25]);
    assert.ok(buf.length < src.buffer.length);
    const pctShown = Number(text.match(/(\d+)% saved/)[1]);
    assert.equal(pctShown, Math.round((1 - buf.length / src.buffer.length) * 100));
  },
  async 'image-resize'(page) {
    await upload(page, [png()]);
    await input(page, 'Width').fill('100');
    assert.equal(await input(page, 'Height').inputValue(), '50');
    let { name, buf } = await downloadFrom(page, button(page, 'Resize and download'));
    assert.equal(name, 'a-100x50.png');
    assert.deepEqual(pngSize(buf), { width: 100, height: 50 });
    await input(page, 'Or percent').fill('25');
    ({ name, buf } = await downloadFrom(page, button(page, 'Resize and download')));
    assert.equal(name, 'a-10x5.png');
    assert.deepEqual(pngSize(buf), { width: 10, height: 5 });
  },
  async 'image-crop'(page) {
    await upload(page, [png()]);
    const view = page.locator('canvas[aria-label="Crop area"]');
    await view.scrollIntoViewIfNeeded();
    const box = await view.boundingBox();
    await page.mouse.move(box.x + box.width / 4, box.y + box.height / 4);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 3 / 4, box.y + box.height * 3 / 4, { steps: 4 });
    await page.mouse.up();
    assert.deepEqual(await Promise.all(['X', 'Y', 'Width', 'Height'].map(l => input(page, l).inputValue())), ['10', '5', '20', '10']);
    await input(page, 'Aspect').selectOption({ label: '1:1' });
    assert.deepEqual(await Promise.all(['X', 'Y', 'Width', 'Height'].map(l => input(page, l).inputValue())), ['10', '0', '20', '20']);
    await input(page, 'Width').fill('8');
    await input(page, 'Width').dispatchEvent('change');
    assert.equal(await input(page, 'Height').inputValue(), '8');
    const { name, buf } = await downloadFrom(page, button(page, 'Crop and download'));
    assert.equal(name, 'a-cropped.png');
    assert.deepEqual(pngSize(buf), { width: 8, height: 8 });
  },
  async 'image-rotate'(page) {
    const halves = (x) => x < 20 ? [255, 0, 0, 255] : [0, 0, 255, 255];
    await upload(page, [png('a.png', 40, 20, { pixel: halves })]);
    await button(page, 'Rotate right 90°').click();
    let { name, buf } = await downloadFrom(page, button(page, 'Download'));
    assert.equal(name, 'a-rotated.png');
    assert.deepEqual(pngSize(buf), { width: 20, height: 40 });
    await input(page, 'Angle').fill('0');
    assert.deepEqual((await pixel(page, 2, 10)).slice(0, 3), [255, 0, 0]);
    await page.getByLabel('Flip horizontal').check();
    assert.deepEqual((await pixel(page, 2, 10)).slice(0, 3), [0, 0, 255]);
    await input(page, 'Angle').fill('45');
    ({ buf } = await downloadFrom(page, button(page, 'Download')));
    assert.deepEqual(pngSize(buf), { width: 42, height: 42 });
  },
  async 'image-adjust'(page) {
    await upload(page, [png()]);
    await input(page, 'Invert').fill('100');
    assert.deepEqual(await pixel(page, 5, 5), [0, 255, 255, 255]);
    const { name, buf } = await downloadFrom(page, button(page, 'Download'));
    assert.equal(name, 'a-edited.png');
    assert.deepEqual(pngSize(buf), { width: 40, height: 20 });
    await button(page, 'Reset').click();
    assert.equal(await input(page, 'Invert').inputValue(), '0');
    assert.deepEqual(await pixel(page, 5, 5), [255, 0, 0, 255]);
  },
  async 'image-metadata'(page) {
    await upload(page, [await exifJpeg(page)]);
    const t = page.locator('.tool-body');
    await page.waitForSelector('.tool-body h3:has-text("EXIF")');
    const text = await t.innerText();
    for (const s of ['photo.jpg', 'image/jpeg', 'TestCam', 'Model X100', '1/250 s', 'f/2.8', '400', '4.2 mm', 'GPS location', '51.500000, -0.127667', 'EXIF (']) assert.ok(text.includes(s), `missing ${s}`);
    assert.equal(await t.locator('a').count(), 0);
  },
  async 'image-strip-metadata'(page) {
    const src = await exifJpeg(page);
    assert.ok(inspectImage(src.buffer).exif);
    await upload(page, [src]);
    await page.waitForSelector('.tool-body p:has-text("GPS location")');
    const { name, buf } = await downloadFrom(page, button(page, 'Remove metadata and download'));
    assert.equal(name, 'photo-clean.jpg');
    assert.ok(isJpeg(buf));
    const info = inspectImage(buf);
    assert.equal(info.exif, null);
    assert.ok(!info.xmp && !info.iptc && !info.comment && !info.text.length, JSON.stringify(info));
    await page.waitForSelector('.tool-body .out:has-text("no metadata found")');
  },
  async 'image-to-base64'(page) {
    const src = png();
    await upload(page, [src]);
    const uri = 'data:image/png;base64,' + src.buffer.toString('base64');
    await page.waitForFunction(v => document.querySelector('textarea[aria-label="Data URI"]')?.value === v, uri);
    assert.equal(await page.inputValue('textarea[aria-label="CSS"]'), `background-image: url("${uri}");`);
    assert.equal(await page.inputValue('textarea[aria-label="HTML"]'), `<img src="${uri}" alt="">`);
    assert.ok((await page.locator('.tool-body').innerText()).includes(uri.length.toLocaleString('en-US')));
  },
  async 'favicon'(page) {
    await upload(page, [png()]);
    const one = await downloadFrom(page, button(page, '180×180'));
    assert.equal(one.name, 'apple-touch-icon.png');
    assert.deepEqual(pngSize(one.buf), { width: 180, height: 180 });
    const ico = await downloadFrom(page, button(page, 'Download favicon.ico'));
    assert.equal(ico.name, 'favicon.ico');
    assert.deepEqual([...ico.buf.subarray(0, 6)], [0, 0, 1, 0, 3, 0]);
    assert.deepEqual([ico.buf[6], ico.buf[22], ico.buf[38]], [16, 32, 48]);
    const zip = await downloadFrom(page, button(page, 'Download all as ZIP'));
    const bytes = new Uint8Array(zip.buf), entries = readZip(bytes);
    assert.deepEqual(entries.map(e => e.name), ['favicon-16x16.png', 'favicon-32x32.png', 'favicon-48x48.png', 'apple-touch-icon.png',
      'android-chrome-192x192.png', 'android-chrome-512x512.png', 'favicon.ico', 'favicon-links.txt']);
    for (const [i, n] of [16, 32, 48, 180, 192, 512].entries()) {
      const b = Buffer.from(await extractEntry(bytes, entries[i]));
      assert.ok(isPng(b));
      assert.deepEqual(pngSize(b), { width: n, height: n });
    }
    assert.match(Buffer.from(await extractEntry(bytes, entries[7])).toString(), /<link rel="apple-touch-icon" sizes="180x180"/);
  },
};

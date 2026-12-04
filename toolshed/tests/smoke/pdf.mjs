// Functional browser checks for the PDF tools. Each receives a Playwright page already on the tool.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PDFDocument } from '../../vendor/pdf-lib/pdf-lib.esm.min.js';
import { readZip, extractEntry } from '../../tools/lib/zip.js';

/** Click the file-picker button and hand it files (paths or { name, mimeType, buffer }). */
async function choose(page, files) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.drop button').click()]);
  await chooser.setFiles(files);
}
/** Click a button and return the downloaded file's name and bytes. */
async function downloadFrom(page, button) {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button, exact: true }).click()]);
  return { name: dl.suggestedFilename(), bytes: new Uint8Array(await readFile(await dl.path())) };
}
/** Page widths identify fixture pages: page n is 300 + 10 * (n - 1) points wide. */
const pageNumbers = doc => doc.getPages().map(p => Math.round((p.getSize().width - 300) / 10) + 1);
const three = ctx => join(ctx.fixtures, 'pdf-three-pages.pdf');
const two = ctx => join(ctx.fixtures, 'pdf-two-pages.pdf');
async function errText(page) { await page.waitForFunction(() => document.querySelector('.tool-body .err')?.textContent); return page.locator('.tool-body .err').innerText(); }

export default {
  async 'pdf-merge'(page, ctx) {
    await choose(page, [three(ctx), two(ctx)]);
    await page.waitForSelector('text=pdf-two-pages.pdf');
    await page.getByRole('button', { name: 'Move up' }).nth(1).click(); // two-pages first
    const { name, bytes } = await downloadFrom(page, 'Merge');
    assert.equal(name, 'merged.pdf');
    const doc = await PDFDocument.load(bytes);
    assert.deepEqual(pageNumbers(doc), [1, 2, 1, 2, 3]);
  },
  async 'pdf-split'(page, ctx) {
    await choose(page, [three(ctx)]);
    await page.fill('input[placeholder^="e.g. 1-3"]', '1,2-');
    let { name, bytes } = await downloadFrom(page, 'Split');
    assert.equal(name, 'pdf-three-pages-split.zip');
    let entries = readZip(bytes);
    assert.deepEqual(entries.map(e => e.name), ['pdf-three-pages-p1.pdf', 'pdf-three-pages-p2-3.pdf']);
    assert.deepEqual(pageNumbers(await PDFDocument.load(await extractEntry(bytes, entries[1]))), [2, 3]);
    await page.selectOption('select', 'each');
    ({ bytes } = await downloadFrom(page, 'Split'));
    entries = readZip(bytes);
    assert.equal(entries.length, 3);
    assert.deepEqual(pageNumbers(await PDFDocument.load(await extractEntry(bytes, entries[2]))), [3]);
    await page.selectOption('select', 'ranges');
    await page.fill('input[placeholder^="e.g. 1-3"]', '2-9');
    await page.getByRole('button', { name: 'Split', exact: true }).click();
    assert.match(await errText(page), /Page 9 is out of range/);
  },
  async 'pdf-extract'(page, ctx) {
    await choose(page, [three(ctx)]);
    await page.fill('input[placeholder="e.g. 2,4-6"]', '3,1');
    const { bytes } = await downloadFrom(page, 'Extract');
    assert.deepEqual(pageNumbers(await PDFDocument.load(bytes)), [3, 1]);
  },
  async 'pdf-delete'(page, ctx) {
    await choose(page, [three(ctx)]);
    await page.fill('input[placeholder="e.g. 2,4-6"]', '2');
    const { name, bytes } = await downloadFrom(page, 'Delete pages');
    assert.equal(name, 'pdf-three-pages-edited.pdf');
    assert.deepEqual(pageNumbers(await PDFDocument.load(bytes)), [1, 3]);
  },
  async 'pdf-reorder'(page, ctx) {
    await choose(page, [three(ctx)]);
    await page.fill('input[placeholder="e.g. 3,1,2"]', '2,3,1');
    let { bytes } = await downloadFrom(page, 'Save reordered PDF');
    assert.deepEqual(pageNumbers(await PDFDocument.load(bytes)), [2, 3, 1]);
    await page.getByRole('button', { name: 'Reverse' }).click();
    assert.equal(await page.inputValue('input[placeholder="e.g. 3,1,2"]'), '1,3,2');
    ({ bytes } = await downloadFrom(page, 'Save reordered PDF'));
    assert.deepEqual(pageNumbers(await PDFDocument.load(bytes)), [1, 3, 2]);
  },
  async 'pdf-rotate'(page, ctx) {
    await choose(page, [three(ctx)]);
    await page.selectOption('select', '270');
    await page.fill('input[placeholder^="all pages"]', '2-');
    const { bytes } = await downloadFrom(page, 'Rotate');
    const doc = await PDFDocument.load(bytes);
    assert.deepEqual(doc.getPages().map(p => p.getRotation().angle), [0, 270, 270]);
  },
  async 'images-to-pdf'(page) {
    // Make a 400×200 JPEG and a 100×300 PNG in the page.
    const [jpg, png] = await page.evaluate(() => [['image/jpeg', 400, 200], ['image/png', 100, 300]].map(([type, w, h]) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'); g.fillStyle = '#c33'; g.fillRect(0, 0, w, h);
      return c.toDataURL(type).split(',')[1];
    }));
    await choose(page, [{ name: 'wide.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpg, 'base64') }, { name: 'tall.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') }]);
    await page.waitForSelector('text=100 × 300');
    let doc = await PDFDocument.load((await downloadFrom(page, 'Create PDF')).bytes);
    // A4, automatic orientation: the wide image gets a landscape page.
    assert.deepEqual(doc.getPages().map(p => [Math.round(p.getWidth()), Math.round(p.getHeight())]), [[842, 595], [595, 842]]);
    await page.locator('label.f', { hasText: 'Page size' }).locator('select').selectOption('fit');
    await page.locator('label.f', { hasText: 'Margin' }).locator('input').fill('0');
    doc = await PDFDocument.load((await downloadFrom(page, 'Create PDF')).bytes);
    assert.deepEqual(doc.getPages().map(p => [Math.round(p.getWidth()), Math.round(p.getHeight())]), [[300, 150], [75, 225]]);
  },
  async 'pdf-metadata'(page, ctx) {
    await choose(page, [three(ctx)]);
    await page.waitForSelector('input[name=title]');
    assert.equal(await page.inputValue('input[name=title]'), 'Three pages');
    assert.equal(await page.inputValue('input[name=author]'), 'Toolshed tests');
    assert.ok(await page.locator('td', { hasText: '320 × 400' }).count());
    await page.fill('input[name=title]', 'New title');
    await page.fill('input[name=keywords]', 'alpha, beta');
    const { name, bytes } = await downloadFrom(page, 'Save PDF');
    assert.equal(name, 'pdf-three-pages.pdf');
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    assert.equal(doc.getTitle(), 'New title');
    assert.equal(doc.getKeywords(), 'alpha beta');
    assert.equal(doc.getAuthor(), 'Toolshed tests');
    assert.equal(doc.getPageCount(), 3);
  },
};

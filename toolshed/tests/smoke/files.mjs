// Functional browser checks for the file tools. Each receives a Playwright page already on the tool.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { readZip, extractEntry } from '../../tools/lib/zip.js';

async function choose(page, files) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.drop button').click()]);
  await chooser.setFiles(files);
}
async function downloadFrom(page, button) {
  const [dl] = await Promise.all([page.waitForEvent('download'), button.click()]);
  return { name: dl.suggestedFilename(), bytes: new Uint8Array(await readFile(await dl.path())) };
}
const text = (name, s) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(s) });
const sample = ctx => join(ctx.fixtures, 'zip-sample.zip');

export default {
  async 'zip-create'(page, ctx) {
    await choose(page, [text('a.txt', 'alpha '.repeat(100)), text('drop-me.txt', 'x'), text('ünï ✓.txt', 'unicode name')]);
    await page.getByRole('row', { name: /drop-me\.txt/ }).getByRole('button', { name: 'Remove' }).click();
    await page.locator('label.f', { hasText: 'Archive name' }).locator('input').fill('bundle');
    const { name, bytes } = await downloadFrom(page, page.getByRole('button', { name: 'Build ZIP' }));
    assert.equal(name, 'bundle.zip');
    const entries = readZip(bytes);
    assert.deepEqual(entries.map(e => e.name), ['a.txt', 'ünï ✓.txt']);
    assert.equal(entries[0].method, 8);
    assert.equal(Buffer.from(await extractEntry(bytes, entries[1])).toString(), 'unicode name');
    if (!spawnSync('unzip', ['-v']).error) {
      const dir = join(ctx.fixtures, '../../.scratch/smoke'); await mkdir(dir, { recursive: true });
      await writeFile(join(dir, 'zip-create.zip'), bytes);
      const r = spawnSync('unzip', ['-t', join(dir, 'zip-create.zip')], { encoding: 'utf8' });
      assert.equal(r.status, 0, r.stdout + r.stderr);
    }
  },
  async 'zip-extract'(page, ctx) {
    await choose(page, [sample(ctx)]);
    const rowEl = page.getByRole('row', { name: /readme\.txt/ });
    assert.match(await rowEl.innerText(), /216 B.*deflate/s);
    const { name, bytes } = await downloadFrom(page, rowEl.getByRole('button', { name: 'Download' }));
    assert.equal(name, 'readme.txt');
    assert.match(Buffer.from(bytes).toString(), /^Toolshed ZIP fixture/);
    await choose(page, [join(ctx.fixtures, 'zip-encrypted.zip')]);
    await page.getByRole('row', { name: /encrypted/ }).getByRole('button', { name: 'Download' }).click();
    await page.waitForSelector('.err:has-text("encrypted entries are not supported")');
    await choose(page, [text('nope.zip', 'not a zip')]);
    await page.waitForSelector('.err:has-text("Not a ZIP archive")');
  },
  async 'file-hash'(page, ctx) {
    await choose(page, [sample(ctx)]);
    const want = createHash('sha256').update(await readFile(sample(ctx))).digest('hex');
    await page.waitForSelector(`code:has-text("${want}")`);
    await page.fill('input[aria-label="Expected hash"]', want.toUpperCase());
    await page.waitForSelector('.out:has-text("Matches SHA-256")');
    await page.fill('input[aria-label="Expected hash"]', 'deadbeef');
    await page.waitForSelector('.out:has-text("No match")');
  },
  async 'file-inspect'(page, ctx) {
    await choose(page, [join(ctx.fixtures, 'pdf-two-pages.pdf')]);
    await page.waitForSelector('td:has-text("PDF document")');
    const dump = await page.locator('pre[aria-label="Hex dump"]').innerText();
    assert.match(dump.split('\n')[0], /^00000000  25 50 44 46 2d .*\|%PDF-/);
    await choose(page, [{ name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from('GIF89a' + '\0'.repeat(20)) }]);
    await page.waitForSelector('td:has-text("GIF image")');
    await page.waitForSelector('td:has-text("does not match the content")');
  },
  async 'base64-file'(page, ctx) {
    await choose(page, [sample(ctx)]);
    const b64 = (await readFile(sample(ctx))).toString('base64');
    await page.waitForFunction(v => document.querySelector('textarea[aria-label="Base64 output"]').value === v, b64);
    await page.getByLabel('As data: URL').check();
    await page.waitForFunction(() => document.querySelector('textarea[aria-label="Base64 output"]').value.startsWith('data:application/zip;base64,'));
    await page.fill('textarea[aria-label="Base64 input"]', Buffer.from('%PDF-1.4 hello').toString('base64'));
    const { name, bytes } = await downloadFrom(page, page.getByRole('button', { name: 'Decode and download' }));
    assert.equal(name, 'decoded.pdf');
    assert.equal(Buffer.from(bytes).toString(), '%PDF-1.4 hello');
    await page.fill('textarea[aria-label="Base64 input"]', 'ab$c');
    await page.getByRole('button', { name: 'Decode and download' }).click();
    await page.waitForSelector('.err:has-text("not Base64")');
  },
};

// Functional browser checks for social tools. Each receives a Playwright page already on the tool.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { makePng, pngSize } from '../fixtures/img-fixtures.mjs';

export default {
  async 'post-length'(page) {
    await page.locator('textarea[aria-label=Post]').fill('a'.repeat(290));
    const x = page.locator('tr[data-platform=x]');
    assert.match(await x.innerText(), /290\s+280\s+10 over/);
    assert.equal(await x.getAttribute('data-over'), '');
    assert.equal(await page.locator('tr[data-platform=threads]').getAttribute('data-over'), null);
    assert.match(await page.locator('tr[data-platform=threads]').innerText(), /290\s+500\s+210/);
    assert.equal(await page.locator('[data-testid=sms]').innerText(), 'SMS: GSM-7, 290 septets, 2 segments, 16 left in the last segment');
    await page.locator('textarea[aria-label=Post]').fill('hé 😀');
    assert.match(await page.locator('[data-testid=sms]').innerText(), /^SMS: UCS-2, 5 UTF-16 units, 1 segment/);
  },
  async 'social-image'(page) {
    const fc = page.waitForEvent('filechooser');
    await page.click('.tool-body .drop button');
    await (await fc).setFiles({ name: 'a.png', mimeType: 'image/png', buffer: makePng(40, 20) });
    await page.waitForFunction(() => /40×20/.test(document.querySelector('[data-testid=info]').textContent));
    await page.getByLabel('Preset').selectOption({ label: 'X header (1500×500)' });
    await page.getByLabel('Fit').selectOption('contain');
    // Contain letterboxes a 2:1 image in a 3:1 frame: background at the left edge, image in the middle.
    const px = await page.locator('[data-testid=preview]').evaluate(c => { const g = c.getContext('2d'); return [[...g.getImageData(5, 250, 1, 1).data], [...g.getImageData(750, 250, 1, 1).data]]; });
    assert.deepEqual(px, [[255, 255, 255, 255], [255, 0, 0, 255]]);
    const dl = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download' }).click();
    assert.equal((await dl).suggestedFilename(), 'a-1500x500.png');
    assert.deepEqual(pngSize(await readFile(await (await dl).path())), { width: 1500, height: 500 });
    await page.getByLabel('Width').fill('300');
    assert.equal(await page.getByLabel('Preset').inputValue(), 'custom');
    await page.getByLabel('Format').selectOption('jpeg');
    const dl2 = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download' }).click();
    assert.equal((await dl2).suggestedFilename(), 'a-300x500.jpg');
    const jpg = await readFile(await (await dl2).path());
    assert.deepEqual([...jpg.subarray(0, 2)], [0xff, 0xd8]);
  },
  async 'hashtag-format'(page) {
    const out = () => page.inputValue('textarea[aria-label=Output]');
    await page.fill('textarea[aria-label=Input]', 'summer vibes, Summer beach 2024');
    assert.equal(await out(), '#summer #vibes #beach');
    await page.getByLabel('Lowercase').check();
    await page.getByLabel('Mode').selectOption('lines');
    await page.fill('textarea[aria-label=Input]', 'summer vibes\nBeach day');
    assert.equal(await out(), '#summervibes #beachday');
    await page.getByLabel('Lowercase').uncheck();
    await page.getByLabel('Mode').selectOption('extract');
    await page.fill('textarea[aria-label=Input]', 'Hi #One and #two, again #one');
    assert.equal(await out(), '#One #two');
    await page.getByLabel('Remove duplicates').uncheck();
    assert.equal(await out(), '#One #two #one');
    await page.getByLabel('Mode').selectOption('remove');
    assert.equal(await out(), 'Hi and , again');
    await page.getByLabel('Mode').selectOption('clean');
    await page.fill('textarea[aria-label=Input]', '  Hello   world \n\n\n\nBye ');
    assert.equal(await out(), 'Hello world\n\nBye');
  },
};

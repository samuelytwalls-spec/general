// Functional browser checks for utilities tools. Each receives a Playwright page already on the tool.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

export default {
  async 'qr-code'(page) {
    await page.getByLabel('Text or URL').fill('HELLO WORLD');
    await page.getByLabel('Error correction').selectOption('Q');
    await assert.doesNotReject(page.waitForFunction(() => /Version 1 /.test(document.querySelector('[data-testid=qr-info]').textContent)));
    // Canvas is not blank: both dark and light pixels present.
    const px = await page.evaluate(() => {
      const c = document.querySelector('[data-testid=qr-canvas]'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let dark = 0, light = 0; for (let i = 0; i < d.length; i += 4) d[i] < 128 ? dark++ : light++;
      return { dark, light };
    });
    assert.ok(px.dark > 1000 && px.light > 1000, JSON.stringify(px));
    // SVG download has exactly one square per dark module of the encoded symbol.
    const expected = await page.evaluate(async () => (await import('./tools/lib/qr.js')).encodeQR('HELLO WORLD', { ec: 'Q' }).modules.flat().filter(Boolean).length);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download SVG' }).click()]);
    const svg = await readFile(await dl.path(), 'utf8');
    assert.equal(svg.match(/h1v1h-1z/g).length, expected);
    // Wi-Fi preset builds a payload and renders.
    await page.getByLabel('Content type').selectOption('wifi');
    await page.getByLabel('Network name (SSID)').fill('Home;Net');
    await page.getByLabel('Password', { exact: true }).fill('secret');
    await page.waitForFunction(() => /Version \d+/.test(document.querySelector('[data-testid=qr-info]').textContent));
    assert.equal(await page.locator('.tool-body .err').innerText(), '');
  },
};

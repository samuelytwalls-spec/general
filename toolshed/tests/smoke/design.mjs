// Functional browser checks for design tools. Each receives a Playwright page already on the tool.
import assert from 'node:assert/strict';
import { makePng } from '../fixtures/img-fixtures.mjs';

const text = (page, sel) => page.locator(sel).first().innerText();
const css = page => page.locator('.tool-body .out').first().innerText();

export default {
  async 'color-convert'(page) {
    const input = page.getByRole('textbox', { name: 'Color', exact: true });
    await input.fill('#ff0000');
    assert.equal(await text(page, '[data-format=rgb]'), 'rgb(255, 0, 0)');
    assert.equal(await text(page, '[data-format=hsl]'), 'hsl(0, 100%, 50%)');
    assert.equal(await page.getByLabel('Color picker').inputValue(), '#ff0000');
    await input.fill('rebeccapurple');
    assert.equal(await text(page, '[data-format=hex]'), '#663399');
    await input.fill('nope');
    assert.match(await text(page, '.tool-body .err'), /not a known color/);
    assert.equal(await page.locator('[data-format]').count(), 0);
  },
  async contrast(page) {
    await page.getByRole('textbox', { name: 'Foreground', exact: true }).fill('#000000');
    await page.getByRole('textbox', { name: 'Background', exact: true }).fill('white');
    assert.equal(await text(page, '[data-testid=ratio]'), '21.00:1');
    assert.equal((await page.locator('.tool-body table.kv').innerText()).match(/Pass/g).length, 5);
    await page.getByRole('textbox', { name: 'Foreground', exact: true }).fill('#777777');
    assert.equal(await text(page, '[data-testid=ratio]'), '4.47:1');
    assert.match(await page.locator('.tool-body table.kv tr', { hasText: 'AA normal' }).first().innerText(), /Fail/);
    await page.getByRole('button', { name: 'Swap' }).click();
    assert.equal(await page.getByRole('textbox', { name: 'Foreground', exact: true }).inputValue(), 'white');
    assert.equal(await text(page, '[data-testid=ratio]'), '4.47:1');
  },
  async gradient(page) {
    await page.getByLabel('Angle (deg)').fill('45');
    assert.equal(await css(page), 'background: linear-gradient(45deg, #3b82f6 0%, #ec4899 100%);');
    await page.getByRole('button', { name: 'Add stop' }).click();
    await page.getByLabel('Stop 2 position (%)').fill('30');
    assert.match(await css(page), /^background: linear-gradient\(45deg, #3b82f6 0%, #[0-9a-f]{6} 30%, #ec4899 100%\);$/);
    await page.getByLabel('Type').selectOption('conic');
    assert.match(await css(page), /conic-gradient\(from 45deg, /);
    assert.match(await page.locator('[data-testid=preview]').evaluate(e => getComputedStyle(e).backgroundImage), /^conic-gradient/);
    await page.getByRole('button', { name: 'Remove' }).nth(1).click();
    assert.equal(await css(page), 'background: conic-gradient(from 45deg, #3b82f6 0%, #ec4899 100%);');
    assert.ok(await page.getByRole('button', { name: 'Remove' }).first().isDisabled());
  },
  async palette(page) {
    await page.getByRole('textbox', { name: 'Base color', exact: true }).fill('#ff0000');
    const hexes = sel => page.locator(sel + ' [data-hex]').evaluateAll(els => els.map(e => e.dataset.hex));
    assert.deepEqual(await hexes('[data-harmony=complementary]'), ['#ff0000', '#00ffff']);
    assert.deepEqual(await hexes('[data-harmony=triadic]'), ['#ff0000', '#00ff00', '#0000ff']);
    await page.getByLabel('Colors').fill('3');
    const fc = page.waitForEvent('filechooser');
    await page.click('.tool-body .drop button');
    await (await fc).setFiles({ name: 'two.png', mimeType: 'image/png', buffer: makePng(20, 10, { pixel: x => x < 10 ? [255, 0, 0, 255] : [0, 0, 255, 255] }) });
    await page.waitForSelector('[data-testid=extracted] [data-hex]');
    assert.deepEqual((await hexes('[data-testid=extracted]')).sort(), ['#0000ff', '#ff0000']);
    assert.match(await text(page, '[data-testid=extracted]'), /50%/);
  },
  async 'box-shadow'(page) {
    assert.equal(await css(page), 'box-shadow: 0px 8px 24px 0px rgba(0, 0, 0, 0.25);');
    await page.getByLabel('X', { exact: true }).fill('5');
    await page.getByLabel('Opacity').fill('1');
    await page.getByLabel('Inset').check();
    assert.equal(await css(page), 'box-shadow: inset 5px 8px 24px 0px rgb(0, 0, 0);');
    assert.match(await page.locator('[data-testid=preview]').evaluate(e => getComputedStyle(e).boxShadow), /inset/);
    await page.getByRole('button', { name: 'Add layer' }).click();
    assert.equal(await css(page), 'box-shadow: inset 5px 8px 24px 0px rgb(0, 0, 0), 0px 8px 24px 0px rgba(0, 0, 0, 0.25);');
    await page.getByRole('button', { name: 'Remove' }).first().click();
    assert.equal(await css(page), 'box-shadow: 0px 8px 24px 0px rgba(0, 0, 0, 0.25);');
  },
  async 'border-radius'(page) {
    await page.getByLabel('Top left').fill('20');
    assert.equal(await css(page), 'border-radius: 20px;');
    await page.getByLabel('Link corners').uncheck();
    await page.getByLabel('Bottom left').fill('0');
    assert.equal(await css(page), 'border-radius: 20px 20px 20px 0px;');
    assert.equal(await page.locator('[data-testid=preview]').evaluate(e => getComputedStyle(e).borderTopLeftRadius), '20px');
    await page.getByLabel('Unit').selectOption('%');
    assert.equal(await css(page), 'border-radius: 20% 20% 20% 0%;');
  },
  async 'type-scale'(page) {
    await page.getByLabel('Ratio').selectOption('1.25');
    await page.getByLabel('Steps up').fill('2');
    await page.getByLabel('Steps down').fill('1');
    assert.equal(await css(page), ':root {\n  --step-2: 1.5625rem; /* 25px */\n  --step-1: 1.25rem; /* 20px */\n  --step-0: 1rem; /* 16px */\n  --step--1: 0.8rem; /* 12.8px */\n}');
    await page.getByLabel('Sample text').fill('Hello scale');
    assert.equal(await page.locator('[data-testid=scale] span').first().evaluate(e => getComputedStyle(e).fontSize), '25px');
    assert.ok(await page.getByLabel('Custom value').isHidden());
    await page.getByLabel('Ratio').selectOption('custom');
    await page.getByLabel('Custom value').fill('2');
    assert.match(await css(page), /--step-2: 4rem; \/\* 64px \*\//);
  },
};

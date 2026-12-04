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
  async 'unit-convert'(page) {
    const result = page.getByTestId('uc-result');
    await page.getByLabel('Category').selectOption('temperature');
    await page.getByLabel('Value').fill('100');
    assert.equal(await result.innerText(), '100 Celsius = 212 Fahrenheit');
    await page.getByRole('button', { name: 'Swap', exact: true }).click();
    assert.equal(await result.innerText(), '100 Fahrenheit = 37.77777778 Celsius');
    assert.match(await page.locator('.tool-body table').innerText(), /Kelvin\s+310\.9277778/);
    await page.getByLabel('Category').selectOption('digital');
    await page.getByLabel('Value').fill('1');
    await page.getByLabel('From unit').selectOption('GiB');
    await page.getByLabel('To unit').selectOption('MiB');
    assert.equal(await result.innerText(), '1 Gibibyte (GiB) = 1024 Mebibyte (MiB)');
  },
  async calculator(page) {
    const expr = page.getByLabel('Expression'), result = page.getByTestId('calc-result');
    await expr.fill('2^3^2'); await expr.press('Enter');
    assert.equal(await result.innerText(), '512');
    await page.getByLabel('Angle mode').selectOption('deg');
    await expr.fill('sin(90)'); await expr.press('Enter');
    assert.equal(await result.innerText(), '1');
    for (const k of ['C', '7', '×', '6', '=']) await page.getByRole('button', { name: k, exact: true }).click();
    assert.equal(await result.innerText(), '42');
    for (const k of ['+', 'Ans', '=']) await page.getByRole('button', { name: k, exact: true }).click(); // continues from 42
    assert.equal(await result.innerText(), '84');
    await page.getByRole('button', { name: '2^3^2 = 512', exact: true }).click();
    assert.equal(await expr.inputValue(), '2^3^2');
    await expr.fill('2+'); await expr.press('Enter');
    assert.match(await page.locator('.tool-body .err').innerText(), /end of expression/);
  },
  async percentage(page) {
    assert.equal(await page.getByTestId('pct-of').innerText(), '30');
    await page.getByLabel('Percent', { exact: true }).fill('12.5');
    await page.getByLabel('Of value').fill('80');
    assert.equal(await page.getByTestId('pct-of').innerText(), '10');
    assert.equal(await page.getByTestId('pct-is').innerText(), '25%');
    assert.equal(await page.getByTestId('pct-change').innerText(), '+25%');
    assert.equal(await page.getByTestId('pct-adjust').innerText(), '60');
    await page.getByLabel('Direction').selectOption('-1');
    assert.equal(await page.getByTestId('pct-adjust').innerText(), '40');
  },
  async 'date-diff'(page) {
    await page.getByLabel('Start date').fill('2024-01-01');
    await page.getByLabel('End date', { exact: true }).fill('2024-03-01');
    const t = await page.getByTestId('dd-diff').innerText();
    assert.match(t, /Total days\s+60\b/); assert.match(t, /Difference\s+2 months/); assert.match(t, /Business days.*\s+44\b/);
    await page.getByLabel('Date', { exact: true }).fill('2024-01-31');
    await page.getByLabel('Unit').selectOption('months');
    assert.equal(await page.getByTestId('dd-add').innerText(), '2024-02-29 (Thursday)');
  },
  async 'compound-interest'(page) {
    await page.getByLabel('Principal').fill('1000');
    await page.getByLabel('Annual rate (%)').fill('5');
    await page.getByLabel('Years').fill('10');
    await page.getByLabel('Compounding').selectOption('1');
    const s = await page.getByTestId('ci-summary').innerText();
    assert.match(s, /Final balance\s+1,628\.89/); assert.match(s, /Interest earned\s+628\.89/);
    assert.equal(await page.locator('.tool-body tbody tr').count(), 3 + 10);
  },
  async loan(page) {
    await page.getByLabel('Loan amount').fill('100000');
    await page.getByLabel('Annual rate (%)').fill('6');
    await page.getByLabel('Term (years)').fill('30');
    let s = await page.getByTestId('loan-summary').innerText();
    assert.match(s, /Monthly payment\s+599\.55/); assert.match(s, /Total interest\s+115,838\.19/); assert.match(s, /Payoff\s+360 months/);
    assert.equal(await page.locator('[data-testid=loan-table] tbody tr').count(), 360);
    await page.getByLabel('Schedule').selectOption('y');
    assert.equal(await page.locator('[data-testid=loan-table] tbody tr').count(), 30);
    await page.getByLabel('Extra monthly payment').fill('200');
    s = await page.getByTestId('loan-summary').innerText();
    assert.match(s, /Payoff\s+197 months/); assert.match(s, /Interest saved/);
  },
  async 'aspect-ratio'(page) {
    const out = page.getByTestId('ar-result');
    assert.equal(await out.innerText(), '16:9  ·  1.7778:1');
    assert.equal(await page.getByLabel('New height').inputValue(), '720');
    await page.getByLabel('New height').fill('1440');
    assert.equal(await page.getByLabel('New width').inputValue(), '2560');
    await page.getByRole('button', { name: '4:3', exact: true }).click();
    assert.match(await out.innerText(), /^4:3/);
    await page.getByLabel('Width', { exact: true }).fill('1366');
    await page.getByLabel('Height', { exact: true }).fill('768');
    assert.match(await out.innerText(), /^683:384/);
  },
  async timezone(page) {
    await page.getByLabel('From zone').selectOption('America/New_York');
    await page.getByLabel('Date and time').fill('2024-07-01T12:00');
    const tbl = page.getByTestId('tz-table');
    let t = await tbl.innerText();
    assert.match(t, /UTC\s+Mon 2024-07-01 16:00\s+UTC\+00:00/);
    assert.match(t, /Asia\/Tokyo\s+Tue 2024-07-02 01:00\s+UTC\+09:00/);
    await page.getByLabel('Zone to add').selectOption('Australia/Darwin');
    await page.getByRole('button', { name: 'Add zone', exact: true }).click();
    assert.match(await tbl.innerText(), /Australia\/Darwin\s+Tue 2024-07-02 01:30\s+UTC\+09:30/);
    await page.getByLabel('Date and time').fill('2024-01-15T12:00'); // winter: EST
    t = await tbl.innerText();
    assert.match(t, /UTC\s+Mon 2024-01-15 17:00/); assert.match(t, /America\/New_York\s+Mon 2024-01-15 12:00\s+UTC−05:00/);
  },
  async stopwatch(page) {
    const disp = page.getByTestId('sw-display');
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await page.waitForTimeout(150);
    await page.getByRole('button', { name: 'Lap', exact: true }).click();
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    const shown = await disp.innerText();
    assert.match(shown, /^00:00\.\d\d$/); assert.ok(shown > '00:00.10', shown);
    assert.equal(await page.locator('[data-testid=sw-laps] tbody tr').count(), 1);
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    assert.equal(await disp.innerText(), '00:00.00');
    await page.getByLabel('Minutes').fill('0');
    await page.getByLabel('Seconds').fill('1');
    assert.equal(await page.getByTestId('timer-display').innerText(), '00:01');
    await page.getByRole('button', { name: 'Start timer', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('[data-testid=timer-display]').textContent === "Time's up", null, { timeout: 4000 });
  },
};

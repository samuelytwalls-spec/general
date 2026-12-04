// Functional browser checks for business tools. Each receives a Playwright page already on the tool.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const noError = async page => { for (const t of await page.locator('.tool-body .err').allInnerTexts()) assert.equal(t, ''); };
const label = (page, name) => page.getByLabel(name, { exact: true });
const button = (page, name) => page.getByRole('button', { name, exact: true });

/** Stub window.print, click the print button and check it was called and a print stylesheet targets `sel`. */
async function checkPrint(page, buttonName, sel) {
  const css = (await page.locator('.tool-body style').allTextContents()).join('');
  assert.ok(css.includes('@media print') && css.includes(`${sel},${sel} *{visibility:visible`), css.slice(0, 200));
  await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
  await button(page, buttonName).click();
  assert.equal(await page.evaluate(() => window.__printed), 1);
}

async function fillItem(page, n, values) {
  for (const [col, v] of Object.entries(values)) await label(page, `${col} ${n}`).fill(String(v));
}

export default {
  async invoice(page) {
    const total = page.getByTestId('invoice-total');
    const doc = page.getByTestId('invoice-doc');
    await label(page, 'Invoice number').fill('INV-777');
    await label(page, 'Client name').fill('<b>Acme</b>');
    await label(page, 'Client address').fill('1 Main St\nSpringfield');
    await fillItem(page, 1, { Description: 'Widget', Qty: 3, 'Unit price': 19.99, 'Tax %': 8.875 });
    await button(page, 'Add item').click();
    await fillItem(page, 2, { Description: 'Setup', 'Unit price': 50 });
    // 59.97 + 50.00 = 109.97; tax 8.875% of 59.97 = 5.32
    assert.equal(await total.innerText(), '$115.29');
    const text = await doc.innerText();
    assert.match(text, /Tax 8\.875%\s+\$5\.32/);
    assert.ok(text.includes('<b>Acme</b>') && text.includes('1 Main St\nSpringfield'), text);
    assert.equal(await doc.locator('b').count(), 0);
    // 10% discount (11.00) spread over the rates: the taxed line keeps 53.97 -> tax 4.79
    await label(page, 'Discount').fill('10');
    assert.equal(await total.innerText(), '$103.76');
    await page.getByRole('combobox', { name: /^Currency/ }).selectOption('JPY');
    assert.equal(await total.innerText(), '¥104');
    await page.getByRole('combobox', { name: /^Currency/ }).selectOption('USD');
    // Removing a row updates the totals.
    await button(page, 'Add item').click();
    await fillItem(page, 3, { 'Unit price': 1000 });
    await page.getByRole('button', { name: 'Remove item 3' }).click();
    assert.equal(await total.innerText(), '$103.76');

    // Draft round trip through localStorage, across a reload.
    await button(page, 'Save draft').click();
    assert.ok(await page.evaluate(() => localStorage.getItem('toolshed:invoice:INV-777') !== null));
    await page.reload();
    await page.waitForSelector('[data-testid=invoice-total]');
    assert.notEqual(await label(page, 'Invoice number').inputValue(), 'INV-777');
    await page.getByRole('combobox', { name: /^Draft/ }).selectOption('INV-777');
    await button(page, 'Load draft').click();
    assert.equal(await label(page, 'Invoice number').inputValue(), 'INV-777');
    assert.equal(await label(page, 'Description 2').inputValue(), 'Setup');
    assert.equal(await total.innerText(), '$103.76');

    // Export, then import an edited copy and an invalid one.
    const [dl] = await Promise.all([page.waitForEvent('download'), button(page, 'Export JSON').click()]);
    assert.equal(dl.suggestedFilename(), 'INV-777.json');
    const json = JSON.parse(await readFile(await dl.path(), 'utf8'));
    assert.equal(json.items.length, 2);
    const importJson = async obj => {
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button(page, 'Import JSON').click()]);
      await chooser.setFiles({ name: 'inv.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(obj)) });
    };
    await importJson({ ...json, number: 'INV-888', items: [{ desc: 'One', qty: 2, price: 7.5, tax: 0 }], discount: 0 });
    await page.waitForFunction(() => document.querySelector('[data-testid=invoice-total]').textContent === '$15.00');
    assert.equal(await label(page, 'Invoice number').inputValue(), 'INV-888');
    await importJson({ items: 'nope' });
    await page.waitForFunction(() => document.querySelector('.tool-body .err').textContent.includes('items must be a list'));
    assert.equal(await label(page, 'Invoice number').inputValue(), 'INV-888');

    await checkPrint(page, 'Print / Save as PDF', '.invoice-doc');
    await page.getByRole('combobox', { name: /^Draft/ }).selectOption('INV-777');
    await button(page, 'Delete draft').click();
    assert.equal(await page.evaluate(() => localStorage.getItem('toolshed:invoice:INV-777')), null);
  },
  async receipt(page) {
    await label(page, 'Business name').fill('Corner Cafe');
    await fillItem(page, 1, { Description: 'Coffee', Qty: 2, Price: 3.5 });
    await button(page, 'Add item').click();
    await fillItem(page, 2, { Description: 'Bagel', Price: 4.25 });
    await label(page, 'Tax %').fill('10');
    await page.getByRole('combobox', { name: /^Payment method/ }).selectOption('Cash');
    // 7.00 + 4.25 = 11.25; tax 1.125 rounds half away from zero to 1.13
    assert.equal(await page.getByTestId('receipt-total').innerText(), '$12.38');
    const text = await page.getByTestId('receipt-doc').innerText();
    assert.ok(text.includes('Corner Cafe') && text.includes('Paid by Cash') && /Tax 10%\s+\$1\.13/.test(text), text);
    await checkPrint(page, 'Print', '.receipt-doc');
  },
  async 'profit-margin'(page) {
    const res = page.getByTestId('margin-result');
    await label(page, 'Cost').fill('60');
    await label(page, 'Price').fill('100');
    const text = await res.innerText();
    assert.match(text, /Profit\s+40\.00/);
    assert.match(text, /Margin\s+40\.00%/);
    assert.match(text, /Markup\s+66\.67%/);
    assert.equal(await label(page, 'Margin %').inputValue(), '40');
    assert.match(await page.locator('.tool-body .out').innerText(), /Markup = Profit ÷ Cost = 40\.00 ÷ 60\.00 = 66\.67%/);
    // Cost and markup -> price.
    await label(page, 'Markup %').fill('50');
    await label(page, 'Cost').fill('80');
    assert.equal(await label(page, 'Price').inputValue(), '120');
    assert.match(await res.innerText(), /Margin\s+33\.33%/);
    await label(page, 'Margin %').fill('40');
    await label(page, 'Markup %').fill('50');
    assert.match(await page.locator('.tool-body .err').innerText(), /also enter cost, price or profit/);
  },
  async 'break-even'(page) {
    await label(page, 'Fixed costs').fill('1000');
    await label(page, 'Price per unit').fill('50');
    await label(page, 'Variable cost per unit').fill('30');
    const text = await page.getByTestId('be-result').innerText();
    assert.match(text, /Break-even units\s+50 units/);
    assert.match(text, /Break-even revenue\s+2,500\.00/);
    const inked = () => page.evaluate(() => {
      const c = document.querySelector('canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n;
    });
    assert.ok(await inked() > 2000);
    await noError(page);
    await label(page, 'Price per unit').fill('30');
    assert.match(await page.locator('.tool-body .err').innerText(), /greater than the variable cost/);
    assert.equal(await inked(), 0);
  },
  async vat(page) {
    const res = page.getByTestId('vat-result');
    await label(page, 'Amount').fill('80');
    await button(page, '25%').click();
    assert.match(await res.innerText(), /Net\s+80\.00\s+Tax \(25%\)\s+20\.00\s+Gross\s+100\.00/);
    await page.getByRole('combobox', { name: /^Mode/ }).selectOption('extract');
    await button(page, '21%').click();
    await label(page, 'Amount').fill('100');
    assert.match(await res.innerText(), /Net\s+82\.64\s+Tax \(21%\)\s+17\.36\s+Gross\s+100\.00/);
    await label(page, 'Rate %').fill('7.5');
    await page.getByRole('combobox', { name: /^Mode/ }).selectOption('add');
    await label(page, 'Amount').fill('10');
    assert.match(await res.innerText(), /Gross\s+10\.75/);
    await noError(page);
  },
  async discount(page) {
    const res = page.getByTestId('discount-result');
    await label(page, 'Original price').fill('200');
    await label(page, 'Discount').fill('25');
    await label(page, 'Extra % off (stacked)').fill('10');
    await label(page, 'Tax % after discount').fill('8');
    const text = await res.innerText();
    assert.match(text, /Extra discount\s+−15\.00/);
    assert.match(text, /You save\s+65\.00 \(32\.50%\)/);
    assert.match(text, /Final price\s+145\.80/);
    await page.getByRole('combobox', { name: /^Discount type/ }).selectOption('amount');
    await label(page, 'Discount').fill('250');
    assert.match(await page.locator('.tool-body .err').innerText(), /larger than the price/);
  },
};

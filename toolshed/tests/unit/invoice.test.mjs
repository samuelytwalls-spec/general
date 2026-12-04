import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeTotals, formatMoney, currencyDecimals, defaultInvoice, normalizeInvoice } from '../../tools/lib/invoice.js';

test('3 x 19.99 at 8.875% tax', () => {
  const t = computeTotals({ items: [{ qty: 3, price: 19.99, tax: 8.875 }] });
  assert.equal(t.subtotal, 5997);
  assert.deepEqual(t.taxes, [{ rate: 8.875, base: 5997, tax: 532 }]); // 532.23
  assert.equal(t.total, 6529);
  assert.equal(formatMoney(t.total, 'USD', 'en-US'), '$65.29');
});

test('tax is grouped by rate and a discount is spread across rates', () => {
  const items = [{ qty: 3, price: 19.99, tax: 8.875 }, { qty: 1, price: 50, tax: 0 }, { qty: 2, price: 0.125, tax: 8.875 }];
  const t = computeTotals({ items, discountType: 'percent', discount: 10, shipping: 4.5 });
  assert.deepEqual(t.lines, [5997, 5000, 25]);
  assert.equal(t.subtotal, 11022);
  assert.equal(t.discount, 1102); // 1102.2
  // rate 0 gets round(1102 * 5000 / 11022) = 500, rate 8.875 gets the remaining 602
  assert.deepEqual(t.taxes, [{ rate: 0, base: 4500, tax: 0 }, { rate: 8.875, base: 5420, tax: 481 }]);
  assert.equal(t.shipping, 450);
  assert.equal(t.total, 11022 - 1102 + 481 + 450);
});

test('fixed discounts are capped at the subtotal; line rounding is half away from zero', () => {
  const t = computeTotals({ items: [{ qty: 1, price: 10, tax: 20 }], discountType: 'amount', discount: 25 });
  assert.equal(t.discount, 1000);
  assert.equal(t.total, 0);
  assert.equal(computeTotals({ items: [{ qty: 1, price: 1.005, tax: 0 }] }).total, 101);
  assert.equal(computeTotals({ items: [{ qty: '', price: 'x', tax: null }] }).total, 0);
});

test('JPY has no minor unit', () => {
  assert.equal(currencyDecimals('JPY'), 0);
  const t = computeTotals({ items: [{ qty: 3, price: 333.5, tax: 10 }], currency: 'JPY' });
  assert.equal(t.subtotal, 1001); // 1000.5 rounds up
  assert.equal(t.total, 1101); // tax 100.1 -> 100
  assert.equal(formatMoney(t.total, 'JPY', 'en-US'), '¥1,101');
  assert.equal(formatMoney(123456, 'EUR', 'en-US'), '€1,234.56');
});

test('normalizeInvoice keeps known fields and rejects bad data', () => {
  const inv = defaultInvoice(new Date(2026, 0, 31));
  assert.equal(inv.issueDate, '2026-01-31');
  assert.equal(inv.dueDate, '2026-03-02');
  const back = normalizeInvoice(JSON.parse(JSON.stringify({ ...inv, number: 'A-1', extra: 'dropped', items: [{ desc: 'x', qty: '2', price: 3, tax: 0 }] })));
  assert.equal(back.number, 'A-1');
  assert.equal('extra' in back, false);
  assert.deepEqual(back.items, [{ desc: 'x', qty: 2, price: 3, tax: 0 }]);
  assert.throws(() => normalizeInvoice([]), /expected a JSON object/);
  assert.throws(() => normalizeInvoice({ items: 'no' }), /items must be a list/);
  assert.throws(() => normalizeInvoice({ items: [{ qty: 'abc' }] }), /items\[0\]\.qty must be a number/);
  assert.throws(() => normalizeInvoice({ items: [], currency: 'usd' }), /3-letter/);
  assert.throws(() => normalizeInvoice({ items: [], seller: { name: 5 } }), /seller\.name must be text/);
  assert.throws(() => normalizeInvoice({ items: [], discountType: 'half' }), /discountType/);
});

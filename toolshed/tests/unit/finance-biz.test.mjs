import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roundScaled, roundHalfAway, solveMargin, breakEven, vat, discount } from '../../tools/lib/finance-biz.js';

test('rounds half away from zero without binary artefacts', () => {
  assert.equal(roundHalfAway(1.005), 1.01);
  assert.equal(roundHalfAway(-1.005), -1.01);
  assert.equal(roundHalfAway(2.675), 2.68);
  assert.equal(roundScaled(0.5), 1);
  assert.equal(roundScaled(-0.5), -1);
  assert.equal(Object.is(roundScaled(-0.4), 0), true);
  assert.equal(roundScaled(1e-7, 2), 0);
});

test('margin and markup from any two values', () => {
  const close = (r, exp) => { for (const [k, v] of Object.entries(exp)) assert.ok(Math.abs(r[k] - v) < 1e-9, `${k}: ${r[k]} vs ${v}`); };
  const all = { cost: 60, price: 100, profit: 40, margin: 40, markup: 200 / 3 };
  close(solveMargin({ cost: 60, price: 100 }), all);
  close(solveMargin({ cost: 60, margin: 40 }), all);
  close(solveMargin({ cost: 60, markup: 200 / 3 }), all);
  close(solveMargin({ cost: 60, profit: 40 }), all);
  close(solveMargin({ price: 100, margin: 40 }), all);
  close(solveMargin({ price: 100, markup: 200 / 3 }), all);
  close(solveMargin({ price: 100, profit: 40 }), all);
  close(solveMargin({ profit: 40, margin: 40 }), all);
  close(solveMargin({ profit: 40, markup: 200 / 3 }), all);
  assert.throws(() => solveMargin({ margin: 40, markup: 50 }), /also enter cost, price or profit/);
  assert.throws(() => solveMargin({ cost: 60, margin: 100 }), /below 100%/);
  assert.throws(() => solveMargin({ cost: 60 }), /exactly two/);
  assert.ok(Number.isNaN(solveMargin({ cost: 0, price: 10 }).markup));
});

test('break-even units round up and reject unprofitable prices', () => {
  assert.deepEqual(breakEven(1000, 50, 30), { contribution: 20, exact: 50, units: 50, revenue: 2500, exactRevenue: 2500 });
  assert.equal(breakEven(1000, 50, 33).units, 59); // 58.82 -> 59
  assert.equal(breakEven(100, 1.1, 1).units, 1000); // 100 / 0.1 is 1000.0000000000001 in floats
  assert.equal(breakEven(0, 5, 1).units, 0);
  assert.throws(() => breakEven(1000, 30, 30), /greater than the variable cost/);
  assert.throws(() => breakEven(-1, 30, 10), /at least 0/);
});

test('VAT added to net or extracted from gross', () => {
  assert.deepEqual(vat(100, 20, 'add'), { net: 100, tax: 20, gross: 120 });
  assert.deepEqual(vat(120, 20, 'extract'), { net: 100, tax: 20, gross: 120 });
  assert.deepEqual(vat(10, 7.5, 'add'), { net: 10, tax: 0.75, gross: 10.75 });
  assert.deepEqual(vat(100, 21, 'extract'), { net: 82.64, tax: 17.36, gross: 100 });
  assert.deepEqual(vat(0.1, 5, 'add'), { net: 0.1, tax: 0.01, gross: 0.11 }); // 0.005 rounds up
});

test('discounts stack and tax applies after', () => {
  const r = discount({ price: 200, type: 'percent', value: 25, extra: 10, tax: 8 });
  assert.deepEqual(r, { price: 200, first: 50, second: 15, after: 135, savings: 65, savingsPct: 32.5, tax: 10.8, final: 145.8 });
  assert.equal(discount({ price: 19.99, type: 'amount', value: 5 }).final, 14.99);
  assert.throws(() => discount({ price: 10, type: 'amount', value: 11 }), /larger than the price/);
  assert.throws(() => discount({ price: 10, value: 120 }), /at most 100/);
});

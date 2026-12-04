import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compound, monthlyPayment, amortize, yearly } from '../../tools/lib/finance.js';

const cents = v => Math.round(v * 100) / 100;

test('compound interest without contributions matches the closed form', () => {
  assert.equal(cents(compound({ principal: 1000, rate: 5, years: 10, perYear: 1 }).balance), 1628.89);
  assert.equal(cents(compound({ principal: 1000, rate: 5, years: 10, perYear: 4 }).balance), cents(1000 * (1 + 0.05 / 4) ** 40));
  assert.equal(cents(compound({ principal: 1000, rate: 5, years: 10, perYear: 365 }).balance), cents(1000 * (1 + 0.05 / 365) ** 3650));
});
test('monthly contributions at end of period (annuity formula)', () => {
  const r = compound({ principal: 0, rate: 6, years: 10, perYear: 12, monthly: 100 });
  assert.equal(cents(r.balance), cents(100 * ((1.005 ** 120 - 1) / 0.005)));
  assert.equal(r.contributions, 12000);
  assert.equal(cents(r.interest), cents(r.balance - 12000));
  assert.equal(r.rows.length, 10);
  assert.equal(r.rows.at(-1).balance, r.balance);
  assert.equal(compound({ principal: 100, rate: 0, years: 2, monthly: 10 }).balance, 340);
});
test('loan payment and schedule', () => {
  assert.equal(cents(monthlyPayment(100000, 6, 30)), 599.55);
  assert.equal(cents(monthlyPayment(12000, 0, 1)), 1000);
  const s = amortize({ amount: 100000, rate: 6, years: 30 });
  assert.equal(s.months, 360);
  assert.equal(s.rows.at(-1).balance, 0);
  assert.equal(cents(s.totalInterest), cents(monthlyPayment(100000, 6, 30) * 360 - 100000));
  assert.equal(cents(s.rows[0].interest), 500);
});
test('extra payments shorten the loan; 0% works', () => {
  const base = amortize({ amount: 100000, rate: 6, years: 30 });
  const fast = amortize({ amount: 100000, rate: 6, years: 30, extra: 200 });
  assert.equal(fast.months, Math.ceil(-Math.log(1 - 500 / 799.55) / Math.log(1.005))); // 197
  assert.ok(fast.totalInterest < base.totalInterest);
  assert.equal(fast.rows.at(-1).balance, 0);
  assert.ok(fast.rows.at(-1).payment <= 599.56 + 200);
  const zero = amortize({ amount: 1200, rate: 0, years: 1 });
  assert.equal(zero.months, 12); assert.equal(zero.totalInterest, 0);
});
test('yearly grouping', () => {
  const s = amortize({ amount: 100000, rate: 6, years: 30 });
  const y = yearly(s.rows);
  assert.equal(y.length, 30);
  assert.equal(cents(y.reduce((a, r) => a + r.interest, 0)), cents(s.totalInterest));
  assert.equal(y[0].balance, s.rows[11].balance);
});

// Pure pricing math for the business calculators (margin, break-even, VAT, discount).
//
// Money rounding: amounts are converted to integer cents and every intermediate money result
// (a tax, a discount) is rounded half away from zero to whole cents, so 1.005 -> 1.01 and
// -1.005 -> -1.01. Percentages and ratios are not rounded here; the UI rounds them for display.

/**
 * Round x to `d` decimals, half away from zero, and return the result scaled by 10^d as an
 * integer. Shifting through the decimal string ("1.005e2") avoids binary artefacts such as
 * 1.005 * 100 === 100.49999999999999.
 */
export function roundScaled(x, d = 0) {
  if (!Number.isFinite(x)) return NaN;
  const a = Math.abs(x);
  const shifted = /e/i.test(String(a)) ? a * 10 ** d : Number(a + 'e' + d);
  return Math.sign(x) * Math.round(shifted) + 0; // + 0 turns -0 into 0
}

/** Round x to `d` decimals, half away from zero. */
export const roundHalfAway = (x, d = 2) => roundScaled(x, d) / 10 ** d;

const cents = x => roundScaled(x, 2);
const fromCents = c => c / 100;

function need(v, name, { min = 0, max = Infinity } = {}) {
  if (!Number.isFinite(v)) throw new Error(`${name} must be a number`);
  if (v < min) throw new Error(`${name} must be at least ${min}`);
  if (v > max) throw new Error(`${name} must be at most ${max}`);
  return v;
}

export const MARGIN_FIELDS = ['cost', 'price', 'profit', 'margin', 'markup'];

/**
 * Given exactly two of { cost, price, profit, margin, markup } (margin and markup in percent),
 * return all five. Margin = profit / price, markup = profit / cost; either is NaN when its
 * denominator is 0. Throws a readable error when the pair does not determine a price.
 */
export function solveMargin(known) {
  const k = Object.fromEntries(MARGIN_FIELDS.filter(f => Number.isFinite(known[f])).map(f => [f, known[f]]));
  const has = (...f) => f.every(x => x in k);
  if (Object.keys(k).length !== 2) throw new Error('Enter exactly two values');
  let cost, price;
  const m = k.margin / 100, u = k.markup / 100;
  if (has('cost', 'price')) ({ cost, price } = k);
  else if (has('cost', 'profit')) { cost = k.cost; price = k.cost + k.profit; }
  else if (has('price', 'profit')) { price = k.price; cost = k.price - k.profit; }
  else if (has('cost', 'markup')) { cost = k.cost; price = cost * (1 + u); }
  else if (has('price', 'margin')) { price = k.price; cost = price * (1 - m); }
  else if (has('cost', 'margin')) {
    if (m >= 1) throw new Error('Margin must be below 100% to work out a price from the cost');
    cost = k.cost; price = cost / (1 - m);
  } else if (has('price', 'markup')) {
    if (u <= -1) throw new Error('Markup must be above -100%');
    price = k.price; cost = price / (1 + u);
  } else if (has('profit', 'margin')) {
    if (m === 0) throw new Error('A margin of 0% gives no price for this profit');
    price = k.profit / m; cost = price - k.profit;
  } else if (has('profit', 'markup')) {
    if (u === 0) throw new Error('A markup of 0% gives no cost for this profit');
    cost = k.profit / u; price = cost + k.profit;
  } else throw new Error('Margin and markup alone do not fix a price: also enter cost, price or profit');
  const profit = price - cost;
  return { cost, price, profit, margin: price ? profit / price * 100 : NaN, markup: cost ? profit / cost * 100 : NaN };
}

/**
 * Break-even point. Units are rounded up to a whole unit (a tiny tolerance absorbs float noise
 * such as 100 / 0.1 === 1000.0000000000001). `exact` is the fractional crossing for charts.
 */
export function breakEven(fixed, price, variable) {
  need(fixed, 'Fixed costs'); need(price, 'Price per unit'); need(variable, 'Variable cost per unit');
  if (price <= variable) throw new Error('Price per unit must be greater than the variable cost per unit, or costs are never covered');
  const contribution = price - variable;
  const exact = fixed / contribution;
  const units = Math.max(0, Math.ceil(exact - 1e-9));
  return { contribution, exact, units, revenue: fromCents(cents(units * price)), exactRevenue: exact * price };
}

/** Add tax to a net amount ('add') or take it out of a gross amount ('extract'). Rate in percent. */
export function vat(amount, rate, mode = 'add') {
  need(amount, 'Amount', { min: -Infinity }); need(rate, 'Rate', { max: 1000 });
  if (mode === 'add') {
    const net = cents(amount), tax = roundScaled(net * rate / 100);
    return { net: fromCents(net), tax: fromCents(tax), gross: fromCents(net + tax) };
  }
  const gross = cents(amount), net = roundScaled(gross * 100 / (100 + rate));
  return { net: fromCents(net), tax: fromCents(gross - net), gross: fromCents(gross) };
}

/**
 * Price after a discount (percent or fixed amount), an optional second percentage taken off the
 * already-discounted price, and optional tax on the discounted price.
 */
export function discount({ price, type = 'percent', value = 0, extra = 0, tax = 0 }) {
  need(price, 'Original price'); need(value, 'Discount'); need(extra || 0, 'Extra discount', { max: 100 }); need(tax || 0, 'Tax');
  const p = cents(price);
  let first;
  if (type === 'percent') { need(value, 'Discount', { max: 100 }); first = roundScaled(p * value / 100); }
  else { first = cents(value); if (first > p) throw new Error('The discount is larger than the price'); }
  const after1 = p - first;
  const second = roundScaled(after1 * (extra || 0) / 100);
  const after = after1 - second;
  const taxC = roundScaled(after * (tax || 0) / 100);
  const savings = p - after;
  return {
    price: fromCents(p), first: fromCents(first), second: fromCents(second), after: fromCents(after),
    savings: fromCents(savings), savingsPct: p ? savings / p * 100 : 0, tax: fromCents(taxC), final: fromCents(after + taxC),
  };
}

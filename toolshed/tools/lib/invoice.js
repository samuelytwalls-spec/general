// Invoice and receipt data: defaults, validation and totals. No DOM access.
//
// Money rounding: all totals are computed in integer minor units of the currency (cents, or whole
// yen for JPY). Each line's net amount is qty x unit price rounded half away from zero to the
// minor unit. A discount is taken off the subtotal and spread over the tax rates in proportion to
// their net amounts (the last rate takes the rounding remainder), then tax is computed once per
// rate on the discounted net and rounded half away from zero. Shipping is added untaxed.
import { roundScaled } from './finance-biz.js';

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD', 'INR', 'CHF', 'CNY', 'SEK', 'NOK', 'DKK', 'NZD', 'SGD', 'HKD', 'MXN', 'BRL', 'ZAR', 'PLN'];

/** Number of minor-unit digits for an ISO 4217 code (USD 2, JPY 0). Throws RangeError on bad codes. */
export const currencyDecimals = currency => new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits;

/** Format an amount held in minor units. */
export function formatMoney(minor, currency, locale) {
  const d = currencyDecimals(currency);
  return new Intl.NumberFormat(locale, { style: 'currency', currency, minimumFractionDigits: d, maximumFractionDigits: d }).format(minor / 10 ** d);
}

const num = v => (Number.isFinite(+v) && v !== '' && v != null ? +v : 0);

/**
 * Totals for a list of items { qty, price, tax } (tax in percent).
 * discount: { type: 'percent' | 'amount', value }. Every money value returned is in minor units.
 */
export function computeTotals({ items = [], currency = 'USD', discountType = 'percent', discount = 0, shipping = 0 }) {
  const d = currencyDecimals(currency);
  const lines = items.map(it => roundScaled(num(it.qty) * num(it.price), d));
  const subtotal = lines.reduce((a, b) => a + b, 0);
  let disc = discountType === 'amount' ? roundScaled(num(discount), d) : roundScaled(subtotal * num(discount) / 100);
  disc = Math.min(Math.max(disc, 0), Math.max(subtotal, 0));
  const byRate = new Map();
  items.forEach((it, i) => { const r = num(it.tax); byRate.set(r, (byRate.get(r) || 0) + lines[i]); });
  const rates = [...byRate.keys()].sort((a, b) => a - b);
  let left = disc;
  const taxes = rates.map((rate, i) => {
    const net = byRate.get(rate);
    const share = i === rates.length - 1 ? left : (subtotal ? roundScaled(disc * net / subtotal) : 0);
    left -= share;
    const base = net - share;
    return { rate, base, tax: roundScaled(base * rate / 100) };
  });
  const taxTotal = taxes.reduce((a, t) => a + t.tax, 0);
  const ship = roundScaled(num(shipping), d);
  return { decimals: d, lines, subtotal, discount: disc, taxes, taxTotal, shipping: ship, total: subtotal - disc + taxTotal + ship };
}

const isoDate = dt => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
const party = () => ({ name: '', address: '', email: '', taxId: '' });

export function defaultInvoice(today = new Date()) {
  const due = new Date(today); due.setDate(due.getDate() + 30);
  return {
    number: 'INV-0001', issueDate: isoDate(today), dueDate: isoDate(due), currency: 'USD',
    seller: party(), client: party(),
    items: [{ desc: '', qty: 1, price: 0, tax: 0 }],
    discountType: 'percent', discount: 0, shipping: 0, notes: '', terms: 'Payment due within 30 days.',
  };
}

/** Validate untrusted invoice data (an imported file or a stored draft) and return a clean copy. */
export function normalizeInvoice(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('Not an invoice: expected a JSON object');
  const out = defaultInvoice();
  const str = (src, key, where) => {
    if (src[key] == null) return undefined;
    if (typeof src[key] !== 'string') throw new Error(`${where}${key} must be text`);
    return src[key];
  };
  const number = (src, key, where) => {
    if (src[key] == null || src[key] === '') return 0;
    const v = typeof src[key] === 'string' ? Number(src[key]) : src[key];
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`${where}${key} must be a number`);
    return v;
  };
  for (const k of ['number', 'issueDate', 'dueDate', 'notes', 'terms']) out[k] = str(o, k, '') ?? out[k];
  for (const p of ['seller', 'client']) {
    if (o[p] == null) continue;
    if (typeof o[p] !== 'object' || Array.isArray(o[p])) throw new Error(`${p} must be an object`);
    for (const k of Object.keys(out[p])) out[p][k] = str(o[p], k, p + '.') ?? '';
  }
  if (o.currency != null) {
    if (typeof o.currency !== 'string' || !/^[A-Z]{3}$/.test(o.currency)) throw new Error('currency must be a 3-letter ISO code');
    try { currencyDecimals(o.currency); } catch { throw new Error('Unknown currency ' + o.currency); }
    out.currency = o.currency;
  }
  if (!Array.isArray(o.items)) throw new Error('items must be a list');
  if (o.items.length > 500) throw new Error('Too many items (500 at most)');
  out.items = o.items.map((it, i) => {
    if (!it || typeof it !== 'object') throw new Error(`items[${i}] must be an object`);
    const w = `items[${i}].`;
    return { desc: str(it, 'desc', w) ?? '', qty: number(it, 'qty', w), price: number(it, 'price', w), tax: number(it, 'tax', w) };
  });
  if (o.discountType != null) {
    if (!['percent', 'amount'].includes(o.discountType)) throw new Error('discountType must be "percent" or "amount"');
    out.discountType = o.discountType;
  }
  out.discount = number(o, 'discount', '');
  out.shipping = number(o, 'shipping', '');
  return out;
}

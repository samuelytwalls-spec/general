// Tools for the 'business' category: invoices, receipts and pricing calculators.
// Money math lives in tools/lib/invoice.js and tools/lib/finance-biz.js. All user text is set with
// text nodes (h() children), never parsed as HTML.
import { h, btn, panel, row, field, kvTable, download, pickFile, optionControls, toast } from '../js/ui.js';
import * as store from '../js/store.js';
import { CURRENCIES, computeTotals, formatMoney, defaultInvoice, normalizeInvoice } from './lib/invoice.js';
import { MARGIN_FIELDS, solveMargin, breakEven, vat, discount, roundHalfAway, roundScaled } from './lib/finance-biz.js';

const fmt = (n, d = 2) => Number.isFinite(n) ? n.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d }) : '—';
const pct = n => Number.isFinite(n) ? fmt(n) + '%' : '—';
const rateLabel = r => `${+r}%`;
const today = () => defaultInvoice().issueDate;

function fmtDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  return m ? new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : s || '';
}

/** A <style> that, when printing, hides the page except the element matching `sel`. */
const printStyle = (sel, extra = '') => h('style', {}, extra +
  `@media print{@page{margin:12mm}body *{visibility:hidden!important}${sel},${sel} *{visibility:visible!important}` +
  `${sel}{position:absolute;left:0;top:0;width:100%;margin:0;border:0!important;border-radius:0}}`);

/** Bind an input to getObj()[key]; numbers are stored as numbers (empty -> 0). */
function bind(getObj, key, input, onChange) {
  const isNum = input.type === 'number';
  input.value = getObj()[key] ?? '';
  input.addEventListener('input', () => { getObj()[key] = isNum ? (input.value === '' ? 0 : Number(input.value)) : input.value; onChange(); });
  return input;
}

/** Editable rows of line items. getItems() returns the live array; cols: { key, label, type, w }. */
function itemsEditor(getItems, cols, onChange) {
  const el = h('div');
  const build = () => {
    const items = getItems();
    const grid = h('div', { style: `display:grid;grid-template-columns:${cols.map(c => c.w).join(' ')} auto;gap:6px;align-items:center;margin-bottom:8px` },
      cols.map(c => h('small', { style: 'color:var(--muted)' }, c.label)), h('span'),
      items.map((it, i) => [
        ...cols.map(c => bind(() => it, c.key, h('input', { type: c.type, step: c.type === 'number' ? 'any' : null, 'aria-label': `${c.label} ${i + 1}`, style: 'width:100%;min-width:0' }), onChange)),
        h('button', { class: 'btn', type: 'button', 'aria-label': `Remove item ${i + 1}`, title: 'Remove item', onclick: () => { items.splice(i, 1); build(); onChange(); } }, '×'),
      ]));
    el.replaceChildren(grid, row(btn('Add item', () => { items.push(Object.fromEntries(cols.map(c => [c.key, c.key === 'qty' ? 1 : c.type === 'number' ? 0 : '']))); build(); onChange(); })));
  };
  build();
  return { el, build };
}

const currencySelect = () => h('select', {}, CURRENCIES.map(c => h('option', { value: c }, c)));

const INVOICE_CSS = `.invoice-doc{background:#fff;color:#1a1a1a;border:1px solid var(--border);border-radius:8px;padding:28px;font-size:13px;line-height:1.45}
.invoice-doc .inv-head{display:flex;justify-content:space-between;gap:16px;align-items:flex-start;margin-bottom:20px}
.invoice-doc .inv-title{font-size:24px;font-weight:700;letter-spacing:.06em}
.invoice-doc .inv-parties{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:20px}
.invoice-doc .lbl{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:#666;margin-bottom:2px}
.invoice-doc .pre{white-space:pre-line;overflow-wrap:anywhere}
.invoice-doc table{width:100%;border-collapse:collapse}
.invoice-doc .inv-items th{text-align:left;border-bottom:2px solid #222;padding:6px 4px;font-size:11px;text-transform:uppercase}
.invoice-doc .inv-items td{border-bottom:1px solid #ddd;padding:6px 4px;vertical-align:top}
.invoice-doc .num{text-align:right;white-space:nowrap}
.invoice-doc .inv-totals{width:auto;min-width:55%;margin:14px 0 0 auto}
.invoice-doc .inv-totals td{padding:3px 4px}
.invoice-doc .inv-totals .total td{border-top:2px solid #222;font-weight:700;font-size:15px;padding-top:6px}
.invoice-doc .inv-note{margin-top:18px}
`;

function renderInvoiceDoc(doc, inv) {
  const t = computeTotals(inv);
  const m = v => formatMoney(v, inv.currency);
  const unit = new Intl.NumberFormat(undefined, { style: 'currency', currency: inv.currency, minimumFractionDigits: t.decimals, maximumFractionDigits: Math.max(t.decimals, 4) });
  const partyBlock = (label, p) => h('div', {}, h('div', { class: 'lbl' }, label),
    h('div', { style: 'font-weight:600' }, p.name), h('div', { class: 'pre' }, p.address), h('div', {}, p.email), p.taxId ? h('div', {}, 'Tax ID: ', p.taxId) : '');
  const tr = (label, value, attrs = {}) => h('tr', attrs, h('td', {}, label), h('td', { class: 'num' }, value));
  doc.replaceChildren(
    h('div', { class: 'inv-head' },
      h('div', {}, h('div', { class: 'inv-title' }, 'INVOICE'), h('div', {}, '# ', inv.number)),
      h('div', { style: 'text-align:right' }, h('div', {}, 'Issued: ', fmtDate(inv.issueDate)), h('div', {}, 'Due: ', fmtDate(inv.dueDate)))),
    h('div', { class: 'inv-parties' }, partyBlock('From', inv.seller), partyBlock('Bill to', inv.client)),
    h('table', { class: 'inv-items' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Description'), h('th', { class: 'num' }, 'Qty'), h('th', { class: 'num' }, 'Unit price'), h('th', { class: 'num' }, 'Tax'), h('th', { class: 'num' }, 'Amount'))),
      h('tbody', {}, inv.items.map((it, i) => h('tr', {},
        h('td', { class: 'pre' }, it.desc), h('td', { class: 'num' }, String(it.qty)), h('td', { class: 'num' }, unit.format(it.price || 0)),
        h('td', { class: 'num' }, rateLabel(it.tax || 0)), h('td', { class: 'num' }, m(t.lines[i])))))),
    h('table', { class: 'inv-totals' }, h('tbody', {},
      tr('Subtotal', m(t.subtotal)),
      t.discount ? tr(inv.discountType === 'percent' ? `Discount (${rateLabel(inv.discount)})` : 'Discount', '−' + m(t.discount)) : '',
      t.taxes.filter(x => x.rate || x.tax).map(x => tr(`Tax ${rateLabel(x.rate)}`, m(x.tax))),
      t.shipping ? tr('Shipping', m(t.shipping)) : '',
      h('tr', { class: 'total' }, h('td', {}, 'Total'), h('td', { class: 'num', 'data-testid': 'invoice-total' }, m(t.total))))),
    inv.notes ? h('div', { class: 'inv-note' }, h('div', { class: 'lbl' }, 'Notes'), h('div', { class: 'pre' }, inv.notes)) : '',
    inv.terms ? h('div', { class: 'inv-note' }, h('div', { class: 'lbl' }, 'Payment terms'), h('div', { class: 'pre' }, inv.terms)) : '');
}

const DRAFT = 'invoice:';
function draftNames() {
  try { return Object.keys(localStorage).filter(k => k.startsWith('toolshed:' + DRAFT)).map(k => k.slice(('toolshed:' + DRAFT).length)).sort(); }
  catch { return []; }
}

function invoiceTool(el) {
  let inv = defaultInvoice();
  const err = h('div', { class: 'err' });
  const doc = h('div', { class: 'invoice-doc', 'data-testid': 'invoice-doc' });
  const form = h('div');
  const draftSel = h('select', {});
  const update = () => { renderInvoiceDoc(doc, inv); };
  const get = () => inv;
  const sub = key => () => inv[key];
  const input = (label, getObj, key, type = 'text') => field(label, bind(getObj, key, h('input', { type, step: type === 'number' ? 'any' : null }), update));
  const area = (label, getObj, key) => field(label, bind(getObj, key, h('textarea', { rows: 3 }), update));
  const partyForm = (title, who) => panel(h('b', {}, title),
    input(`${who === 'seller' ? 'Seller' : 'Client'} name`, sub(who), 'name'), area(`${who === 'seller' ? 'Seller' : 'Client'} address`, sub(who), 'address'),
    input(`${who === 'seller' ? 'Seller' : 'Client'} email`, sub(who), 'email', 'email'), input(`${who === 'seller' ? 'Seller' : 'Client'} tax ID`, sub(who), 'taxId'));
  const items = itemsEditor(() => inv.items, [
    { key: 'desc', label: 'Description', type: 'text', w: 'minmax(8em,1fr)' },
    { key: 'qty', label: 'Qty', type: 'number', w: '4.5em' },
    { key: 'price', label: 'Unit price', type: 'number', w: '6.5em' },
    { key: 'tax', label: 'Tax %', type: 'number', w: '5em' },
  ], update);
  const buildForm = () => {
    items.build();
    const discType = bind(get, 'discountType', h('select', {}, h('option', { value: 'percent' }, '%'), h('option', { value: 'amount' }, 'Amount')), update);
    form.replaceChildren(
      panel(row(input('Invoice number', get, 'number'), input('Issue date', get, 'issueDate', 'date'), input('Due date', get, 'dueDate', 'date'),
        field('Currency', bind(get, 'currency', currencySelect(), update)))),
      h('div', { class: 'cols' }, partyForm('From', 'seller'), partyForm('Bill to', 'client')),
      panel(h('b', {}, 'Items'), items.el),
      panel(row(field('Discount type', discType), input('Discount', get, 'discount', 'number'), input('Shipping', get, 'shipping', 'number')),
        area('Notes', get, 'notes'), area('Payment terms', get, 'terms')));
    update();
  };
  const refreshDrafts = select => {
    const names = draftNames();
    draftSel.replaceChildren(...(names.length ? names.map(n => h('option', { value: n }, n)) : [h('option', { value: '' }, '(no drafts)')]));
    if (select && names.includes(select)) draftSel.value = select;
  };
  const load = data => { inv = normalizeInvoice(data); buildForm(); err.textContent = ''; };
  const actions = panel(row(
    btn('Print / Save as PDF', () => window.print(), true),
    btn('Save draft', () => { const name = inv.number.trim() || 'untitled'; store.set(DRAFT + name, inv); refreshDrafts(name); toast('Draft saved: ' + name); }),
    field('Draft', draftSel),
    btn('Load draft', () => {
      if (!draftSel.value) { err.textContent = 'No saved drafts'; return; }
      try { load(store.get(DRAFT + draftSel.value)); } catch (e) { err.textContent = 'Could not load draft: ' + e.message; }
    }),
    btn('Delete draft', () => { if (!draftSel.value) return; try { localStorage.removeItem('toolshed:' + DRAFT + draftSel.value); } catch { /* storage disabled */ } refreshDrafts(); }),
    btn('Export JSON', () => download(JSON.stringify(inv, null, 2), (inv.number.replace(/[^\w.-]+/g, '-') || 'invoice') + '.json', 'application/json')),
    btn('Import JSON', () => pickFile(async f => {
      try { if (f.size > 1e6) throw new Error('File is too large'); load(JSON.parse(await f.text())); }
      catch (e) { err.textContent = 'Import failed: ' + e.message; }
    }, { accept: '.json,application/json' }))), err);
  el.append(printStyle('.invoice-doc', INVOICE_CSS), actions, h('div', { class: 'cols' }, form, h('div', {}, doc)));
  refreshDrafts();
  buildForm();
}

const RECEIPT_CSS = `.receipt-doc{background:#fff;color:#111;width:300px;max-width:100%;margin:0 auto;padding:18px 16px;font-family:var(--mono);font-size:12px;line-height:1.5;border:1px dashed #999}
.receipt-doc .c{text-align:center}.receipt-doc .sp{display:flex;justify-content:space-between;gap:8px}
.receipt-doc hr{border:0;border-top:1px dashed #999;margin:8px 0}.receipt-doc .big{font-weight:700;font-size:14px}
`;

function receiptTool(el) {
  const r = { business: '', number: 'R-0001', date: today(), currency: 'USD', payment: 'Card', tax: 0, items: [{ desc: '', qty: 1, price: 0 }] };
  const get = () => r;
  const doc = h('div', { class: 'receipt-doc', 'data-testid': 'receipt-doc' });
  const update = () => {
    const t = computeTotals({ items: r.items.map(i => ({ ...i, tax: r.tax })), currency: r.currency });
    const m = v => formatMoney(v, r.currency);
    const sp = (a, b, cls) => h('div', { class: 'sp' + (cls ? ' ' + cls : '') }, h('span', {}, a), h('span', {}, b));
    doc.replaceChildren(
      h('div', { class: 'c big' }, r.business || 'Receipt'), h('div', { class: 'c' }, 'Receipt ', r.number), h('div', { class: 'c' }, fmtDate(r.date)), h('hr'),
      r.items.map((it, i) => h('div', {}, h('div', {}, it.desc), sp(`  ${it.qty} × ${formatMoney(roundScaled(it.price || 0, t.decimals), r.currency)}`, m(t.lines[i])))),
      h('hr'), sp('Subtotal', m(t.subtotal)), sp(`Tax ${rateLabel(r.tax || 0)}`, m(t.taxTotal)),
      h('div', { class: 'sp big' }, h('span', {}, 'TOTAL'), h('span', { 'data-testid': 'receipt-total' }, m(t.total))),
      h('hr'), h('div', { class: 'c' }, 'Paid by ', r.payment), h('div', { class: 'c' }, 'Thank you!'));
  };
  const input = (label, key, type = 'text') => field(label, bind(get, key, h('input', { type, step: type === 'number' ? 'any' : null }), update));
  const items = itemsEditor(() => r.items, [
    { key: 'desc', label: 'Description', type: 'text', w: 'minmax(8em,1fr)' },
    { key: 'qty', label: 'Qty', type: 'number', w: '4.5em' },
    { key: 'price', label: 'Price', type: 'number', w: '6.5em' },
  ], update);
  const payment = bind(get, 'payment', h('select', {}, ['Cash', 'Card', 'Bank transfer', 'Mobile payment', 'Check', 'Other'].map(p => h('option', { value: p }, p))), update);
  el.append(printStyle('.receipt-doc', RECEIPT_CSS), h('div', { class: 'cols' },
    h('div', {},
      panel(row(input('Business name', 'business'), input('Receipt no.', 'number'), input('Date', 'date', 'date')),
        row(field('Currency', bind(get, 'currency', currencySelect(), update)), field('Payment method', payment), input('Tax %', 'tax', 'number'))),
      panel(h('b', {}, 'Items'), items.el),
      row(btn('Print', () => window.print(), true))),
    h('div', {}, doc)));
  update();
}

function marginTool(el) {
  const labels = { cost: 'Cost', price: 'Price', profit: 'Profit', margin: 'Margin %', markup: 'Markup %' };
  const inputs = {};
  let recent = []; // fields the user typed into, oldest first; the last two are the inputs
  const out = h('div', { 'data-testid': 'margin-result' });
  const formulas = h('div', { class: 'out', style: 'margin-top:10px' });
  const err = h('div', { class: 'err' });
  const run = () => {
    const given = recent.slice(-2);
    for (const f of MARGIN_FIELDS) inputs[f].style.background = given.includes(f) ? '' : 'var(--panel2)';
    err.textContent = '';
    if (given.length < 2) { out.replaceChildren(h('p', {}, 'Enter any two values; the others are worked out.')); formulas.replaceChildren(); return; }
    try {
      const r = solveMargin(Object.fromEntries(given.map(f => [f, Number(inputs[f].value)])));
      for (const f of MARGIN_FIELDS) if (!given.includes(f)) inputs[f].value = Number.isFinite(r[f]) ? String(roundHalfAway(r[f], 2)) : '';
      out.replaceChildren(kvTable([['Cost', fmt(r.cost)], ['Price', fmt(r.price)], ['Profit', fmt(r.profit)], ['Margin', pct(r.margin)], ['Markup', pct(r.markup)]]));
      formulas.replaceChildren(
        h('div', {}, `Profit = Price − Cost = ${fmt(r.price)} − ${fmt(r.cost)} = ${fmt(r.profit)}`),
        h('div', {}, `Margin = Profit ÷ Price = ${fmt(r.profit)} ÷ ${fmt(r.price)} = ${pct(r.margin)}`),
        h('div', {}, `Markup = Profit ÷ Cost = ${fmt(r.profit)} ÷ ${fmt(r.cost)} = ${pct(r.markup)}`));
    } catch (e) { out.replaceChildren(); formulas.replaceChildren(); err.textContent = e.message; }
  };
  const fields = MARGIN_FIELDS.map(f => {
    const i = inputs[f] = h('input', { type: 'number', step: 'any', style: 'width:8em' });
    i.addEventListener('input', () => {
      recent = recent.filter(x => x !== f);
      if (i.value !== '' && Number.isFinite(Number(i.value))) recent.push(f);
      run();
    });
    return field(labels[f], i);
  });
  el.append(panel(row(...fields), h('p', {}, h('small', {}, 'The two fields you edited last are the inputs; shaded fields are calculated.'))), err, out, formulas);
  run();
}

function drawBreakEven(c, fixed, price, variable, be) {
  const W = 640, H = 320, dpr = window.devicePixelRatio || 1;
  c.width = W * dpr; c.height = H * dpr;
  const g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  if (!be) return;
  const cs = getComputedStyle(document.documentElement);
  const text = cs.getPropertyValue('--text').trim() || '#222', accent = cs.getPropertyValue('--accent').trim() || '#0f766e', muted = cs.getPropertyValue('--muted').trim() || '#888';
  const L = 70, R = 16, T = 16, B = 44;
  const xMax = Math.max(10, Math.ceil(be.exact * 2)), yMax = Math.max(price * xMax, fixed + variable * xMax, 1) * 1.05;
  const X = u => L + u / xMax * (W - L - R), Y = v => H - B - v / yMax * (H - T - B);
  const short = n => n.toLocaleString(undefined, { notation: 'compact', maximumFractionDigits: 1 });
  g.font = '12px system-ui, sans-serif'; g.lineWidth = 1; g.strokeStyle = muted; g.fillStyle = muted;
  g.beginPath(); g.moveTo(L, T); g.lineTo(L, H - B); g.lineTo(W - R, H - B); g.stroke();
  g.textAlign = 'center'; g.textBaseline = 'top';
  for (let i = 0; i <= 5; i++) { const u = xMax * i / 5; g.fillText(short(u), X(u), H - B + 6); }
  g.textAlign = 'right'; g.textBaseline = 'middle';
  for (let i = 0; i <= 5; i++) { const v = yMax * i / 5; g.fillText(short(v), L - 6, Y(v)); }
  g.fillStyle = text; g.textAlign = 'center'; g.textBaseline = 'bottom';
  g.fillText('Units', L + (W - L - R) / 2, H - 2);
  g.save(); g.translate(14, T + (H - T - B) / 2); g.rotate(-Math.PI / 2); g.textBaseline = 'middle'; g.fillText('Amount', 0, 0); g.restore();
  const line = (color, y0, y1, dash) => { g.strokeStyle = color; g.lineWidth = 2; g.setLineDash(dash); g.beginPath(); g.moveTo(X(0), Y(y0)); g.lineTo(X(xMax), Y(y1)); g.stroke(); g.setLineDash([]); };
  line(muted, fixed, fixed, [2, 4]);
  line(text, fixed, fixed + variable * xMax, [6, 4]);
  line(accent, 0, price * xMax, []);
  const px = X(be.exact), py = Y(be.exactRevenue);
  g.fillStyle = accent; g.beginPath(); g.arc(px, py, 5, 0, Math.PI * 2); g.fill();
  g.fillStyle = text; g.textAlign = px > W / 2 ? 'right' : 'left'; g.textBaseline = 'bottom';
  g.fillText(`Break-even: ${be.units.toLocaleString()} units`, px + (px > W / 2 ? -8 : 8), py - 6);
  g.textAlign = 'left'; g.textBaseline = 'middle';
  [[accent, 'Revenue', []], [text, 'Total cost', [6, 4]], [muted, 'Fixed costs', [2, 4]]].forEach(([color, label, dash], i) => {
    const y = T + 8 + i * 16;
    g.strokeStyle = color; g.setLineDash(dash); g.beginPath(); g.moveTo(L + 12, y); g.lineTo(L + 36, y); g.stroke(); g.setLineDash([]);
    g.fillStyle = text; g.fillText(label, L + 42, y);
  });
}

export default [
  {
    id: 'invoice', name: 'Invoice Generator', desc: 'Fill in an invoice, preview it live and print or save it as a PDF. Drafts stay in this browser.',
    keywords: ['bill', 'billing', 'pdf', 'freelance', 'quote'],
    render: invoiceTool,
  },
  {
    id: 'receipt', name: 'Receipt Generator', desc: 'Make a simple sales receipt and print it.',
    keywords: ['sale', 'payment', 'till', 'pos'],
    render: receiptTool,
  },
  {
    id: 'profit-margin', name: 'Margin & Markup Calculator', desc: 'Enter any two of cost, price, profit, margin and markup to get the rest.',
    keywords: ['profit', 'gross margin', 'pricing', 'markup'],
    render: marginTool,
  },
  {
    id: 'break-even', name: 'Break-even Calculator', desc: 'How many units you need to sell to cover fixed and variable costs, with a chart.',
    keywords: ['cvp', 'fixed costs', 'contribution margin'],
    render(el) {
      const canvas = h('canvas', { 'aria-label': 'Break-even chart', role: 'img', style: 'width:100%;max-width:640px;display:block;margin-top:10px' });
      const out = h('div', { 'data-testid': 'be-result' });
      const err = h('div', { class: 'err' });
      const run = () => {
        const o = opts.values();
        try {
          const be = breakEven(o.fixed, o.price, o.variable);
          out.replaceChildren(kvTable([
            ['Contribution per unit', fmt(be.contribution)],
            ['Break-even units', `${be.units.toLocaleString()} units`],
            ['Break-even revenue', fmt(be.revenue)],
            ['Formula', `units = ⌈fixed ÷ (price − variable)⌉ = ⌈${fmt(o.fixed)} ÷ ${fmt(be.contribution)}⌉`],
          ]));
          err.textContent = '';
          drawBreakEven(canvas, o.fixed, o.price, o.variable, be);
        } catch (e) { out.replaceChildren(); err.textContent = e.message; drawBreakEven(canvas); }
      };
      const opts = optionControls([
        { id: 'fixed', label: 'Fixed costs', type: 'number', value: 5000, min: 0, step: 'any', width: '9em' },
        { id: 'price', label: 'Price per unit', type: 'number', value: 25, min: 0, step: 'any', width: '8em' },
        { id: 'variable', label: 'Variable cost per unit', type: 'number', value: 10, min: 0, step: 'any', width: '8em' },
      ], run);
      el.append(panel(opts.el), err, out, canvas);
      run();
    },
  },
  {
    id: 'vat', name: 'Sales Tax / VAT Calculator', desc: 'Add tax to a net amount or extract it from a gross amount.',
    keywords: ['gst', 'sales tax', 'net', 'gross', 'tax inclusive'],
    render(el) {
      const out = h('div', { 'data-testid': 'vat-result' });
      const err = h('div', { class: 'err' });
      const run = () => {
        const o = opts.values();
        try {
          const r = vat(o.amount, o.rate, o.mode);
          out.replaceChildren(kvTable([['Net', fmt(r.net)], [`Tax (${rateLabel(o.rate)})`, fmt(r.tax)], ['Gross', fmt(r.gross)]]));
          err.textContent = '';
        } catch (e) { out.replaceChildren(); err.textContent = e.message; }
      };
      const opts = optionControls([
        { id: 'mode', label: 'Mode', type: 'select', options: [['add', 'Add tax to a net amount'], ['extract', 'Extract tax from a gross amount']] },
        { id: 'amount', label: 'Amount', type: 'number', value: 100, step: 'any', width: '9em' },
        { id: 'rate', label: 'Rate %', type: 'number', value: 20, min: 0, step: 'any', width: '6em' },
      ], run);
      const presets = row(h('small', {}, 'Presets:'), [5, 7.5, 10, 20, 21, 25].map(p => btn(rateLabel(p), () => { opts.inputs.rate.value = p; run(); })));
      el.append(panel(opts.el, h('div', { style: 'margin-top:10px' }, presets)), err, out);
      run();
    },
  },
  {
    id: 'discount', name: 'Discount Calculator', desc: 'Final price after a percent or fixed discount, an optional extra stacked discount and tax.',
    keywords: ['sale', 'percent off', 'coupon', 'savings'],
    render(el) {
      const out = h('div', { 'data-testid': 'discount-result' });
      const err = h('div', { class: 'err' });
      const or0 = v => Number.isFinite(v) ? v : 0;
      const run = () => {
        const o = opts.values();
        try {
          const r = discount({ price: o.price, type: o.type, value: or0(o.value), extra: or0(o.extra), tax: or0(o.tax) });
          out.replaceChildren(kvTable([
            ['Original price', fmt(r.price)],
            ['Discount', '−' + fmt(r.first)],
            r.second ? ['Extra discount', '−' + fmt(r.second)] : null,
            ['Price after discount', fmt(r.after)],
            ['You save', `${fmt(r.savings)} (${pct(r.savingsPct)})`],
            r.tax ? ['Tax', fmt(r.tax)] : null,
            ['Final price', fmt(r.final)],
          ].filter(Boolean)));
          err.textContent = '';
        } catch (e) { out.replaceChildren(); err.textContent = e.message; }
      };
      const opts = optionControls([
        { id: 'price', label: 'Original price', type: 'number', value: 100, min: 0, step: 'any', width: '9em' },
        { id: 'type', label: 'Discount type', type: 'select', options: [['percent', 'Percent (%)'], ['amount', 'Fixed amount']] },
        { id: 'value', label: 'Discount', type: 'number', value: 20, min: 0, step: 'any', width: '7em' },
        { id: 'extra', label: 'Extra % off (stacked)', type: 'number', value: '', min: 0, max: 100, step: 'any', width: '7em' },
        { id: 'tax', label: 'Tax % after discount', type: 'number', value: '', min: 0, step: 'any', width: '7em' },
      ], run);
      el.append(panel(opts.el), err, out);
      run();
    },
  },
];

// Tools for the 'utilities' category.
import { h, panel, row, btn, field, download, canvasToBlob, optionControls, kvTable, table } from '../js/ui.js';
import { encodeQR, toSVG, wifiPayload, vcardPayload, emailPayload, phonePayload, smsPayload } from './lib/qr.js';
import { CATEGORIES, convert, convertAll, findUnit, fmt } from './lib/units.js';
import { evaluate, formatResult } from './lib/calc.js';
import { compound, amortize, yearly } from './lib/finance.js';
import { dateDiff, addToDate, weekday, wallInZone, wallToInstant, offsetAt, formatOffset, parseDateTime } from './lib/date-calc.js';

const PRESETS = {
  text: { label: 'Text / URL', fields: [['text', 'Text or URL', 'textarea', 'https://example.com']], build: v => v.text },
  wifi: {
    label: 'Wi-Fi', build: wifiPayload,
    fields: [['ssid', 'Network name (SSID)', 'text', ''], ['password', 'Password', 'text', ''], ['type', 'Security', ['WPA', 'WEP', 'nopass']], ['hidden', 'Hidden network', 'checkbox']],
  },
  contact: {
    label: 'Contact (vCard)', build: vcardPayload,
    fields: [['first', 'First name', 'text', ''], ['last', 'Last name', 'text', ''], ['org', 'Organization', 'text', ''], ['title', 'Job title', 'text', ''],
      ['phone', 'Phone', 'text', ''], ['email', 'Email', 'text', ''], ['url', 'Website', 'text', ''], ['address', 'Address', 'text', ''], ['note', 'Note', 'text', '']],
  },
  email: { label: 'Email', build: emailPayload, fields: [['to', 'To', 'text', ''], ['subject', 'Subject', 'text', ''], ['body', 'Message', 'textarea', '']] },
  phone: { label: 'Phone', build: phonePayload, fields: [['number', 'Phone number', 'text', '']] },
  sms: { label: 'SMS', build: smsPayload, fields: [['number', 'Phone number', 'text', ''], ['message', 'Message', 'textarea', '']] },
};

function qrTool(el, ctx) {
  const kind = h('select', { 'aria-label': 'Content type' }, Object.entries(PRESETS).map(([k, p]) => h('option', { value: k }, p.label)));
  const fieldsBox = h('div', { class: 'row' });
  let inputs = {};
  const opt = (label, input) => { input.addEventListener('input', draw); input.addEventListener('change', draw); return field(label, input); };
  const ec = h('select', {}, [['L', 'L (7%)'], ['M', 'M (15%)'], ['Q', 'Q (25%)'], ['H', 'H (30%)']].map(([v, l]) => h('option', { value: v }, l)));
  ec.value = 'M';
  const size = h('input', { type: 'number', value: '320', min: '64', max: '4096', step: '16' });
  const margin = h('input', { type: 'number', value: '4', min: '0', max: '20' });
  const fg = h('input', { type: 'color', value: '#000000' });
  const bg = h('input', { type: 'color', value: '#ffffff' });
  const canvas = h('canvas', { class: 'preview', 'data-testid': 'qr-canvas' });
  const info = h('div', { class: 'muted', 'data-testid': 'qr-info' });
  const err = h('div', { class: 'err' });
  let current = null;

  function buildFields() {
    const p = PRESETS[kind.value];
    inputs = {};
    fieldsBox.replaceChildren(...p.fields.map(([id, label, type, value]) => {
      let input;
      if (Array.isArray(type)) input = h('select', {}, type.map(o => h('option', { value: o }, o === 'nopass' ? 'None (open)' : o)));
      else if (type === 'textarea') input = h('textarea', { style: 'min-height:80px;min-width:320px' });
      else if (type === 'checkbox') input = h('input', { type: 'checkbox' });
      else input = h('input', { type: 'text' });
      if (value) input.value = id === 'text' && ctx?.text ? ctx.text : value;
      inputs[id] = input;
      input.addEventListener('input', draw); input.addEventListener('change', draw);
      return type === 'checkbox' ? h('label', { class: 'chk' }, input, label) : field(label, input);
    }));
  }
  function payload() {
    const v = Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.type === 'checkbox' ? i.checked : i.value]));
    return PRESETS[kind.value].build(v);
  }
  function draw() {
    try {
      const text = payload();
      if (!text) throw new Error('Enter some content to encode');
      current = encodeQR(text, { ec: ec.value });
      const m = Math.max(0, Math.min(20, Number(margin.value) || 0));
      const dim = current.size + m * 2;
      const px = Math.max(dim, Math.min(4096, Number(size.value) || 320));
      const scale = Math.floor(px / dim) || 1;
      canvas.width = canvas.height = dim * scale;
      const g = canvas.getContext('2d');
      g.fillStyle = bg.value; g.fillRect(0, 0, canvas.width, canvas.height);
      g.fillStyle = fg.value;
      current.modules.forEach((r, y) => r.forEach((c, x) => { if (c) g.fillRect((x + m) * scale, (y + m) * scale, scale, scale); }));
      info.textContent = `Version ${current.version} (${current.size}×${current.size} modules), ${current.mode} mode, mask ${current.mask}, ${canvas.width}px`;
      err.textContent = '';
    } catch (e) { current = null; err.textContent = e.message; info.textContent = ''; }
  }
  kind.addEventListener('change', () => { buildFields(); draw(); });
  buildFields();
  el.append(
    panel(row(field('Content type', kind)), fieldsBox),
    panel(row(opt('Error correction', ec), opt('Size (px)', size), opt('Margin (modules)', margin), opt('Foreground', fg), opt('Background', bg))),
    row(btn('Download PNG', async () => { if (current) download(await canvasToBlob(canvas), 'qr-code.png'); }, true),
      btn('Download SVG', () => { if (current) download(toSVG(current, { margin: Number(margin.value) || 0, fg: fg.value, bg: bg.value, size: canvas.width }), 'qr-code.svg', 'image/svg+xml'); })),
    err, info, h('div', { style: 'margin-top:10px' }, canvas));
  draw();
}

// ---- shared bits for the calculators ----
const pad = (n, w = 2) => String(n).padStart(w, '0');
const numIn = (label, value, attrs = {}) => h('input', { type: 'number', step: 'any', value: String(value), 'aria-label': label, style: 'width:120px', ...attrs });
const live = (run, ...inputs) => inputs.forEach(i => { i.addEventListener('input', run); i.addEventListener('change', run); });
const money = v => v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

const UNIT_DEFAULTS = { length: ['m', 'ft'], mass: ['kg', 'lb'], temperature: ['C', 'F'], volume: ['l', 'gal'], area: ['m2', 'ft2'], speed: ['kph', 'mph'],
  time: ['h', 'min'], digital: ['GB', 'GiB'], pressure: ['bar', 'psi'], energy: ['kcal', 'kJ'], angle: ['deg', 'rad'], fuel: ['l100km', 'mpg_us'] };

function unitTool(el) {
  const cat = h('select', { 'aria-label': 'Category' }, Object.entries(CATEGORIES).map(([k, c]) => h('option', { value: k }, c.name)));
  const value = h('input', { type: 'number', step: 'any', value: '1' });
  const from = h('select', { 'aria-label': 'From unit' }), to = h('select', { 'aria-label': 'To unit' });
  const result = h('div', { class: 'out', 'data-testid': 'uc-result', style: 'font-size:1.2rem' });
  const all = h('div'), err = h('div', { class: 'err' });
  const fill = () => {
    const opts = () => CATEGORIES[cat.value].units.map(u => h('option', { value: u.id }, u.label));
    from.replaceChildren(...opts()); to.replaceChildren(...opts());
    [from.value, to.value] = UNIT_DEFAULTS[cat.value];
  };
  const run = () => {
    const v = value.valueAsNumber;
    if (!Number.isFinite(v)) { err.textContent = 'Enter a number'; result.textContent = ''; all.replaceChildren(); return; }
    err.textContent = '';
    result.textContent = `${fmt(v)} ${findUnit(cat.value, from.value).label} = ${fmt(convert(cat.value, v, from.value, to.value))} ${findUnit(cat.value, to.value).label}`;
    all.replaceChildren(table([['Unit', 'Value'], ...convertAll(cat.value, v, from.value).map(r => [r.label, fmt(r.value)])]));
  };
  cat.addEventListener('change', () => { fill(); run(); });
  live(run, value, from, to);
  fill();
  el.append(panel(row(field('Category', cat), field('Value', value), field('From', from),
    btn('Swap', () => { [from.value, to.value] = [to.value, from.value]; run(); }), field('To', to))), result, err, h('div', { style: 'margin-top:10px' }, all));
  run();
}

const CALC_KEYS = [
  ['sin', 'sin('], ['cos', 'cos('], ['tan', 'tan('], ['asin', 'asin('], ['acos', 'acos('], ['atan', 'atan('],
  ['sinh', 'sinh('], ['cosh', 'cosh('], ['tanh', 'tanh('], ['ln', 'ln('], ['log', 'log('], ['log2', 'log2('],
  ['√', 'sqrt('], ['∛', 'cbrt('], ['x²', '^2'], ['xʸ', '^'], ['eˣ', 'exp('], ['n!', '!'],
  ['π', 'pi'], ['e', 'e'], ['(', '('], [')', ')'], ['%', '%'], ['mod', ' mod '],
  ['7', '7'], ['8', '8'], ['9', '9'], ['÷', '/'], ['abs', 'abs('], ['round', 'round('],
  ['4', '4'], ['5', '5'], ['6', '6'], ['×', '*'], ['floor', 'floor('], ['ceil', 'ceil('],
  ['1', '1'], ['2', '2'], ['3', '3'], ['−', '-'], ['Ans', 'ans'], ['C', null],
  ['0', '0'], ['.', '.'], ['⌫', null], ['+', '+'], ['=', null],
];

function calcTool(el) {
  const expr = h('input', { type: 'text', 'aria-label': 'Expression', spellcheck: false, autocomplete: 'off', style: 'width:100%;font-family:var(--mono);font-size:1.3rem' });
  const result = h('div', { class: 'out', 'data-testid': 'calc-result', style: 'font-size:1.4rem;text-align:right' });
  const err = h('div', { class: 'err' });
  const angle = h('select', { 'aria-label': 'Angle mode' }, h('option', { value: 'deg' }, 'Degrees'), h('option', { value: 'rad' }, 'Radians'));
  const hist = h('ol', { 'data-testid': 'calc-history', style: 'padding-left:20px' });
  let ans = 0, done = false;
  const opts = () => ({ deg: angle.value === 'deg', ans });
  const preview = () => { done = false; err.textContent = ''; try { result.textContent = expr.value.trim() ? '= ' + formatResult(evaluate(expr.value, opts())) : ''; } catch { result.textContent = ''; } };
  function equals() {
    const src = expr.value;
    try {
      const v = evaluate(src, opts()), s = formatResult(v);
      ans = v; result.textContent = s; err.textContent = '';
      hist.prepend(h('li', {}, h('button', { class: 'btn', type: 'button', title: 'Use this expression again', onclick: () => { expr.value = src; preview(); expr.focus(); } }, `${src} = ${s}`)));
      expr.value = s; done = true;
    } catch (e) { err.textContent = e.message; }
  }
  // After "=", an operator continues from the result; anything else starts a new expression.
  const startsNew = s => done && !/^[-+*/^!%]|^ mod /.test(s);
  function insert(s) {
    if (startsNew(s)) expr.value = '';
    const a = expr.selectionStart ?? expr.value.length, b = expr.selectionEnd ?? a;
    expr.setRangeText(s, a, b, 'end'); expr.focus(); preview();
  }
  const keys = CALC_KEYS.map(([label, ins]) => btn(label, () => {
    if (ins != null) return insert(ins);
    if (label === 'C') { expr.value = ''; preview(); }
    else if (label === '⌫') { expr.value = expr.value.slice(0, -1); preview(); }
    else equals();
    expr.focus();
  }, label === '='));
  keys.at(-1).style.gridColumn = 'span 2';
  expr.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); equals(); }
    else if (e.key === 'Escape') { expr.value = ''; preview(); }
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && startsNew(e.key)) expr.value = '';
  });
  expr.addEventListener('input', preview);
  angle.addEventListener('change', preview);
  el.append(h('div', { class: 'cols' },
    panel(expr, result, err, row(field('Angle', angle)),
      h('div', { style: 'display:grid;grid-template-columns:repeat(6,1fr);gap:6px;margin-top:10px' }, keys)),
    panel(h('b', {}, 'History'), h('p', { class: 'muted' }, 'Click an entry to reuse it. "ans" is the last result.'), hist)));
  expr.focus();
}

function percentTool(el) {
  const f = v => Number.isFinite(v) ? String(Number(v.toPrecision(10))) : '—';
  const line = (id, parts, calc) => {
    const out = h('b', { 'data-testid': id });
    const inputs = parts.filter(p => p instanceof Node);
    const run = () => { out.textContent = calc(...inputs.map(i => i.type === 'number' ? i.valueAsNumber : i.value)); };
    live(run, ...inputs); run();
    return panel(row(...parts.map(p => p instanceof Node ? p : h('span', {}, p)), '=', out));
  };
  const dir = h('select', { 'aria-label': 'Direction' }, h('option', { value: '1' }, 'increased by'), h('option', { value: '-1' }, 'decreased by'));
  el.append(
    line('pct-of', ['What is', numIn('Percent', 15), '% of', numIn('Of value', 200), '?'], (x, y) => f(x / 100 * y)),
    line('pct-is', [numIn('Part', 30), 'is what % of', numIn('Whole', 120), '?'], (x, y) => f(x / y * 100) + '%'),
    line('pct-change', ['Change from', numIn('From value', 80), 'to', numIn('To value', 100)], (x, y) => { const c = (y - x) / Math.abs(x) * 100; return (c > 0 ? '+' : '') + f(c) + '%'; }),
    line('pct-adjust', [numIn('Base value', 50), dir, numIn('Change percent', 20), '%'], (y, d, x) => f(y * (1 + Number(d) * x / 100))));
}

function dateTool(el) {
  const today = localToday();
  const dateIn = (label, v) => h('input', { type: 'date', value: v, 'aria-label': label });
  const a = dateIn('Start date', today), b = dateIn('End date', addToDate(today, 30, 'days'));
  const incl = h('input', { type: 'checkbox' });
  const diffOut = h('div', { 'data-testid': 'dd-diff' }), err1 = h('div', { class: 'err' });
  const base = dateIn('Date', today), op = h('select', { 'aria-label': 'Operation' }, h('option', { value: '1' }, 'Add'), h('option', { value: '-1' }, 'Subtract'));
  const amount = numIn('Amount', 1, { step: '1' }), unit = h('select', { 'aria-label': 'Unit' }, ['days', 'weeks', 'months', 'years'].map(u => h('option', { value: u }, u)));
  const addOut = h('div', { class: 'out', 'data-testid': 'dd-add' }), err2 = h('div', { class: 'err' });
  const runDiff = () => {
    try {
      const d = dateDiff(a.value, b.value, { inclusive: incl.checked });
      const cal = [[d.years, 'year'], [d.months, 'month'], [d.days, 'day']].filter(([n]) => n).map(([n, w]) => plural(n, w)).join(', ') || '0 days';
      diffOut.replaceChildren(kvTable([
        ['Difference', (d.sign < 0 ? 'minus ' : '') + cal], ['Total days', String(d.sign * d.totalDays)],
        ['Weeks', `${plural(d.weeks, 'week')}, ${plural(d.weekDays, 'day')}`],
        [`Business days (Mon–Fri, ${incl.checked ? 'end included' : 'end excluded'})`, String(d.businessDays)],
        ['Start / end', `${weekday(a.value)} / ${weekday(b.value)}`]]));
      err1.textContent = '';
    } catch (e) { diffOut.replaceChildren(); err1.textContent = e.message; }
  };
  const runAdd = () => {
    try {
      const r = addToDate(base.value, Number(op.value) * amount.valueAsNumber, unit.value);
      addOut.textContent = `${r} (${weekday(r)})`; err2.textContent = '';
    } catch (e) { addOut.textContent = ''; err2.textContent = e.message; }
  };
  live(runDiff, a, b, incl); live(runAdd, base, op, amount, unit);
  el.append(
    panel(h('b', {}, 'Difference between two dates'), row(field('Start date', a), field('End date', b), h('label', { class: 'chk' }, incl, 'Include end date')), err1, diffOut),
    panel(h('b', {}, 'Add or subtract'), row(field('Date', base), field('Operation', op), field('Amount', amount), field('Unit', unit)), err2, addOut));
  runDiff(); runAdd();
}

function compoundTool(el) {
  const sum = h('div', { 'data-testid': 'ci-summary' }), tbl = h('div'), err = h('div', { class: 'err' });
  const o = optionControls([
    { id: 'principal', label: 'Principal', type: 'number', value: 10000, min: 0, step: 'any' },
    { id: 'rate', label: 'Annual rate (%)', type: 'number', value: 5, step: 'any' },
    { id: 'years', label: 'Years', type: 'number', value: 10, min: 0, max: 200, step: 'any' },
    { id: 'perYear', label: 'Compounding', type: 'select', value: 12, options: [[1, 'Yearly'], [4, 'Quarterly'], [12, 'Monthly'], [365, 'Daily']] },
    { id: 'monthly', label: 'Monthly contribution', type: 'number', value: 0, step: 'any' },
  ], run);
  function run() {
    const v = o.values();
    if (![v.principal, v.rate, v.years, v.monthly].every(Number.isFinite) || v.years <= 0 || v.years > 200) {
      err.textContent = 'Enter a principal, rate, contribution and between 0 and 200 years'; sum.replaceChildren(); tbl.replaceChildren(); return;
    }
    err.textContent = '';
    const r = compound({ ...v, perYear: Number(v.perYear) });
    sum.replaceChildren(kvTable([['Final balance', money(r.balance)], ['Total contributions', money(r.contributions)], ['Interest earned', money(r.interest)]]));
    tbl.replaceChildren(table([['Year', 'Contributions', 'Interest', 'Balance'], ...r.rows.map(y => [y.year, money(y.contributions), money(y.interest), money(y.balance)])]));
  }
  el.append(panel(o.el), err, sum, h('div', { style: 'margin-top:10px' }, tbl));
  run();
}

function loanTool(el) {
  const sum = h('div', { 'data-testid': 'loan-summary' }), tbl = h('div', { 'data-testid': 'loan-table' }), err = h('div', { class: 'err' });
  const view = h('select', { 'aria-label': 'Schedule' }, h('option', { value: 'm' }, 'Monthly'), h('option', { value: 'y' }, 'Yearly'));
  const o = optionControls([
    { id: 'amount', label: 'Loan amount', type: 'number', value: 300000, min: 0, step: 'any' },
    { id: 'rate', label: 'Annual rate (%)', type: 'number', value: 6.5, min: 0, step: 'any' },
    { id: 'years', label: 'Term (years)', type: 'number', value: 30, min: 1, max: 100, step: 'any' },
    { id: 'extra', label: 'Extra monthly payment', type: 'number', value: 0, min: 0, step: 'any' },
  ], run);
  function run() {
    const v = o.values();
    if (!(v.amount > 0 && v.rate >= 0 && v.years > 0 && v.years <= 100 && v.extra >= 0)) {
      err.textContent = 'Enter a positive amount, a rate of 0 or more, a term up to 100 years and a non-negative extra payment';
      sum.replaceChildren(); tbl.replaceChildren(); return;
    }
    err.textContent = '';
    const s = amortize(v);
    const months = s.months, base = v.extra ? amortize({ ...v, extra: 0 }) : s;
    sum.replaceChildren(kvTable([
      ['Monthly payment', money(s.payment)], ...(v.extra ? [['With extra payment', money(s.payment + v.extra)]] : []),
      ['Total interest', money(s.totalInterest)], ['Total paid', money(s.totalPaid)],
      ['Payoff', `${plural(months, 'month')} (${plural(Math.floor(months / 12), 'year')}, ${plural(months % 12, 'month')})`],
      ...(v.extra ? [['Interest saved', money(base.totalInterest - s.totalInterest)]] : [])]));
    const rows = view.value === 'y'
      ? [['Year', 'Paid', 'Principal', 'Interest', 'Balance'], ...yearly(s.rows).map(r => [r.year, money(r.payment), money(r.principal), money(r.interest), money(r.balance)])]
      : [['Month', 'Payment', 'Principal', 'Interest', 'Balance'], ...s.rows.map(r => [r.month, money(r.payment), money(r.principal), money(r.interest), money(r.balance)])];
    tbl.replaceChildren(table(rows, { max: 1200 }));
  }
  view.addEventListener('change', run);
  el.append(panel(o.el), err, sum, panel(row(h('b', {}, 'Amortization'), field('Schedule', view)), tbl));
  run();
}

const gcd = (a, b) => b ? gcd(b, a % b) : a;
const decimals = x => Math.min(6, (String(x).split('.')[1] || '').length);

function aspectTool(el) {
  const w = numIn('Width', 1920, { min: '0' }), hgt = numIn('Height', 1080, { min: '0' });
  const nw = numIn('New width', 1280, { min: '0' }), nh = numIn('New height', '', { min: '0' });
  const out = h('div', { class: 'out', 'data-testid': 'ar-result', style: 'font-size:1.2rem' }), err = h('div', { class: 'err' });
  const ok = () => w.valueAsNumber > 0 && hgt.valueAsNumber > 0;
  const r2 = x => String(Math.round(x * 100) / 100);
  const run = () => {
    if (!ok()) { err.textContent = 'Width and height must be positive numbers'; out.textContent = ''; return; }
    const k = 10 ** Math.max(decimals(w.valueAsNumber), decimals(hgt.valueAsNumber));
    const a = Math.round(w.valueAsNumber * k), b = Math.round(hgt.valueAsNumber * k), g = gcd(a, b);
    out.textContent = `${a / g}:${b / g}  ·  ${(a / b).toFixed(4)}:1`; err.textContent = '';
  };
  const fromW = () => { if (ok() && nw.value !== '') nh.value = r2(nw.valueAsNumber * hgt.valueAsNumber / w.valueAsNumber); };
  const fromH = () => { if (ok() && nh.value !== '') nw.value = r2(nh.valueAsNumber * w.valueAsNumber / hgt.valueAsNumber); };
  live(() => { run(); fromW(); }, w, hgt);
  nw.addEventListener('input', fromW); nh.addEventListener('input', fromH);
  const presets = ['16:9', '4:3', '1:1', '21:9', '3:2', '9:16'].map(p => btn(p, () => { [w.value, hgt.value] = p.split(':'); run(); fromW(); }));
  el.append(
    panel(row(field('Width', w), field('Height', hgt)), row(h('span', { class: 'muted' }, 'Common ratios:'), ...presets)),
    out, err,
    panel(h('b', {}, 'Resize keeping the ratio'), h('p', { class: 'muted' }, 'Type a new width or a new height; the other is computed.'), row(field('New width', nw), field('New height', nh))));
  run(); fromW();
}

const TZ_FALLBACK = ['UTC', 'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'Europe/Moscow', 'Asia/Dubai', 'Asia/Kolkata', 'Asia/Shanghai', 'Asia/Tokyo',
  'Australia/Sydney', 'Pacific/Auckland', 'America/Sao_Paulo', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu'];

function tzTool(el) {
  let zones;
  try { zones = Intl.supportedValuesOf('timeZone'); } catch { zones = TZ_FALLBACK; }
  if (!zones.includes('UTC')) zones = ['UTC', ...zones];
  const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const zoneSel = (label, v) => { const s = h('select', { 'aria-label': label }, zones.map(z => h('option', { value: z }, z))); s.value = zones.includes(v) ? v : 'UTC'; return s; };
  const when = h('input', { type: 'datetime-local', 'aria-label': 'Date and time' });
  const from = zoneSel('From zone', local), add = zoneSel('Zone to add', 'Australia/Sydney');
  const targets = ['UTC', 'America/New_York', 'Europe/London', 'Asia/Tokyo'].filter(z => zones.includes(z));
  const out = h('div', { 'data-testid': 'tz-table' }), info = h('div', { class: 'muted' }), err = h('div', { class: 'err' });
  const wallStr = w => `${w.wd} ${pad(w.y, 4)}-${pad(w.m)}-${pad(w.d)} ${pad(w.h)}:${pad(w.mi)}`;
  function run() {
    try {
      const t = wallToInstant(parseDateTime(when.value), from.value);
      info.textContent = `${wallStr(wallInZone(t, from.value))} in ${from.value} (${formatOffset(offsetAt(t, from.value))}) is ${new Date(t).toISOString().slice(0, 16)}Z`;
      out.replaceChildren(table([['Zone', 'Local time', 'Offset', ''], ...targets.map((z, i) =>
        [z, wallStr(wallInZone(t, z)), formatOffset(offsetAt(t, z)), btn('Remove', () => { targets.splice(i, 1); run(); })])]));
      err.textContent = '';
    } catch (e) { err.textContent = e.message; out.replaceChildren(); info.textContent = ''; }
  }
  const now = () => { const w = wallInZone(Date.now(), from.value); when.value = `${pad(w.y, 4)}-${pad(w.m)}-${pad(w.d)}T${pad(w.h)}:${pad(w.mi)}`; run(); };
  live(run, when, from);
  el.append(
    panel(row(field('Date and time', when), field('From zone', from), btn('Now', now))),
    panel(row(field('Zone to add', add), btn('Add zone', () => { if (!targets.includes(add.value)) targets.push(add.value); run(); }, true))),
    err, info, out);
  now();
}

function fmtClock(ms, cs = true) {
  const t = cs ? Math.floor(ms / 10) : Math.ceil(ms / 1000) * 100, c = t % 100, s = Math.floor(t / 100) % 60, m = Math.floor(t / 6000) % 60, hr = Math.floor(t / 360000);
  return (hr ? `${hr}:${pad(m)}` : pad(m)) + `:${pad(s)}` + (cs ? `.${pad(c)}` : '');
}

function stopwatchTool(el) {
  // Stopwatch
  const disp = h('div', { class: 'out', 'data-testid': 'sw-display', style: 'font-size:2.4rem;text-align:center' }, fmtClock(0));
  const lapBox = h('div', { 'data-testid': 'sw-laps' });
  let swStart = 0, swAcc = 0, swRunning = false, laps = [];
  const swElapsed = () => swAcc + (swRunning ? performance.now() - swStart : 0);
  const drawLaps = () => lapBox.replaceChildren(laps.length ? table([['Lap', 'Lap time', 'Total'], ...laps.map((t, i) => [i + 1, fmtClock(t - (laps[i - 1] || 0)), fmtClock(t)]).reverse()]) : '');
  const startBtn = btn('Start', () => {
    if (swRunning) { swAcc = swElapsed(); swRunning = false; } else { swStart = performance.now(); swRunning = true; }
    startBtn.textContent = swRunning ? 'Stop' : 'Start';
  }, true);
  // Countdown timer
  const hrs = numIn('Hours', 0, { min: '0', step: '1' }), mins = numIn('Minutes', 5, { min: '0', step: '1' }), secs = numIn('Seconds', 0, { min: '0', step: '1' });
  const tDisp = h('div', { class: 'out', 'data-testid': 'timer-display', style: 'font-size:2.4rem;text-align:center' }, '05:00');
  const prog = h('progress', { max: 1, value: 0, style: 'width:100%' }), tErr = h('div', { class: 'err' });
  let total = 0, remaining = 0, endAt = 0, tRunning = false, audio = null;
  const readTotal = () => ((hrs.valueAsNumber || 0) * 3600 + (mins.valueAsNumber || 0) * 60 + (secs.valueAsNumber || 0)) * 1000;
  const tBtn = btn('Start timer', () => {
    if (tRunning) { remaining = endAt - performance.now(); tRunning = false; }
    else {
      if (remaining <= 0) { total = remaining = readTotal(); }
      if (!(total > 0)) { tErr.textContent = 'Set a duration greater than zero'; return; }
      tErr.textContent = '';
      try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); } catch { audio = null; }
      endAt = performance.now() + remaining; tRunning = true;
    }
    tBtn.textContent = tRunning ? 'Pause timer' : 'Start timer';
  }, true);
  function beep() {
    try {
      audio.resume?.();
      for (let i = 0; i < 3; i++) {
        const o = audio.createOscillator(), g = audio.createGain(), t0 = audio.currentTime + i * 0.3;
        o.frequency.value = 880; g.gain.setValueAtTime(0.2, t0); g.gain.setValueAtTime(0, t0 + 0.18);
        o.connect(g).connect(audio.destination); o.start(t0); o.stop(t0 + 0.2);
      }
    } catch { /* no audio available: the display still says the time is up */ }
  }
  const tick = () => {
    disp.textContent = fmtClock(swElapsed());
    if (!tRunning) return;
    remaining = endAt - performance.now();
    if (remaining <= 0) {
      remaining = 0; tRunning = false; tBtn.textContent = 'Start timer'; tDisp.textContent = "Time's up"; prog.value = 1; beep();
    } else { tDisp.textContent = fmtClock(remaining, false); prog.value = 1 - remaining / total; }
  };
  const iv = setInterval(() => { if (!el.isConnected) clearInterval(iv); else tick(); }, 31);
  el.append(
    panel(h('b', {}, 'Stopwatch'), disp, row(startBtn,
      btn('Lap', () => { if (swRunning) { laps.push(swElapsed()); drawLaps(); } }),
      btn('Reset', () => { swRunning = false; swAcc = 0; laps = []; startBtn.textContent = 'Start'; drawLaps(); tick(); })), lapBox),
    panel(h('b', {}, 'Timer'), row(field('Hours', hrs), field('Minutes', mins), field('Seconds', secs)), tDisp, prog, tErr,
      row(tBtn, btn('Reset timer', () => { tRunning = false; remaining = 0; prog.value = 0; tBtn.textContent = 'Start timer'; tDisp.textContent = fmtClock(readTotal(), false); }))));
  live(() => { if (!tRunning && remaining <= 0) tDisp.textContent = fmtClock(readTotal(), false); }, hrs, mins, secs);
}

export default [
  {
    id: 'qr-code', name: 'QR Code Generator', desc: 'Make QR codes for links, text, Wi-Fi, contacts, email, phone and SMS. Export PNG or SVG.',
    keywords: ['qr', 'barcode', 'wifi', 'vcard', 'link'], accepts: ['text/url', 'text/*'],
    render: qrTool,
  },
  {
    id: 'unit-convert', name: 'Unit Converter', desc: 'Convert length, mass, temperature, volume, area, speed, time, data size, pressure, energy, angle and fuel economy.',
    keywords: ['units', 'metric', 'imperial', 'celsius', 'fahrenheit', 'miles', 'km', 'pounds', 'kg', 'mpg', 'gallons', 'bytes', 'mib'], render: unitTool,
  },
  {
    id: 'calculator', name: 'Scientific Calculator', desc: 'Calculator with functions, powers, factorials, degrees or radians and a reusable history.',
    keywords: ['math', 'calc', 'trigonometry', 'sin', 'cos', 'log', 'sqrt', 'expression'], render: calcTool,
  },
  {
    id: 'percentage', name: 'Percentage Calculator', desc: 'Percent of a number, what percent one number is of another, percent change, and increase or decrease by a percent.',
    keywords: ['percent', '%', 'change', 'increase', 'decrease', 'discount'], render: percentTool,
  },
  {
    id: 'date-diff', name: 'Date Calculator', desc: 'Days, weeks, months and business days between two dates, or add and subtract days, months or years.',
    keywords: ['days between', 'date difference', 'business days', 'add days', 'age', 'calendar'], render: dateTool,
  },
  {
    id: 'compound-interest', name: 'Compound Interest Calculator', desc: 'Grow savings with compounding and monthly contributions, with a year-by-year table.',
    keywords: ['savings', 'investment', 'interest', 'finance', 'growth'], render: compoundTool,
  },
  {
    id: 'loan', name: 'Loan / Mortgage Calculator', desc: 'Monthly payment, total interest and amortization schedule, with optional extra payments.',
    keywords: ['mortgage', 'amortization', 'payment', 'interest', 'finance', 'emi'], render: loanTool,
  },
  {
    id: 'aspect-ratio', name: 'Aspect Ratio Calculator', desc: 'Simplify a width:height ratio and compute the missing dimension when resizing.',
    keywords: ['ratio', '16:9', 'resolution', 'resize', 'dimensions'], render: aspectTool,
  },
  {
    id: 'timezone', name: 'Time Zone Converter', desc: 'Convert a date and time from one time zone to many others, with UTC offsets and daylight saving.',
    keywords: ['time zone', 'tz', 'utc', 'gmt', 'dst', 'world clock'], render: tzTool,
  },
  {
    id: 'stopwatch', name: 'Stopwatch & Timer', desc: 'Stopwatch with laps and a countdown timer that beeps when done.',
    keywords: ['timer', 'countdown', 'lap', 'clock', 'stopwatch'], render: stopwatchTool,
  },
];

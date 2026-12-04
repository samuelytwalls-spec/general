// Standard 5-field cron: parse, explain in English, and compute next run times.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const FIELDS = [
  { name: 'minute', min: 0, max: 59 },
  { name: 'hour', min: 0, max: 23 },
  { name: 'day of month', min: 1, max: 31 },
  { name: 'month', min: 1, max: 12, names: MONTHS.map(m => m.slice(0, 3).toUpperCase()) },
  { name: 'day of week', min: 0, max: 7, names: DAYS.map(d => d.slice(0, 3).toUpperCase()) },
];
const MACROS = { '@yearly': '0 0 1 1 *', '@annually': '0 0 1 1 *', '@monthly': '0 0 1 * *', '@weekly': '0 0 * * 0', '@daily': '0 0 * * *', '@midnight': '0 0 * * *', '@hourly': '0 * * * *' };

function value(text, f) {
  const up = text.toUpperCase();
  if (f.names) { const i = f.names.indexOf(up); if (i >= 0) return i + (f.name === 'month' ? 1 : 0); }
  if (!/^\d+$/.test(text)) throw new Error(`"${text}" is not a valid ${f.name}`);
  const n = Number(text);
  if (n < f.min || n > f.max) throw new Error(`${f.name} ${n} is out of range (${f.min}–${f.max})`);
  return n;
}

// Each field becomes { set: sorted values, star: bool, parts: [{ from, to, step, kind }] } for explanation.
function parseField(text, f) {
  const parts = text.split(',').map(p => {
    const m = /^([^/]+)(?:\/(\d+))?$/.exec(p);
    if (!m) throw new Error(`"${p}" is not a valid ${f.name}`);
    const step = m[2] !== undefined ? Number(m[2]) : 1;
    if (step < 1) throw new Error(`Step in "${p}" must be at least 1`);
    let from, to, kind;
    if (m[1] === '*') { from = f.min; to = f.name === 'day of week' ? 6 : f.max; kind = 'star'; }
    else if (m[1].includes('-')) {
      const [a, b] = m[1].split('-');
      from = value(a, f); to = value(b, f); kind = 'range';
      if (from > to) throw new Error(`Range "${m[1]}" goes backwards`);
    } else { from = value(m[1], f); to = m[2] !== undefined ? (f.name === 'day of week' ? 6 : f.max) : from; kind = m[2] !== undefined ? 'from' : 'value'; }
    return { from, to, step, kind };
  });
  const set = new Set();
  for (const p of parts) for (let v = p.from; v <= p.to; v += p.step) set.add(f.name === 'day of week' && v === 7 ? 0 : v);
  return { set: [...set].sort((a, b) => a - b), star: parts.length === 1 && parts[0].kind === 'star' && parts[0].step === 1, parts };
}

export function parseCron(expr) {
  let e = expr.trim().replace(/\s+/g, ' ');
  if (e.startsWith('@')) {
    if (e === '@reboot') throw new Error('@reboot runs at startup, not on a schedule');
    if (!MACROS[e]) throw new Error(`Unknown macro ${e}`);
    e = MACROS[e];
  }
  const f = e.split(' ');
  if (f.length !== 5) throw new Error(`Expected 5 fields (minute hour day-of-month month day-of-week), got ${f.length}`);
  const [minute, hour, dom, month, dow] = f.map((t, i) => parseField(t, FIELDS[i]));
  return { minute, hour, dom, month, dow };
}

const pad = n => String(n).padStart(2, '0');
const list = items => items.length <= 1 ? items.join('') : items.slice(0, -1).join(', ') + ' and ' + items.at(-1);

function describe(field, unit, fmt = String) {
  const p = field.parts;
  if (p.length === 1) {
    const { from, to, step, kind } = p[0];
    if (kind === 'value') return { single: true, text: `${unit} ${fmt(from)}` };
    if (kind === 'star') return { text: step === 1 ? `every ${unit}` : `every ${step} ${unit}s` };
    if (kind === 'from') return { text: `every ${step} ${unit}s starting at ${unit} ${fmt(from)}` };
    if (kind === 'range') return { text: step === 1 ? `every ${unit} from ${fmt(from)} through ${fmt(to)}` : `every ${step} ${unit}s from ${fmt(from)} through ${fmt(to)}` };
  }
  return { text: `${unit}s ${list(field.set.map(fmt))}` };
}

/** Plain-English description of a cron expression. */
export function explainCron(expr) {
  const c = parseCron(expr);
  let s;
  const m = c.minute, h = c.hour;
  const singleMin = m.parts.length === 1 && m.parts[0].kind === 'value';
  const hourValues = h.parts.every(p => p.kind === 'value');
  if (singleMin && hourValues && h.set.length <= 6) s = 'At ' + list(h.set.map(x => `${pad(x)}:${pad(m.set[0])}`));
  else {
    if (m.star) s = 'Every minute';
    else if (singleMin) s = `At minute ${m.set[0]}`;
    else { const d = describe(m, 'minute'); s = d.text[0].toUpperCase() + d.text.slice(1); }
    if (!h.star) {
      const hp = h.parts;
      if (hp.length === 1 && hp[0].kind === 'value') s += ` past hour ${h.set[0]} (${pad(h.set[0])}:00–${pad(h.set[0])}:59)`;
      else if (hp.length === 1 && hp[0].kind === 'range' && hp[0].step === 1) s += `, between ${pad(hp[0].from)}:00 and ${pad(hp[0].to)}:59`;
      else s += ', ' + describe(h, 'hour').text.replace(/^hours /, 'during hours ');
    } else if (singleMin) s += ' past every hour';
  }
  const domR = !c.dom.star, dowR = !c.dow.star;
  const domText = () => { const d = describe(c.dom, 'day'); return d.single ? `on day ${c.dom.set[0]} of the month` : d.text.startsWith('days ') ? `on ${d.text} of the month` : d.text + ' of the month'; };
  const dowText = () => {
    const p = c.dow.parts;
    if (p.length === 1 && p[0].kind === 'range' && p[0].step === 1) return `${DAYS[p[0].from]} through ${DAYS[p[0].to % 7]}`;
    return 'on ' + list(c.dow.set.map(d => DAYS[d]));
  };
  if (domR && dowR) s += `, ${domText()} or ${dowText()}`; // standard cron ORs the two day fields
  else if (domR) s += ', ' + domText();
  else if (dowR) s += ', ' + (c.dow.parts.length === 1 && c.dow.parts[0].kind === 'value' ? 'only on ' + DAYS[c.dow.set[0]] : dowText());
  if (!c.month.star) {
    const p = c.month.parts;
    if (p.length === 1 && p[0].kind === 'value') s += ', only in ' + MONTHS[p[0].from - 1];
    else if (p.length === 1 && p[0].kind === 'range' && p[0].step === 1) s += `, ${MONTHS[p[0].from - 1]} through ${MONTHS[p[0].to - 1]}`;
    else s += ', in ' + list(c.month.set.map(x => MONTHS[x - 1]));
  }
  return s;
}

/** Next `count` run times strictly after `from`, in local time (or UTC). Stops searching after ~5 years. */
export function nextRuns(expr, from = new Date(), count = 5, { utc = false } = {}) {
  const c = parseCron(expr);
  const has = (f, v) => f.set.includes(v);
  const G = utc ? { Y: 'getUTCFullYear', M: 'getUTCMonth', D: 'getUTCDate', W: 'getUTCDay', h: 'getUTCHours', m: 'getUTCMinutes' }
    : { Y: 'getFullYear', M: 'getMonth', D: 'getDate', W: 'getDay', h: 'getHours', m: 'getMinutes' };
  const mk = (y, mo, d, h = 0, mi = 0) => utc ? new Date(Date.UTC(y, mo, d, h, mi)) : new Date(y, mo, d, h, mi);
  const dayOk = t => {
    const domOk = has(c.dom, t[G.D]()), dowOk = has(c.dow, t[G.W]());
    if (!c.dom.star && !c.dow.star) return domOk || dowOk;
    return domOk && dowOk;
  };
  const out = [];
  let t = new Date(Math.floor(from.getTime() / 60000) * 60000 + 60000);
  const limit = from.getTime() + 5 * 366 * 864e5;
  while (out.length < count && t.getTime() < limit) {
    const y = t[G.Y](), mo = t[G.M](), d = t[G.D](), h = t[G.h]();
    if (!has(c.month, mo + 1)) { t = mk(y, mo + 1, 1); continue; }
    if (!dayOk(t)) { t = mk(y, mo, d + 1); continue; }
    if (!has(c.hour, h)) { t = mk(y, mo, d, h + 1); continue; }
    if (!has(c.minute, t[G.m]())) { t = new Date(t.getTime() + 60000); continue; }
    out.push(t);
    t = new Date(t.getTime() + 60000);
  }
  return out;
}

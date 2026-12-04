// Calendar arithmetic on plain dates ("YYYY-MM-DD"), done in UTC so DST never shifts a day,
// plus time-zone helpers built on Intl.DateTimeFormat.

const DAY = 864e5;
const pad = (n, w = 2) => String(n).padStart(w, '0');

export function parseDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s).trim());
  if (!m) throw new Error('Enter a date as YYYY-MM-DD');
  const [y, mo, d] = m.slice(1).map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) throw new Error(`${s} is not a valid date`);
  return { y, m: mo, d };
}
export const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const toDays = ({ y, m, d }) => Date.UTC(y, m - 1, d) / DAY;
const fromDays = n => { const t = new Date(n * DAY); return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() }; };
export const formatDate = ({ y, m, d }) => `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
export const weekday = s => new Date(toDays(parseDate(s)) * DAY).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });

/** Add months, clamping the day to the target month's length (Jan 31 + 1 month = Feb 28/29). */
function addMonths({ y, m, d }, n) {
  const t = y * 12 + (m - 1) + n, ty = Math.floor(t / 12), tm = t - ty * 12 + 1;
  return { y: ty, m: tm, d: Math.min(d, daysInMonth(ty, tm)) };
}

/** Add n days, weeks, months or years to a date string; n may be negative. */
export function addToDate(s, n, unit) {
  const dt = parseDate(s);
  if (!Number.isInteger(n)) throw new Error('Amount must be a whole number');
  if (unit === 'days' || unit === 'weeks') return formatDate(fromDays(toDays(dt) + n * (unit === 'weeks' ? 7 : 1)));
  if (unit === 'months' || unit === 'years') return formatDate(addMonths(dt, unit === 'years' ? n * 12 : n));
  throw new Error('Unknown unit ' + unit);
}

/** Mon–Fri days from a up to b (b excluded unless inclusive); a <= b as day numbers. */
function businessDays(a, b, inclusive) {
  const n = b - a + (inclusive ? 1 : 0);
  let count = Math.floor(n / 7) * 5;
  for (let k = a + Math.floor(n / 7) * 7; k < a + n; k++) { const wd = ((k + 4) % 7 + 7) % 7; if (wd !== 0 && wd !== 6) count++; } // day 0 was a Thursday
  return count;
}

/**
 * Difference from date a to date b. If b is before a the parts are for the reversed span and sign is -1.
 * Returns { sign, years, months, days, totalDays, weeks, weekDays, businessDays }.
 */
export function dateDiff(aStr, bStr, { inclusive = false } = {}) {
  let a = parseDate(aStr), b = parseDate(bStr), sign = 1;
  if (toDays(b) < toDays(a)) { [a, b] = [b, a]; sign = -1; }
  let months = (b.y - a.y) * 12 + (b.m - a.m);
  if (toDays(addMonths(a, months)) > toDays(b)) months--;
  const days = toDays(b) - toDays(addMonths(a, months));
  const totalDays = toDays(b) - toDays(a);
  return {
    sign, years: Math.floor(months / 12), months: months % 12, days, totalDays,
    weeks: Math.floor(totalDays / 7), weekDays: totalDays % 7, businessDays: businessDays(toDays(a), toDays(b), inclusive),
  };
}

// ---- Time zones ----

const dtfCache = new Map();
function dtf(tz) {
  if (!dtfCache.has(tz)) dtfCache.set(tz, new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short' }));
  return dtfCache.get(tz);
}

/** Wall-clock parts of an instant in a zone: { y, m, d, h, mi, s, wd }. */
export function wallInZone(ms, tz) {
  const p = Object.fromEntries(dtf(tz).formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute, s: +p.second, wd: p.weekday };
}

/** UTC offset of a zone at an instant, in milliseconds (east positive). */
export function offsetAt(ms, tz) {
  const w = wallInZone(ms, tz);
  const t = Math.floor(ms / 1000) * 1000;
  return Date.UTC(w.y, w.m - 1, w.d, w.h, w.mi, w.s) - t;
}

export const formatOffset = off => {
  const m = Math.round(Math.abs(off) / 6e4);
  return `UTC${off < 0 ? '−' : '+'}${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
};

/**
 * The instant at which a zone's wall clock reads { y, m, d, h, mi }. Times skipped by a DST jump move
 * forward by the gap; repeated times resolve to the earlier instant (like Temporal's 'compatible').
 */
export function wallToInstant({ y, m, d, h = 0, mi = 0 }, tz) {
  const w = Date.UTC(y, m - 1, d, h, mi);
  const before = offsetAt(w - DAY, tz), after = offsetAt(w + DAY, tz);
  const valid = [before, after].map(o => w - o).filter(t => offsetAt(t, tz) === w - t);
  return valid.length ? Math.min(...valid) : w - before;
}

/** Parse "YYYY-MM-DDTHH:MM" (a datetime-local value) into wall parts. */
export function parseDateTime(s) {
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})/.exec(String(s).trim());
  if (!m) throw new Error('Enter a date and time');
  return { ...parseDate(m[1]), h: +m[2], mi: +m[3] };
}

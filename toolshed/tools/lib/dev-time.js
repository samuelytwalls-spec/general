// Timestamp parsing and formatting.

/**
 * Parse a Unix timestamp or a date string to a Date. unit: 'auto' | 's' | 'ms' | 'us' | 'ns'.
 * In auto mode, numbers with magnitude below 1e11 are seconds, below 1e14 milliseconds, below 1e17 microseconds,
 * otherwise nanoseconds.
 */
export function parseTimestamp(text, unit = 'auto') {
  const s = text.trim();
  if (!s) throw new Error('Enter a Unix timestamp or a date');
  if (/^[-+]?\d+(\.\d+)?$/.test(s)) {
    const n = Number(s), a = Math.abs(n);
    const u = unit !== 'auto' ? unit : a < 1e11 ? 's' : a < 1e14 ? 'ms' : a < 1e17 ? 'us' : 'ns';
    const ms = { s: n * 1000, ms: n, us: n / 1000, ns: n / 1e6 }[u];
    const d = new Date(Math.round(ms));
    if (isNaN(d)) throw new Error('Timestamp is out of range');
    return { date: d, unit: u };
  }
  const d = new Date(s);
  if (isNaN(d)) throw new Error('Could not read this as a number or a date (try ISO 8601, e.g. 2024-05-01T12:00:00Z)');
  return { date: d, unit: 'date' };
}

const UNITS = [['year', 365.25 * 864e5], ['month', 30.44 * 864e5], ['week', 7 * 864e5], ['day', 864e5], ['hour', 36e5], ['minute', 6e4], ['second', 1e3]];
/** "3 hours ago" / "in 2 days" / "just now". */
export function relativeTime(date, now = Date.now()) {
  const diff = date.getTime() - now, a = Math.abs(diff);
  if (a < 1000) return 'just now';
  for (const [name, ms] of UNITS) {
    if (a >= ms || name === 'second') {
      const n = Math.floor(a / ms);
      const phrase = `${n} ${name}${n === 1 ? '' : 's'}`;
      return diff < 0 ? phrase + ' ago' : 'in ' + phrase;
    }
  }
}

/** Common representations of a Date. Local formats are left to the caller (they depend on the browser locale). */
export function describeTime(date, now = Date.now()) {
  const ms = date.getTime();
  return {
    unixSeconds: Math.floor(ms / 1000), unixMs: ms, iso: date.toISOString(), utc: date.toUTCString(), relative: relativeTime(date, now),
  };
}

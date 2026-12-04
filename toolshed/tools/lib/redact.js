// Detect and mask personal data in text. Pure functions; nothing leaves the page.

/** Luhn checksum over a string of digits. */
export function luhnValid(digits) {
  let sum = 0, dbl = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (dbl) { d *= 2; if (d > 9) d -= 9; }
    sum += d; dbl = !dbl;
  }
  return digits.length > 0 && sum % 10 === 0;
}

/** IBAN mod-97 check (ISO 13616). Spaces are ignored. */
export function ibanValid(iban) {
  const s = iban.replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  let rem = 0;
  for (const c of s.slice(4) + s.slice(0, 4)) {
    const v = c >= 'A' ? String(c.charCodeAt(0) - 55) : c;
    for (const d of v) rem = (rem * 10 + (d.charCodeAt(0) - 48)) % 97;
  }
  return rem === 1;
}

/** Strict IPv6 text form check (with at most one '::'; optional trailing dotted IPv4). */
export function ipv6Valid(s) {
  let groups = s, extra = 0;
  const v4 = s.match(/:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (v4) { if (v4[1].split('.').some(n => +n > 255)) return false; groups = s.slice(0, -v4[1].length) + '0'; extra = 1; }
  const halves = groups.split('::');
  if (halves.length > 2) return false;
  const parts = halves.map(x => x ? x.split(':') : []);
  if (parts.flat().some(p => !/^[0-9a-f]{1,4}$/i.test(p))) return false;
  const n = parts.flat().length + extra;
  return halves.length === 2 ? n <= 7 : n === 8;
}

const digitCount = s => s.replace(/\D/g, '').length;

/** Detectors in priority order: when matches overlap, the earlier type wins at equal start. */
export const DETECTORS = [
  { type: 'url', label: 'URLs', re: /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi, clean: m => m.replace(/[.,;:!?)\]}'"]+$/, '') },
  { type: 'email', label: 'Emails', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g },
  { type: 'iban', label: 'IBANs', re: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]){11,30}\b/g, check: ibanValid, shrink: true },
  { type: 'card', label: 'Credit cards', re: /\b\d(?:[ -]?\d){12,18}\b/g, check: m => luhnValid(m.replace(/\D/g, '')) },
  { type: 'ssn', label: 'US SSNs', re: /\b(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b/g },
  { type: 'ipv4', label: 'IPv4 addresses', re: /\b(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\b(?!\.\d)/g },
  { type: 'ipv6', label: 'IPv6 addresses', re: /(?<![\w:.])(?:[0-9a-f]{0,4}:){2,7}(?:[0-9a-f]{1,4}|\d{1,3}(?:\.\d{1,3}){3})?(?![\w:])/gi, check: m => /[0-9a-f]/i.test(m) && ipv6Valid(m) },
  { type: 'phone', label: 'Phone numbers', re: /(?<![\w+])(?:\+\d{1,3}[ .-]?)?(?:\(\d{1,4}\)[ .-]?)?\d{2,4}(?:[ .-]\d{2,5}){1,4}(?!\w)/g,
    check: m => { const n = digitCount(m); return n >= 7 && n <= 15 && !/^\d{4}-\d{2}-\d{2}$/.test(m); } },
];

/** Find all matches. enabled: Set/array of types; custom: list of literal terms (case-insensitive). */
export function findSensitive(text, { enabled = DETECTORS.map(d => d.type), custom = [] } = {}) {
  const on = new Set(enabled), found = [];
  const terms = custom.map(t => t.trim()).filter(Boolean);
  if (terms.length) {
    const re = new RegExp(terms.sort((a, b) => b.length - a.length).map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'gi');
    for (const m of text.matchAll(re)) found.push({ type: 'custom', start: m.index, end: m.index + m[0].length, prio: -1 });
  }
  DETECTORS.forEach((d, prio) => {
    if (!on.has(d.type)) return;
    for (const m of text.matchAll(d.re)) {
      let s = d.clean ? d.clean(m[0]) : m[0];
      if (d.check && !d.check(s)) {
        // An IBAN may have swallowed a trailing word: retry with trailing groups removed.
        if (!d.shrink) continue;
        while (s.includes(' ') && !d.check(s)) s = s.slice(0, s.lastIndexOf(' '));
        if (!d.check(s)) continue;
      }
      found.push({ type: d.type, start: m.index, end: m.index + s.length, prio });
    }
  });
  found.sort((a, b) => a.start - b.start || a.prio - b.prio || b.end - a.end);
  const kept = []; let last = -1;
  for (const f of found) if (f.start >= last) { kept.push(f); last = f.end; }
  return kept;
}

/** Mask one value. style: 'block' | 'redacted' | 'type' | 'last4'. */
export function mask(value, type, style) {
  if (style === 'redacted') return '[REDACTED]';
  if (style === 'type') return `[${type.toUpperCase()}]`;
  if (style === 'last4') {
    let keep = 4;
    return [...value].reverse().map(c => /[A-Za-z0-9]/.test(c) ? (keep-- > 0 ? c : '*') : c).reverse().join('');
  }
  return '█'.repeat([...value].length);
}

/** Redact text. Returns { text, counts: { type: n } }. */
export function redact(text, { style = 'block', ...opts } = {}) {
  const matches = findSensitive(text, opts), counts = {};
  let out = '', pos = 0;
  for (const m of matches) {
    out += text.slice(pos, m.start) + mask(text.slice(m.start, m.end), m.type, style);
    pos = m.end; counts[m.type] = (counts[m.type] || 0) + 1;
  }
  return { text: out + text.slice(pos), counts };
}

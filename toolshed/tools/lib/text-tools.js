// Pure text helpers for the text tools: counting, case conversion, line operations, find/replace,
// slugs, extraction, whitespace cleanup and simple transforms. No DOM access.

const hasSegmenter = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function';
const lines = s => s.split(/\r\n|\r|\n/);

/** Split into grapheme clusters (user-perceived characters). */
export function graphemes(s) {
  if (!hasSegmenter) return Array.from(s);
  return Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s), x => x.segment);
}

/** Words of a text, using Intl.Segmenter word boundaries when available. */
export function words(s) {
  if (hasSegmenter) return Array.from(new Intl.Segmenter(undefined, { granularity: 'word' }).segment(s)).filter(x => x.isWordLike).map(x => x.segment);
  return s.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) || [];
}

const STOP = new Set(('a about above after again against all am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers herself him himself his how i if in into is it its itself just me more most my myself no nor not now of off on once only or other our ours ourselves out over own same she should so some such than that the their theirs them themselves then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours yourself yourselves ' +
  "i'm it's don't doesn't didn't isn't can't won't that's there's i've you're we're they're let's").split(' '));

function countSentences(s) {
  if (hasSegmenter) return Array.from(new Intl.Segmenter('en', { granularity: 'sentence' }).segment(s)).filter(x => /[\p{L}\p{N}]/u.test(x.segment)).length;
  return s.split(/[.!?…]+(?=\s|$)/).filter(x => /[\p{L}\p{N}]/u.test(x)).length;
}

/** Statistics for the word counter. Times are in seconds. */
export function textStats(s) {
  const w = words(s);
  const g = graphemes(s);
  const freq = new Map();
  for (const x of w) {
    const k = x.toLowerCase().replace(/’/g, "'");
    if (STOP.has(k) || /^\p{N}+$/u.test(k)) continue;
    freq.set(k, (freq.get(k) || 0) + 1);
  }
  return {
    words: w.length,
    characters: g.length,
    charactersNoSpaces: g.filter(c => !/^\s+$/u.test(c)).length,
    sentences: countSentences(s),
    paragraphs: s.split(/(?:\r?\n|\r)[ \t]*(?:\r?\n|\r)/).filter(p => p.trim()).length,
    lines: s === '' ? 0 : lines(s).length,
    readingSeconds: Math.round(w.length / 238 * 60),
    speakingSeconds: Math.round(w.length / 150 * 60),
    topWords: [...freq].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 10),
  };
}

export function formatDuration(sec) {
  if (sec < 60) return `${sec} sec`;
  const m = Math.floor(sec / 60), r = sec % 60;
  return r ? `${m} min ${r} sec` : `${m} min`;
}

// ---- Case conversion ----

/** Split an identifier or phrase into words, honouring camelCase, PascalCase and acronyms. */
export function splitWords(s) {
  return s.match(/\p{Lu}+(?=\p{Lu}\p{Ll})|\p{Lu}?[\p{Ll}\p{M}]+|\p{Lu}+\p{M}*|\p{N}+|\p{L}+/gu) || [];
}

const SMALL = new Set('a an and as at but by en for if in nor of off on or per so the to up via vs yet'.split(' '));
const cap = w => w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w;

function titleLine(line) {
  const re = /[\p{L}\p{N}][\p{L}\p{N}\p{M}'’]*/gu;
  const all = [...line.matchAll(re)];
  return line.replace(re, (w, i) => {
    const first = i === all[0].index, last = i === all[all.length - 1].index;
    const lw = w.toLowerCase();
    return !first && !last && SMALL.has(lw) ? lw : cap(w);
  });
}

export const CASES = [['upper', 'UPPER CASE'], ['lower', 'lower case'], ['title', 'Title Case'], ['sentence', 'Sentence case'], ['camel', 'camelCase'],
  ['pascal', 'PascalCase'], ['snake', 'snake_case'], ['kebab', 'kebab-case'], ['constant', 'CONSTANT_CASE'], ['dot', 'dot.case'], ['alternating', 'aLtErNaTiNg'], ['inverse', 'iNVERSE']];

/** Convert text to one of the CASES. Identifier styles are applied line by line. */
export function convertCase(s, mode) {
  const ident = (fn) => lines(s).map(l => fn(splitWords(l))).join('\n');
  switch (mode) {
    case 'upper': return s.toUpperCase();
    case 'lower': return s.toLowerCase();
    case 'title': return lines(s).map(titleLine).join('\n');
    case 'sentence': return s.toLowerCase().replace(/(^|[.!?…]\s+|\n\s*)(\p{L})/gu, (m, a, b) => a + b.toUpperCase()).replace(/\bi\b/g, 'I');
    case 'camel': return ident(w => w.map((x, i) => i ? cap(x) : x.toLowerCase()).join(''));
    case 'pascal': return ident(w => w.map(cap).join(''));
    case 'snake': return ident(w => w.map(x => x.toLowerCase()).join('_'));
    case 'kebab': return ident(w => w.map(x => x.toLowerCase()).join('-'));
    case 'constant': return ident(w => w.map(x => x.toUpperCase()).join('_'));
    case 'dot': return ident(w => w.map(x => x.toLowerCase()).join('.'));
    case 'alternating': { let n = 0; return Array.from(s, c => c.toLowerCase() === c.toUpperCase() ? c : (n++ % 2 ? c.toUpperCase() : c.toLowerCase())).join(''); }
    case 'inverse': return Array.from(s, c => { const u = c.toUpperCase(); return c === u ? c.toLowerCase() : u; }).join('');
    default: throw new Error('Unknown case: ' + mode);
  }
}

// ---- Line tools ----

/** Uniform random integer in [0, n) from crypto.getRandomValues, without modulo bias. */
export function randomInt(n) {
  const lim = Math.floor(0x100000000 / n) * n, a = new Uint32Array(1);
  do crypto.getRandomValues(a); while (a[0] >= lim);
  return a[0] % n;
}

export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export const LINE_OPS = [['sort', 'Sort A → Z'], ['sort-desc', 'Sort Z → A'], ['natural', 'Natural sort'], ['length', 'Sort by length'], ['unique', 'Unique lines'],
  ['reverse', 'Reverse order'], ['shuffle', 'Shuffle'], ['remove-empty', 'Remove empty lines'], ['trim', 'Trim lines'], ['affix', 'Add prefix / suffix'], ['number', 'Number lines']];

/** Apply a LINE_OPS operation. opts: { caseSensitive, prefix, suffix }. */
export function lineOp(s, op, { caseSensitive = true, prefix = '', suffix = '' } = {}) {
  let L = lines(s);
  const coll = new Intl.Collator(undefined, { sensitivity: caseSensitive ? 'variant' : 'accent' });
  const nat = new Intl.Collator(undefined, { numeric: true, sensitivity: caseSensitive ? 'variant' : 'accent' });
  switch (op) {
    case 'sort': L.sort(coll.compare); break;
    case 'sort-desc': L.sort((a, b) => coll.compare(b, a)); break;
    case 'natural': L.sort(nat.compare); break;
    case 'length': L.sort((a, b) => a.length - b.length); break;
    case 'unique': { const seen = new Set(); L = L.filter(l => { const k = caseSensitive ? l : l.toLowerCase(); return seen.has(k) ? false : seen.add(k); }); break; }
    case 'reverse': L.reverse(); break;
    case 'shuffle': L = shuffle(L); break;
    case 'remove-empty': L = L.filter(l => l.trim()); break;
    case 'trim': L = L.map(l => l.trim()); break;
    case 'affix': L = L.map(l => prefix + l + suffix); break;
    case 'number': { const w = String(L.length).length; L = L.map((l, i) => String(i + 1).padStart(w) + '. ' + l); break; }
    default: throw new Error('Unknown operation: ' + op);
  }
  return L.join('\n');
}

// ---- Find and replace ----

export const escapeRegExp = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Find and replace. Returns { output, count } where count is the number of matches in the input.
 * Regex mode uses JavaScript syntax with the u flag; $1 etc. work in the replacement. Throws on a bad pattern.
 */
export function findReplace(s, find, replace, { regex = false, caseSensitive = false, wholeWord = false, all = true } = {}) {
  if (!find) return { output: s, count: 0 };
  let src = regex ? find : escapeRegExp(find);
  if (wholeWord) src = `(?<![\\p{L}\\p{N}_])(?:${src})(?![\\p{L}\\p{N}_])`;
  let re;
  try { re = new RegExp(src, 'gu' + (caseSensitive ? '' : 'i')); } catch (e) { throw new Error('Invalid regular expression: ' + e.message.replace(/^Invalid regular expression: /, '')); }
  const count = [...s.matchAll(re)].length;
  const target = all ? re : new RegExp(re.source, re.flags.replace('g', ''));
  const output = regex ? s.replace(target, replace) : s.replace(target, () => replace);
  return { output, count };
}

// ---- Slugify ----

const FOLD = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i' };

/** URL slug: lowercase ASCII letters and digits joined by sep, accents stripped, optionally cut to maxLength. */
export function slugify(s, { sep = '-', maxLength = 0 } = {}) {
  let out = s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[ßæœøłđðþı]/g, c => FOLD[c])
    .replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean).join(sep);
  if (maxLength > 0 && out.length > maxLength) {
    out = out.slice(0, maxLength);
    while (sep && out.endsWith(sep)) out = out.slice(0, -sep.length);
  }
  return out;
}

// ---- Extract ----

const trimUrl = u => {
  u = u.replace(/[.,;:!?'"]+$/, '');
  while (u.endsWith(')') && (u.match(/\(/g) || []).length < (u.match(/\)/g) || []).length) u = u.slice(0, -1).replace(/[.,;:!?'"]+$/, '');
  return u;
};

const EXTRACTORS = {
  urls: s => (s.match(/\b(?:https?:\/\/|www\.)[^\s<>"'`]+/gi) || []).map(trimUrl),
  emails: s => (s.match(/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}/gu) || []),
  phones: s => (s.match(/(?<![\w+])(?:\+\d{1,3}[\s.-]?)?(?:\(\d{1,4}\)[\s.-]?)?\d[\d\s.-]{4,}\d(?!\w)/g) || [])
    .map(p => p.trim()).filter(p => { const d = p.replace(/\D/g, '').length; return d >= 7 && d <= 15 && !/^\d{4}-\d{2}-\d{2}$/.test(p); }),
  numbers: s => s.match(/(?<![\p{L}\d.])[-+]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:[eE][-+]?\d+)?/gu) || [],
  hashtags: s => s.match(/(?<![\p{L}\p{N}_&#])#[\p{L}\p{N}_]*\p{L}[\p{L}\p{N}_]*/gu) || [],
  mentions: s => s.match(/(?<![\p{L}\p{N}_.@])@[\p{L}\p{N}_](?:[\p{L}\p{N}_.]*[\p{L}\p{N}_])?/gu) || [],
};
export const EXTRACT_TYPES = [['urls', 'URLs'], ['emails', 'Email addresses'], ['phones', 'Phone numbers'], ['numbers', 'Numbers'], ['hashtags', 'Hashtags'], ['mentions', '@mentions']];

export function extract(s, type, { unique = false } = {}) {
  const fn = EXTRACTORS[type];
  if (!fn) throw new Error('Unknown type: ' + type);
  const r = fn(s);
  return unique ? [...new Set(r)] : r;
}

// ---- Whitespace cleaner ----

const INVISIBLE = /[​‌‍⁠﻿­]/g;
const NBSP = /[   ]/g;
const PUNCT = { '‘': "'", '’': "'", '‚': "'", '‛': "'", '′': "'", '“': '"', '”': '"', '„': '"', '‟': '"', '″': '"', '«': '"', '»': '"', '–': '-', '—': '--', '−': '-', '…': '...' };

function expandTabs(line, w) {
  let out = '';
  for (const c of line) out += c === '\t' ? ' '.repeat(w - out.length % w) : c;
  return out;
}

/**
 * Clean whitespace. opts: { tabs: 'keep'|'spaces'|'tabs', width, trimTrailing, collapseBlank, collapseSpaces, ascii, invisible }.
 * 'tabs' converts leading indentation only. Returns { output, invisible } where invisible counts zero-width
 * and non-breaking characters found (whether or not they were removed).
 */
export function cleanWhitespace(s, o = {}) {
  const width = Math.max(1, Math.min(16, o.width || 4));
  const invisible = (s.match(INVISIBLE) || []).length + (s.match(NBSP) || []).length;
  if (o.invisible) s = s.replace(INVISIBLE, '').replace(NBSP, ' ');
  if (o.ascii) s = s.replace(/[‘’‚‛′“”„‟″«»–—−…]/g, c => PUNCT[c]);
  let L = lines(s);
  if (o.tabs === 'spaces') L = L.map(l => expandTabs(l, width));
  else if (o.tabs === 'tabs') L = L.map(l => l.replace(/^[ \t]+/, ws => { const n = expandTabs(ws, width).length; return '\t'.repeat(Math.floor(n / width)) + ' '.repeat(n % width); }));
  if (o.trimTrailing) L = L.map(l => l.replace(/[ \t]+$/, ''));
  if (o.collapseSpaces) L = L.map(l => l.replace(/(?<=\S)[ \t]{2,}(?=\S)/g, ' '));
  if (o.collapseBlank) L = L.filter((l, i) => l.trim() || i === 0 || L[i - 1].trim());
  return { output: L.join('\n'), invisible };
}

// ---- Transforms ----

export const reverseChars = s => graphemes(s).reverse().join('');
export const reverseWords = s => lines(s).map(l => l.split(/(\s+)/).reverse().join('')).join('\n');
export const reverseLines = s => lines(s).reverse().join('\n');
export const repeatText = (s, n, sep = '') => Array.from({ length: Math.max(0, Math.min(10000, n | 0)) }, () => s).join(sep);

/** Hard-wrap each line at width columns, breaking at spaces and splitting words longer than the width. */
export function wrapText(s, width) {
  if (!(width >= 1)) throw new Error('Width must be at least 1');
  return lines(s).map(line => {
    const out = []; let cur = '';
    for (let w of line.split(/\s+/).filter(Boolean)) {
      while (w.length > width) {
        if (cur) { out.push(cur); cur = ''; }
        out.push(w.slice(0, width)); w = w.slice(width);
      }
      if (!w) continue;
      if (cur && cur.length + 1 + w.length > width) { out.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w;
    }
    if (cur || !out.length) out.push(cur);
    return out.join('\n');
  }).join('\n');
}

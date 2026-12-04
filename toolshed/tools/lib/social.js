// Pure helpers for social posts: per-platform length counting, SMS segments and hashtags.

const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
/** Split into user-perceived characters (grapheme clusters). */
export const graphemes = s => seg ? [...seg.segment(s)].map(x => x.segment) : [...s];
export const graphemeCount = s => graphemes(s).length;

// Links: explicit scheme, www., or a bare domain with a common TLD (the forms X auto-links).
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"]+|\b(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:com|net|org|io|co|dev|app|ai|me|ly|gl|gg|tv|edu|gov|info|xyz|uk|de|fr|es|it|nl|ca|au|in|jp)\b(?:\/[^\s<>"]*)?/gi;
const TRAILING = /[.,!?;:)\]}'"]+$/;
/** Find links in text: [{ start, end, url }]. Trailing punctuation is not part of a link. */
export function findUrls(text) {
  const out = [];
  for (const m of text.matchAll(URL_RE)) {
    const url = m[0].replace(TRAILING, '');
    if (m.index > 0 && /[@\w.]/.test(text[m.index - 1])) continue; // part of an email or longer word
    out.push({ start: m.index, end: m.index + url.length, url });
  }
  return out;
}

/** Replace every link with a fixed length and count the rest with `countRest`. */
function withUrls(text, urlLength, countRest) {
  let n = 0, last = 0;
  for (const u of findUrls(text)) { n += countRest(text.slice(last, u.start)) + urlLength; last = u.end; }
  return n + countRest(text.slice(last));
}

// X weights code points outside these ranges (CJK, most non-Latin scripts) as 2, and every emoji
// sequence as 2; links always count as 23.
const LIGHT = [[0, 4351], [8192, 8205], [8208, 8223], [8242, 8247]];
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
function xWeight(s) {
  let n = 0;
  for (const g of graphemes(s)) {
    if (EMOJI.test(g)) { n += 2; continue; }
    for (const ch of g) { const cp = ch.codePointAt(0); n += LIGHT.some(([a, b]) => cp >= a && cp <= b) ? 1 : 2; }
  }
  return n;
}
export const xLength = text => withUrls(text.normalize('NFC'), 23, xWeight);
export const mastodonLength = text => withUrls(text, 23, s => [...s].length);

export const PLATFORMS = [
  { id: 'x', name: 'X / Twitter post', limit: 280, count: xLength, note: 'links count as 23, emoji and CJK as 2' },
  { id: 'threads', name: 'Threads post', limit: 500, count: graphemeCount },
  { id: 'bluesky', name: 'Bluesky post', limit: 300, count: graphemeCount },
  { id: 'mastodon', name: 'Mastodon post', limit: 500, count: mastodonLength, note: 'links count as 23' },
  { id: 'instagram', name: 'Instagram caption', limit: 2200, count: graphemeCount },
  { id: 'linkedin', name: 'LinkedIn post', limit: 3000, count: graphemeCount },
  { id: 'yt-title', name: 'YouTube title', limit: 100, count: graphemeCount },
  { id: 'yt-desc', name: 'YouTube description', limit: 5000, count: graphemeCount },
  { id: 'tiktok', name: 'TikTok caption', limit: 2200, count: graphemeCount },
];

/** Count `text` for every platform: [{ id, name, limit, count, remaining, ok, note }]. */
export function checkPost(text) {
  return PLATFORMS.map(p => { const count = p.count(text); return { id: p.id, name: p.name, limit: p.limit, count, remaining: p.limit - count, ok: count <= p.limit, note: p.note || '' }; });
}

// ---------- SMS ----------
const GSM_BASIC = new Set('@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà');
const GSM_EXT = new Set('^{}\\[~]|€\f');
/**
 * SMS encoding and segment count. GSM-7 when every character is in the GSM 03.38 alphabet
 * (extension characters take two septets): 160 per single message, 153 per part when split.
 * Otherwise UCS-2 (UTF-16 code units): 70 single, 67 per part.
 */
export function smsInfo(text) {
  let septets = 0, gsm = true;
  for (const ch of text) {
    if (GSM_BASIC.has(ch)) septets += 1;
    else if (GSM_EXT.has(ch)) septets += 2;
    else { gsm = false; break; }
  }
  const units = gsm ? septets : text.length;
  const [single, multi] = gsm ? [160, 153] : [70, 67];
  const segments = units === 0 ? 0 : units <= single ? 1 : Math.ceil(units / multi);
  const perSegment = segments > 1 ? multi : single;
  return { encoding: gsm ? 'GSM-7' : 'UCS-2', units, segments, perSegment, remaining: Math.max(1, segments) * perSegment - units };
}

// ---------- hashtags ----------
const TAG_CHARS = /[^\p{L}\p{N}\p{M}_]/gu;
const cap = w => w ? w[0].toLocaleUpperCase() + w.slice(1) : w;
/**
 * Turn words (mode 'words') or whole lines (mode 'lines', words joined in CamelCase) into hashtags.
 * Punctuation is removed, tags that are only digits are dropped, and duplicates are removed
 * case-insensitively unless dedupe is false.
 */
export function toHashtags(text, { mode = 'words', dedupe = true, lowercase = false } = {}) {
  const clean = w => w.replace(TAG_CHARS, '');
  let tags;
  if (mode === 'lines') {
    tags = text.split(/\r?\n/).map(line => line.split(/[\s,]+/).map(clean).filter(Boolean).map((w, i) => lowercase ? w.toLocaleLowerCase() : i ? cap(w) : w).join(''));
  } else {
    tags = text.split(/[\s,;]+/).map(clean).map(w => lowercase ? w.toLocaleLowerCase() : w);
  }
  tags = tags.filter(t => t && !/^\d+$/.test(t));
  if (dedupe) { const seen = new Set(); tags = tags.filter(t => { const k = t.toLocaleLowerCase(); return !seen.has(k) && seen.add(k); }); }
  return tags.map(t => '#' + t);
}
const HASHTAG = /(^|[^\p{L}\p{N}\p{M}_&#])#([\p{L}\p{N}\p{M}_]*[\p{L}\p{M}_][\p{L}\p{N}\p{M}_]*)/gu;
/** Hashtags already present in text, in order (with '#'). */
export const extractHashtags = text => [...text.matchAll(HASHTAG)].map(m => '#' + m[2]);
/** Remove hashtags; keepWords leaves the word without '#'. Line breaks are kept. */
export function removeHashtags(text, { keepWords = false } = {}) {
  return text.replace(HASHTAG, (_, pre, w) => pre + (keepWords ? w : ''))
    .split('\n').map(l => l.replace(/[ \t]{2,}/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
/**
 * Tidy a caption while keeping its line breaks: trims each line, collapses runs of spaces, keeps
 * at most one blank line in a row. blankLine replaces empty lines (e.g. U+2800, which apps that
 * collapse blank lines leave alone).
 */
export function cleanCaption(text, { blankLine = '' } = {}) {
  const out = text.replace(/\r\n?/g, '\n').split('\n').map(l => l.replace(/[ \t ]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return blankLine ? out.replace(/\n\n/g, '\n' + blankLine + '\n') : out;
}

// Pure encoding helpers (no DOM), shared by tools and unit-tested in Node.
export function utf8ToBase64(text, { urlSafe = false } = {}) {
  return bytesToBase64(new TextEncoder().encode(text), { urlSafe });
}
export function base64ToUtf8(b64) {
  return new TextDecoder('utf-8', { fatal: true }).decode(base64ToBytes(b64));
}
/** Bytes to Base64 (optionally URL-safe without padding). */
export function bytesToBase64(bytes, { urlSafe = false } = {}) {
  let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const b64 = btoa(bin);
  return urlSafe ? b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : b64;
}
export function base64ToBytes(b64) {
  let s = b64.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (/[^A-Za-z0-9+/=]/.test(s)) throw new Error('Input contains characters that are not Base64');
  s += '='.repeat((4 - s.length % 4) % 4);
  return Uint8Array.from(atob(s), c => c.charCodeAt(0));
}
export const bytesToHex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');

// ---------- URL ----------
export function urlEncode(text, { full = false } = {}) {
  return full ? encodeURI(text) : encodeURIComponent(text);
}
export function urlDecode(text, { plusAsSpace = false } = {}) {
  try { return decodeURIComponent(plusAsSpace ? text.replace(/\+/g, ' ') : text); }
  catch { throw new Error('Malformed percent-encoding: % must be followed by two hex digits that form valid UTF-8'); }
}
/** Split an absolute URL into its parts and decoded query parameters. */
export function parseUrl(text) {
  let u;
  try { u = new URL(text.trim()); } catch { throw new Error('Not a valid absolute URL (it needs a scheme such as https://)'); }
  return {
    protocol: u.protocol, username: u.username, password: u.password, host: u.host, hostname: u.hostname,
    port: u.port, pathname: u.pathname, search: u.search, hash: u.hash, origin: u.origin,
    params: [...u.searchParams.entries()],
  };
}

// ---------- HTML entities ----------
const LATIN1 = ('nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest '
  + 'Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig '
  + 'agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml').split(' ');
const EXTRA = {
  quot: 34, amp: 38, apos: 39, lt: 60, gt: 62, OElig: 338, oelig: 339, Scaron: 352, scaron: 353, Yuml: 376, fnof: 402, circ: 710, tilde: 732,
  Alpha: 913, Beta: 914, Gamma: 915, Delta: 916, Theta: 920, Lambda: 923, Pi: 928, Sigma: 931, Phi: 934, Psi: 936, Omega: 937,
  alpha: 945, beta: 946, gamma: 947, delta: 948, epsilon: 949, theta: 952, lambda: 955, mu: 956, pi: 960, sigma: 963, tau: 964, phi: 966, psi: 968, omega: 969,
  ensp: 8194, emsp: 8195, thinsp: 8201, zwnj: 8204, zwj: 8205, lrm: 8206, rlm: 8207, ndash: 8211, mdash: 8212, lsquo: 8216, rsquo: 8217, sbquo: 8218,
  ldquo: 8220, rdquo: 8221, bdquo: 8222, dagger: 8224, Dagger: 8225, bull: 8226, hellip: 8230, permil: 8240, prime: 8242, Prime: 8243,
  lsaquo: 8249, rsaquo: 8250, euro: 8364, trade: 8482, larr: 8592, uarr: 8593, rarr: 8594, darr: 8595, harr: 8596, rArr: 8658, hArr: 8660,
  forall: 8704, part: 8706, exist: 8707, empty: 8709, nabla: 8711, isin: 8712, notin: 8713, sum: 8721, minus: 8722, radic: 8730, infin: 8734,
  and: 8743, or: 8744, cap: 8745, cup: 8746, int: 8747, asymp: 8776, ne: 8800, equiv: 8801, le: 8804, ge: 8805, sub: 8834, sup: 8835,
  loz: 9674, spades: 9824, clubs: 9827, hearts: 9829, diams: 9830,
};
const NAME_TO_CP = new Map([...LATIN1.map((n, i) => [n, 160 + i]), ...Object.entries(EXTRA)]);
const CP_TO_NAME = new Map([...NAME_TO_CP].map(([n, c]) => [c, n]));

/**
 * Escape text for HTML. & < > " ' are always escaped; nonAscii: 'keep' | 'named' (named where one exists,
 * numeric otherwise) | 'numeric'.
 */
export function encodeHtmlEntities(text, { nonAscii = 'keep' } = {}) {
  let out = '';
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    if (ch === '&') out += '&amp;';
    else if (ch === '<') out += '&lt;';
    else if (ch === '>') out += '&gt;';
    else if (ch === '"') out += '&quot;';
    else if (ch === "'") out += '&#39;';
    else if (cp > 126 && nonAscii !== 'keep') out += nonAscii === 'named' && CP_TO_NAME.has(cp) ? `&${CP_TO_NAME.get(cp)};` : `&#x${cp.toString(16).toUpperCase()};`;
    else out += ch;
  }
  return out;
}
/** Decode named (common HTML set) and numeric entities. Unknown names are left as written. */
export function decodeHtmlEntities(text) {
  return text.replace(/&(#[xX][0-9a-fA-F]+|#\d+|[A-Za-z][A-Za-z0-9]*);/g, (m, e) => {
    if (e[0] === '#') {
      const cp = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return cp > 0 && cp <= 0x10FFFF && !(cp >= 0xD800 && cp <= 0xDFFF) ? String.fromCodePoint(cp) : '�';
    }
    const cp = NAME_TO_CP.get(e);
    return cp ? String.fromCodePoint(cp) : m;
  });
}

// ---------- string escapes ----------
// U+2028/U+2029 are built from char codes: they are line terminators and must not appear raw in a regex literal.
const LS = String.fromCharCode(0x2028), PS = String.fromCharCode(0x2029);
const JS_ESC = { '\\': '\\\\', "'": "\\'", '"': '\\"', '`': '\\`', '\n': '\\n', '\r': '\\r', '\t': '\\t', '\b': '\\b', '\f': '\\f', '\v': '\\v', [LS]: '\\u2028', [PS]: '\\u2029' };
const JS_SPECIAL = new RegExp(`[\\\\'"\`${LS}${PS}\\x00-\\x1f\\x7f]`, 'g');
/** Escape a string as the body of a JSON or JavaScript string literal, or as one CSV field. */
export function escapeString(text, kind) {
  if (kind === 'json') return JSON.stringify(text).slice(1, -1);
  if (kind === 'js') return text.replace(JS_SPECIAL, c => JS_ESC[c] ?? '\\x' + c.charCodeAt(0).toString(16).padStart(2, '0'));
  if (kind === 'csv') return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  throw new Error('Unknown escape kind: ' + kind);
}
export function unescapeString(text, kind) {
  if (kind === 'json') {
    const t = text.length >= 2 && text[0] === '"' && text.at(-1) === '"' ? text.slice(1, -1) : text;
    try { return JSON.parse('"' + t + '"'); }
    catch { throw new Error('Not a valid JSON string: check for unescaped quotes, raw control characters or bad \\ escapes'); }
  }
  if (kind === 'js') {
    const simple = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', v: '\v', 0: '\0' };
    return text.replace(/\\(u\{([0-9a-fA-F]{1,6})\}|u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|\r\n|[\s\S])/g, (m, e, cp, u4, x2) => {
      if (cp) { const n = parseInt(cp, 16); if (n > 0x10FFFF) throw new Error('Code point out of range: ' + m); return String.fromCodePoint(n); }
      if (u4) return String.fromCharCode(parseInt(u4, 16));
      if (x2) return String.fromCharCode(parseInt(x2, 16));
      if (['\r\n', '\n', '\r', LS, PS].includes(e)) return ''; // line continuation
      if (e === 'u' || e === 'x') throw new Error('Invalid escape sequence: ' + m);
      return simple[e] ?? e;
    });
  }
  if (kind === 'csv') {
    const t = text.trim();
    if (t.length >= 2 && t[0] === '"' && t.at(-1) === '"') return t.slice(1, -1).replace(/""/g, '"');
    return text;
  }
  throw new Error('Unknown escape kind: ' + kind);
}

// ---------- number bases ----------
const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz';
/** Parse an integer in base 2–36 to a BigInt. Accepts a sign, a 0x/0o/0b prefix matching the base, and _ or space separators. */
export function parseBigInt(text, base) {
  if (!(base >= 2 && base <= 36)) throw new Error('Base must be between 2 and 36');
  let s = text.trim().replace(/[_\s]/g, '').toLowerCase();
  let neg = false;
  if (s[0] === '-' || s[0] === '+') { neg = s[0] === '-'; s = s.slice(1); }
  const prefix = { 16: '0x', 8: '0o', 2: '0b' }[base];
  if (prefix && s.startsWith(prefix)) s = s.slice(2);
  if (!s) throw new Error('Enter a number');
  const B = BigInt(base);
  let n = 0n;
  for (const ch of s) {
    const d = DIGITS.indexOf(ch);
    if (d < 0 || d >= base) throw new Error(`"${ch}" is not a valid digit in base ${base}`);
    n = n * B + BigInt(d);
  }
  return neg ? -n : n;
}
export function formatBigInt(n, base) {
  if (!(base >= 2 && base <= 36)) throw new Error('Base must be between 2 and 36');
  return n.toString(base);
}

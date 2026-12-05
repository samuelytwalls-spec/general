// A small Markdown renderer (CommonMark core + GFM tables, task lists, strikethrough and bare URLs).
// Security model: the source is never trusted. All text is HTML-escaped, raw HTML is shown as text,
// link targets are limited to http:, https:, mailto: and relative/#fragment URLs, images only load
// from data:image/ and blob: URLs, and every attribute value is escaped. The output is therefore safe
// to assign to innerHTML.

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ESC[c]);

const ASCII_PUNCT = /[!-/:-@[-`{-~]/;
const unescapeMd = s => s.replace(/\\([!-/:-@[-`{-~])/g, '$1');
// Browsers ignore control characters and spaces when reading a URL scheme; strip them all before checking.
const squash = u => u.replace(/[\u0000- \u007F]/g, '');

/** The href to use for a link target, or null if it is not allowed. */
export function safeHref(url) {
  const m = /^([a-z][a-z0-9+.-]*):/i.exec(squash(url));
  if (m && !['http', 'https', 'mailto'].includes(m[1].toLowerCase())) return null;
  return url.trim();
}

/** The src to use for an image, or null if it would load from anywhere but a data:image/ or blob: URL. */
export function safeSrc(url) {
  const u = squash(url);
  return /^(data:image\/|blob:)/i.test(u) ? u : null;
}

const isWs = c => c === undefined || /\s/.test(c);
const isPunct = c => c !== undefined && /[\p{P}\p{S}]/u.test(c);

// Per-string caches keep inline parsing linear on hostile input (thousands of unmatched [ or `).
// One entry per inline string; cleared at the start of each render.
const caches = new Map();
function cacheOf(s) {
  let c = caches.get(s);
  if (!c) caches.set(s, c = { noCloser: new Map(), pairs: null });
  return c;
}

function codeSpan(s, i) {
  const { noCloser } = cacheOf(s);
  let n = 0;
  while (s[i + n] === '`') n++;
  // A run of n backticks with no closing run after position p has none after any later position either.
  if (noCloser.has(n) && i >= noCloser.get(n)) return { n, end: -1 };
  let j = i + n;
  for (;;) {
    const k = s.indexOf('`', j);
    if (k < 0) { if (!(noCloser.get(n) <= i)) noCloser.set(n, i); return { n, end: -1 }; }
    let m = 0;
    while (s[k + m] === '`') m++;
    if (m === n) {
      let c = s.slice(i + n, k).replace(/\n/g, ' ');
      if (c.length > 1 && c[0] === ' ' && c[c.length - 1] === ' ' && c.trim()) c = c.slice(1, -1);
      return { n, end: k + m, html: `<code>${escapeHtml(c)}</code>` };
    }
    j = k + m;
  }
}

// Matching ] for the [ at i, or -1. All pairs of a string are found in one pass and cached.
function findBracket(s, i) {
  const c = cacheOf(s);
  if (!c.pairs) {
    const pairs = c.pairs = new Map();
    const open = [];
    for (let j = 0; j < s.length; j++) {
      const ch = s[j];
      if (ch === '\\') j++;
      else if (ch === '`') { const r = codeSpan(s, j); j = (r.end < 0 ? j + r.n : r.end) - 1; }
      else if (ch === '[') open.push(j);
      else if (ch === ']' && open.length) pairs.set(open.pop(), j);
    }
  }
  return c.pairs.get(i) ?? -1;
}

// Parse "(destination "title")" starting at s[i] === '('.
function linkTail(s, i) {
  let j = i + 1;
  while (/[ \t\n]/.test(s[j] || '')) j++;
  let url;
  if (s[j] === '<') {
    const k = s.indexOf('>', j);
    if (k < 0 || /[\n<]/.test(s.slice(j + 1, k))) return null;
    url = s.slice(j + 1, k); j = k + 1;
  } else {
    const st = j; let depth = 0;
    while (j < s.length) {
      const c = s[j];
      if (c === '\\' && j + 1 < s.length) { j += 2; continue; }
      if (/[\s\u0000-\u001f]/.test(c)) break;
      if (c === '(') depth++;
      else if (c === ')') { if (!depth) break; depth--; }
      j++;
    }
    url = s.slice(st, j);
  }
  const ws = j;
  while (/[ \t\n]/.test(s[j] || '')) j++;
  let title = null;
  if (j > ws && /["'(]/.test(s[j] || '')) {
    const close = s[j] === '(' ? ')' : s[j];
    let k = j + 1;
    while (k < s.length && s[k] !== close) k += s[k] === '\\' ? 2 : 1;
    if (k >= s.length) return null;
    title = s.slice(j + 1, k); j = k + 1;
    while (/[ \t\n]/.test(s[j] || '')) j++;
  }
  if (s[j] !== ')') return null;
  return { url: unescapeMd(url), title: title == null ? null : unescapeMd(title), end: j + 1 };
}

function link(s, i, image) {
  const close = findBracket(s, i);
  if (close < 0 || s[close + 1] !== '(') return null;
  const tail = linkTail(s, close + 1);
  if (!tail) return null;
  const text = s.slice(i + 1, close), end = tail.end;
  const title = tail.title != null ? ` title="${escapeHtml(tail.title)}"` : '';
  const href = safeHref(tail.url);
  if (image) {
    const alt = inline(text, true).replace(/<[^>]*>/g, '');
    const src = safeSrc(tail.url);
    if (src) return { end, html: `<img src="${escapeHtml(src)}" alt="${alt}"${title}>` };
    const label = alt || 'image';
    return { end, html: (href ? `<a href="${escapeHtml(href)}"${title}>${label}</a>` : label) + ' <small class="md-blocked">(remote image blocked)</small>' };
  }
  const inner = inline(text, true);
  return { end, html: href != null ? `<a href="${escapeHtml(href)}"${title}>${inner}</a>` : inner };
}

const trimUrl = u => {
  u = u.replace(/[.,;:!?'"*_~]+$/, '');
  while (u.endsWith(')') && (u.match(/\(/g) || []).length < (u.match(/\)/g) || []).length) u = u.slice(0, -1).replace(/[.,;:!?'"*_~]+$/, '');
  return u;
};

// Emphasis, strong and strikethrough, following CommonMark's delimiter-run rules.
function processEmphasis(toks) {
  const ds = toks.filter(t => t.t === 'd');
  for (let ci = 0; ci < ds.length; ci++) {
    const c = ds[ci];
    while (c.canClose && c.n > 0) {
      let oi = ci - 1;
      for (; oi >= 0; oi--) {
        const o = ds[oi];
        if (o.ch !== c.ch || !o.canOpen || !o.n) continue;
        if (c.ch === '~') { if (o.n === 2 && c.n === 2) break; continue; }
        if ((o.canClose || c.canOpen) && (o.len + c.len) % 3 === 0 && (o.len % 3 || c.len % 3)) continue;
        break;
      }
      if (oi < 0) break;
      const o = ds[oi];
      const use = o.n >= 2 && c.n >= 2 ? 2 : 1;
      const tag = c.ch === '~' ? 'del' : use === 2 ? 'strong' : 'em';
      o.n -= use; c.n -= use;
      o.open.unshift(`<${tag}>`); c.close.push(`</${tag}>`);
      for (let k = oi + 1; k < ci; k++) ds[k].canOpen = false;
    }
  }
}

function inline(s, inLink = false) {
  const toks = [];
  let buf = '';
  const flush = () => { if (buf) { toks.push({ t: 'text', v: buf }); buf = ''; } };
  const html = v => { flush(); toks.push({ t: 'html', v }); };
  let i = 0, m;
  while (i < s.length) {
    const c = s[i];
    if (c === '\\') {
      if (s[i + 1] === '\n') { html('<br>\n'); i += 2; continue; }
      if (ASCII_PUNCT.test(s[i + 1] || '')) { buf += s[i + 1]; i += 2; continue; }
      buf += c; i++; continue;
    }
    if (c === '\n') {
      const hard = / {2,}$/.test(buf);
      buf = buf.replace(/ +$/, '');
      html(hard ? '<br>\n' : '\n'); i++; continue;
    }
    if (c === '`') {
      const r = codeSpan(s, i);
      if (r.end < 0) { buf += '`'.repeat(r.n); i += r.n; } else { html(r.html); i = r.end; }
      continue;
    }
    if (c === '!' && s[i + 1] === '[') {
      const r = link(s, i + 1, true);
      if (r) { html(r.html); i = r.end; continue; }
    } else if (c === '[' && !inLink) {
      const r = link(s, i, false);
      if (r) { html(r.html); i = r.end; continue; }
    } else if (c === '<' && !inLink) {
      const rest = s.slice(i, i + 2048);
      if ((m = /^<([a-zA-Z][a-zA-Z0-9+.-]{1,31}:[^\s<>]*)>/.exec(rest)) || (m = /^<([a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*)>/.exec(rest))) {
        const target = m[1].includes(':') ? m[1] : 'mailto:' + m[1];
        const href = safeHref(target);
        if (href != null) { html(`<a href="${escapeHtml(href)}">${escapeHtml(m[1])}</a>`); i += m[0].length; continue; }
      }
    } else if ((c === 'h' || c === 'H') && !inLink && !/[\p{L}\p{N}]/u.test(s[i - 1] || '') && (m = /^https?:\/\/[^\s<]+/i.exec(s.slice(i, i + 2048)))) {
      const u = trimUrl(m[0]);
      if (u.length > 8) { html(`<a href="${escapeHtml(u)}">${escapeHtml(u)}</a>`); i += u.length; continue; }
    } else if (c === '*' || c === '_' || c === '~') {
      let n = 1;
      while (s[i + n] === c) n++;
      const before = s[i - 1], after = s[i + n];
      const left = !isWs(after) && (!isPunct(after) || isWs(before) || isPunct(before));
      const right = !isWs(before) && (!isPunct(before) || isWs(after) || isPunct(after));
      const canOpen = c === '_' ? left && (!right || isPunct(before)) : left;
      const canClose = c === '_' ? right && (!left || isPunct(after)) : right;
      flush();
      toks.push({ t: 'd', ch: c, n, len: n, canOpen, canClose, open: [], close: [] });
      i += n; continue;
    }
    buf += c; i++;
  }
  flush();
  processEmphasis(toks);
  return toks.map(t => t.t === 'text' ? escapeHtml(t.v) : t.t === 'html' ? t.v : t.close.join('') + t.ch.repeat(t.n) + t.open.join('')).join('');
}

const RE = {
  fence: /^ {0,3}(`{3,}|~{3,})(.*)$/,
  atx: /^ {0,3}(#{1,6})(?=[ \t]|$)(.*)$/,
  hr: /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/,
  quote: /^ {0,3}> ?/,
  list: /^( {0,3})([-*+]|\d{1,9}[.)])( +|$)/,
  setext: /^ {0,3}(=+|-+)[ \t]*$/,
  delimRow: /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/,
};
const isFence = l => { const m = RE.fence.exec(l); return m && !(m[1][0] === '`' && m[2].includes('`')) ? m : null; };
const listKind = mark => /\d/.test(mark) ? mark.slice(-1) : mark;

// Can this line interrupt a paragraph?
function interrupts(l) {
  if (isFence(l) || RE.atx.test(l) || RE.hr.test(l) || RE.quote.test(l)) return true;
  const m = RE.list.exec(l);
  return !!m && !!l.slice(m[0].length).trim() && (/^[-*+]$/.test(m[2]) || /^1[.)]$/.test(m[2]));
}

function splitRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells = [];
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && s[i + 1] === '|') { cur += '|'; i++; }
    else if (s[i] === '|') { cells.push(cur.trim()); cur = ''; }
    else cur += s[i];
  }
  cells.push(cur.trim());
  return cells;
}

function blocks(L, tight = false) {
  const out = [];
  let i = 0, m;
  while (i < L.length) {
    const line = L[i];
    if (!line.trim()) { i++; continue; }

    if ((m = isFence(line))) {
      const indent = line.length - line.trimStart().length, fence = m[1], lang = unescapeMd(m[2].trim().split(/\s+/)[0]).replace(/[^\w+#.-]/g, '');
      const body = [];
      for (i++; i < L.length; i++) {
        const cm = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(L[i]);
        if (cm && cm[1][0] === fence[0] && cm[1].length >= fence.length) { i++; break; }
        body.push(L[i].replace(new RegExp(`^ {0,${indent}}`), ''));
      }
      out.push(`<pre><code${lang ? ` class="language-${escapeHtml(lang)}"` : ''}>${escapeHtml(body.join('\n'))}</code></pre>`);
      continue;
    }
    if (/^ {4}/.test(line)) {
      const body = [];
      for (; i < L.length && (/^ {4}/.test(L[i]) || !L[i].trim()); i++) body.push(L[i].slice(4));
      while (!body[body.length - 1].trim()) body.pop();
      out.push(`<pre><code>${escapeHtml(body.join('\n'))}</code></pre>`);
      continue;
    }
    if ((m = RE.atx.exec(line))) {
      const n = m[1].length, text = m[2].replace(/(?:^|[ \t]+)#+[ \t]*$/, '').trim();
      out.push(`<h${n}>${inline(text)}</h${n}>`); i++; continue;
    }
    if (RE.hr.test(line)) { out.push('<hr>'); i++; continue; }
    if (RE.quote.test(line)) {
      const inner = [];
      for (; i < L.length; i++) {
        if (RE.quote.test(L[i])) inner.push(L[i].replace(RE.quote, ''));
        else if (L[i].trim() && inner[inner.length - 1].trim() && !interrupts(L[i])) inner.push(L[i].trimStart());
        else break;
      }
      out.push(`<blockquote>\n${blocks(inner)}\n</blockquote>`);
      continue;
    }
    if ((m = RE.list.exec(line))) {
      const ordered = /\d/.test(m[2]), kind = listKind(m[2]), start = ordered ? parseInt(m[2], 10) : 1;
      const items = [];
      let loose = false;
      while (i < L.length) {
        const mm = RE.list.exec(L[i]);
        if (!mm || listKind(mm[2]) !== kind || RE.hr.test(L[i])) break;
        const w = mm[1].length + mm[2].length, pad = mm[3].length, rest = L[i].slice(mm[0].length);
        let ci, first;
        if (!rest.trim()) { ci = w + 1; first = ''; } else if (pad > 4) { ci = w + 1; first = ' '.repeat(pad - 1) + rest; } else { ci = w + pad; first = rest; }
        const item = [first];
        for (i++; i < L.length; i++) {
          const l = L[i];
          if (!l.trim()) item.push('');
          else if (l.length - l.trimStart().length >= ci) item.push(l.slice(ci));
          else if (item[item.length - 1].trim() && !interrupts(l) && !RE.list.test(l)) item.push(l.trimStart());
          else break;
        }
        let trailing = 0;
        while (item.length > 1 && !item[item.length - 1].trim()) { item.pop(); trailing++; }
        if (item.some((x, k) => k > 0 && !x.trim())) loose = true;
        if (trailing && i < L.length) { const nx = RE.list.exec(L[i]); if (nx && listKind(nx[2]) === kind) loose = true; }
        items.push(item);
      }
      const lis = items.map(it => {
        const tm = /^\[([ xX])\][ \t]+/.exec(it[0]);
        const box = tm ? `<input type="checkbox" disabled${tm[1] === ' ' ? '' : ' checked'}> ` : '';
        if (tm) it[0] = it[0].slice(tm[0].length);
        return `<li${tm ? ' class="task"' : ''}>${box}${blocks(it, !loose)}</li>`;
      });
      const tag = ordered ? 'ol' : 'ul';
      out.push(`<${tag}${ordered && start !== 1 ? ` start="${start}"` : ''}>\n${lis.join('\n')}\n</${tag}>`);
      continue;
    }
    if (line.includes('|') && i + 1 < L.length && RE.delimRow.test(L[i + 1])) {
      const head = splitRow(line);
      const aligns = splitRow(L[i + 1]).map(c => c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : c.startsWith(':') ? 'left' : '');
      if (head.length === aligns.length) {
        const rows = [];
        for (i += 2; i < L.length && L[i].trim() && !interrupts(L[i]); i++) rows.push(splitRow(L[i]));
        const cell = (tag, c, k) => `<${tag}${aligns[k] ? ` style="text-align:${aligns[k]}"` : ''}>${inline(c ?? '')}</${tag}>`;
        const body = rows.length ? `\n<tbody>\n${rows.map(r => `<tr>${aligns.map((_, k) => cell('td', r[k], k)).join('')}</tr>`).join('\n')}\n</tbody>` : '';
        out.push(`<table>\n<thead>\n<tr>${head.map((c, k) => cell('th', c, k)).join('')}</tr>\n</thead>${body}\n</table>`);
        continue;
      }
    }
    const para = [line];
    let heading = 0;
    for (i++; i < L.length && L[i].trim(); i++) {
      const sm = RE.setext.exec(L[i]);
      if (sm) { heading = sm[1][0] === '=' ? 1 : 2; i++; break; }
      if (interrupts(L[i])) break;
      para.push(L[i]);
    }
    const text = inline(para.map(l => l.trimStart()).join('\n').replace(/[ \t]+$/, ''));
    out.push(heading ? `<h${heading}>${text}</h${heading}>` : tight ? text : `<p>${text}</p>`);
  }
  return out.join('\n');
}

/** Render Markdown source to a safe HTML fragment. */
export function renderMarkdown(src) {
  caches.clear();
  const L = String(src).replace(/\r\n?/g, '\n').replace(/\u0000/g, '�').split('\n')
    .map(l => l.replace(/^[ \t]+/, ws => { let n = 0; for (const c of ws) n = c === '\t' ? n + 4 - n % 4 : n + 1; return ' '.repeat(n); }));
  return blocks(L);
}

/** Wrap a rendered fragment in a standalone HTML document. */
export function htmlDocument(body, title = 'Document') {
  return `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${escapeHtml(title)}</title>\n</head>\n<body>\n${body}\n</body>\n</html>\n`;
}

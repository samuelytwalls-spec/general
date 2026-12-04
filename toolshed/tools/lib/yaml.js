// YAML emitter and parser for the common subset: block maps and sequences, plain/quoted scalars,
// block scalars (| and > with chomping), flow [] {}, comments and a leading ---. Anchors, aliases, tags,
// complex keys and multiple documents are rejected with a line number. Pure functions, no DOM.

const setKey = (o, k, v) => { if (k === '__proto__') Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true }); else o[k] = v; return o; };
const fail = (line, msg) => { const e = new Error(`Line ${line}: ${msg}`); e.line = line; throw e; };

/** Resolve a plain scalar with the YAML 1.2 core schema (null, booleans, integers, floats). */
export function resolveScalar(s) {
  if (/^(~|null|Null|NULL|)$/.test(s)) return null;
  if (/^(true|True|TRUE)$/.test(s)) return true;
  if (/^(false|False|FALSE)$/.test(s)) return false;
  if (/^0o[0-7]+$/.test(s)) return parseInt(s.slice(2), 8);
  if (/^0x[\da-fA-F]+$/.test(s)) return parseInt(s.slice(2), 16);
  if (/^[-+]?(\.\d+|\d+(\.\d*)?)([eE][-+]?\d+)?$/.test(s)) return Number(s);
  if (/^[-+]?\.(inf|Inf|INF)$/.test(s)) return s[0] === '-' ? -Infinity : Infinity;
  if (/^\.(nan|NaN|NAN)$/.test(s)) return NaN;
  return s;
}

// ---- Emitter ----

// Strings that other YAML parsers (1.1) would read as something else are quoted too.
const AMBIGUOUS = /^(y|Y|yes|Yes|YES|n|N|no|No|NO|on|On|ON|off|Off|OFF|[-+]?[\d._:]+|\d{4}-\d\d-\d\d.*)$/;
const CTRL = /[\u0000-\u001f\u007f]/, CTRL_NO_NL = /[\u0000-\u0008\u000b-\u001f\u007f]/;
const plainOk = s => s !== '' && typeof resolveScalar(s) === 'string' && !AMBIGUOUS.test(s) && !CTRL.test(s)
  && /^[^\s\-?:,[\]{}#&*!|>'"%@`]/.test(s) && !/: | #|:$|\s$/.test(s);
const isBlock = v => v && typeof v === 'object' && Object.keys(v).length > 0;
const key = k => plainOk(k) ? k : JSON.stringify(k);

function scalar(v, pad) {
  if (v == null) return 'null';
  if (Array.isArray(v)) return '[]';
  if (typeof v === 'object') return '{}';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : Number.isNaN(v) ? '.nan' : v > 0 ? '.inf' : '-.inf';
  if (typeof v !== 'string') return String(v);
  if (plainOk(v)) return v;
  // Multi-line text becomes a literal block scalar when it can be represented exactly.
  const trail = /\n*$/.exec(v)[0].length, body = v.slice(0, v.length - trail);
  if (v.includes('\n') && trail <= 1 && /^\S/.test(body) && !CTRL_NO_NL.test(v))
    return (trail ? '|' : '|-') + body.split('\n').map(l => '\n' + (l && pad + l)).join('');
  return JSON.stringify(v);
}

function block(v, pad) {
  const out = [];
  if (Array.isArray(v)) for (const x of v) {
    if (isBlock(x)) { const sub = block(x, pad + '  '); sub[0] = pad + '- ' + sub[0].slice(pad.length + 2); out.push(...sub); }
    else out.push(pad + '- ' + scalar(x, pad + '  '));
  } else for (const [k, x] of Object.entries(v)) {
    if (isBlock(x)) out.push(pad + key(k) + ':', ...block(x, pad + '  '));
    else out.push(pad + key(k) + ': ' + scalar(x, pad + '  '));
  }
  return out;
}

/** Convert a JSON value to YAML text. */
export const toYaml = v => (isBlock(v) ? block(v, '').join('\n') : scalar(v, '  ')) + '\n';

// ---- Parser ----

const ESC = { 0: 0, a: 7, b: 8, t: 9, n: 10, v: 11, f: 12, r: 13, e: 27, ' ': 32, '"': 34, '/': 47, '\\': 92, N: 0x85, _: 0xa0, L: 0x2028, P: 0x2029 };
const isSeq = s => /^-(\s|$)/.test(s);
const blank = l => l.s.trim() === '' || l.s[0] === '#';
const NEED_MORE = {};

// Parse a quoted scalar at the start of t. Returns [string, index after the closing quote].
function quoted(t, no) {
  const q = t[0]; let out = '', j = 1;
  for (;;) {
    if (j >= t.length) fail(no, 'Unterminated quoted string (multi-line quoted strings are not supported)');
    const c = t[j];
    if (c === q) { if (q === "'" && t[j + 1] === "'") { out += "'"; j += 2; continue; } return [out, j + 1]; }
    if (c === '\\' && q === '"') {
      const e = t[j + 1], len = { x: 2, u: 4, U: 8 }[e];
      if (len) {
        const hx = t.slice(j + 2, j + 2 + len);
        if (!new RegExp(`^[0-9a-fA-F]{${len}}$`).test(hx)) fail(no, 'Invalid escape \\' + e + hx);
        out += String.fromCodePoint(parseInt(hx, 16)); j += 2 + len; continue;
      }
      if (!(e in ESC)) fail(no, `Invalid escape \\${e ?? ''}`);
      out += String.fromCharCode(ESC[e]); j += 2; continue;
    }
    out += c; j++;
  }
}

function unsupported(t, no) {
  const what = { '&': 'Anchors (&)', '*': 'Aliases (*)', '!': 'Tags (!)' }[t[0]];
  if (what) fail(no, what + ' are not supported');
  if (/^\?(\s|$)/.test(t)) fail(no, 'Complex keys (?) are not supported');
}

const tail = (t, j, no) => { const r = t.slice(j).trim(); if (r && r[0] !== '#') fail(no, 'Unexpected text after value: ' + r); };

// Parse a flow collection at the start of t. Throws NEED_MORE if t ends before it is closed.
function flow(t, no) {
  let j = 0;
  const ws = () => { while (j < t.length && /\s/.test(t[j])) j++; if (j >= t.length) throw NEED_MORE; };
  const item = asKey => {
    ws();
    const c = t[j];
    if (c === '[' || c === '{') {
      const close = c === '[' ? ']' : '}', out = c === '[' ? [] : {};
      for (j++; ;) {
        ws();
        if (t[j] === close) { j++; return out; }
        if (c === '[') out.push(item(false));
        else {
          const k = item(true);
          if (typeof k !== 'string') fail(no, 'Flow mapping keys must be scalars');
          ws();
          let v = null;
          if (t[j] === ':') { j++; ws(); v = t[j] === ',' || t[j] === '}' ? null : item(false); }
          setKey(out, k, v);
        }
        ws();
        if (t[j] === ',') { j++; continue; }
        if (t[j] !== close) fail(no, `Expected ',' or '${close}' in flow collection`);
      }
    }
    if (c === '"' || c === "'") { const [s, e] = quoted(t.slice(j), no); j += e; return s; }
    unsupported(t.slice(j), no);
    let e = j;
    while (e < t.length && !',[]{}'.includes(t[e]) && !(t[e] === ':' && /^[\s,\]}]?$/.test(t[e + 1] ?? ''))) e++;
    const s = t.slice(j, e).trim(); j = e;
    return asKey ? s : resolveScalar(s);
  };
  const v = item(false);
  return [v, j];
}

/** Parse YAML text (the subset described above) into a JSON value. Errors name the line. */
export function parseYaml(text) {
  const raw = text.replace(/^﻿/, '').split(/\r?\n/);
  if (raw[raw.length - 1] === '') raw.pop();
  const L = raw.map((r, k) => { const ind = /^ */.exec(r)[0].length; return { no: k + 1, ind, s: r.slice(ind), raw: r }; });
  let n = L.length, i = 0;
  // Directives and document markers at column 0.
  const first = L.findIndex(l => !blank(l));
  if (first >= 0) {
    if (L[first].raw[0] === '%') fail(L[first].no, 'Directives (%YAML, %TAG) are not supported');
    if (/^---(\s|$)/.test(L[first].raw)) {
      const rest = L[first].raw.slice(3).trim();
      if (rest && rest[0] !== '#') fail(L[first].no, 'Content on the --- line is not supported; start it on the next line');
      L[first] = { ...L[first], s: '' };
    }
    for (let k = first + 1; k < n; k++) {
      if (/^---(\s|$)/.test(L[k].raw)) fail(L[k].no, 'Multiple documents are not supported');
      if (/^\.\.\.(\s|$)/.test(L[k].raw)) {
        const more = L.slice(k + 1).find(l => !blank(l));
        if (more) fail(more.no, 'Multiple documents are not supported');
        n = k;
      }
    }
  }

  const next = () => {
    while (i < n && blank(L[i])) i++;
    if (i < n && L[i].s[0] === '\t') fail(L[i].no, 'Tabs are not allowed for indentation');
    return i < n ? L[i] : null;
  };

  function splitKey(s, no) {
    if (s[0] === '"' || s[0] === "'") {
      const [k, e] = quoted(s, no), r = s.slice(e).trimStart();
      return /^:(\s|$)/.test(r) ? [k, r.slice(1)] : null;
    }
    if (s[0] === '[' || s[0] === '{') return null;
    unsupported(s, no);
    const m = /:(\s|$)/.exec(s);
    if (!m) return null;
    const k = s.slice(0, m.index).trimEnd();
    return /(^|\s)#/.test(k) ? null : [k, s.slice(m.index + 1)];
  }

  function fold(ls) {
    const more = l => /^\s/.test(l);
    return ls.reduce((out, l, k) => {
      if (!k) return l;
      const p = ls[k - 1];
      if (l !== '' && p !== '' && !more(l) && !more(p)) return out + ' ' + l;
      // The first line break before a run of empty lines between normal lines is dropped.
      if (l === '' && p !== '' && !more(p)) return out + (more(ls.slice(k).find(x => x !== '') ?? ' ') ? '\n' : '');
      return out + '\n' + l;
    }, '');
  }

  function blockScalar(t, parent, no) {
    const m = /^([|>])([-+]?)([1-9]?)([-+]?)\s*(#.*)?$/.exec(t);
    if (!m) fail(no, 'Invalid block scalar header: ' + t);
    const chomp = m[2] || m[4];
    i++;
    let ci = m[3] ? Math.max(parent, 0) + Number(m[3]) : 0;
    if (!ci) { const f = L.slice(i, n).find(l => l.raw.trim() !== ''); ci = f && f.ind > parent ? f.ind : Infinity; }
    const lines = [];
    while (i < n && (L[i].raw.trim() === '' || L[i].ind >= ci)) lines.push(L[i++].raw.slice(ci));
    let end = lines.length;
    while (end && lines[end - 1] === '') end--;
    const body = lines.slice(0, end), keep = '\n'.repeat(lines.length - end);
    const s = m[1] === '|' ? body.join('\n') : fold(body);
    if (chomp === '-') return s;
    if (!body.length) return chomp === '+' ? keep : '';
    return s + '\n' + (chomp === '+' ? keep : '');
  }

  function flowValue(t, no) {
    for (;;) {
      try { const [v, e] = flow(t, no); tail(t, e, no); i++; return v; } catch (x) {
        if (x !== NEED_MORE) throw x;
        if (++i >= n) fail(no, 'Unterminated flow collection');
        if (!blank(L[i])) t += ' ' + L[i].s.replace(/\s+#[^'"]*$/, '');
      }
    }
  }

  // The value after "key:" or "- " on line i. parent: indentation of the owning collection.
  function value(rest, parent, no, inMap) {
    const t = rest.trim();
    if (t === '' || t[0] === '#') {
      i++;
      const l = next();
      if (l && l.ind > parent) return node(l.ind, parent);
      if (l && inMap && l.ind === parent && isSeq(l.s)) return seq(parent);
      return null;
    }
    unsupported(t, no);
    if (t[0] === '|' || t[0] === '>') return blockScalar(t, parent, no);
    if (t[0] === '[' || t[0] === '{') return flowValue(t, no);
    if (t[0] === '"' || t[0] === "'") { const [s, e] = quoted(t, no); tail(t, e, no); i++; return s; }
    i++;
    return resolveScalar(t.replace(/\s+#.*$/, ''));
  }

  function node(ind, parent) {
    const l = L[i];
    if (isSeq(l.s)) return seq(ind);
    if (splitKey(l.s, l.no)) return map(ind);
    return value(l.s, parent, l.no, false);
  }

  const noDeeper = ind => { const l = next(); if (l && l.ind > ind) fail(l.no, 'Unexpected indentation'); };

  function map(ind) {
    const o = {};
    for (let l; (l = next()) && l.ind === ind;) {
      const kv = splitKey(l.s, l.no);
      if (!kv) fail(l.no, isSeq(l.s) ? 'Unexpected sequence item inside a mapping' : 'Expected "key: value"');
      if (Object.hasOwn(o, kv[0])) fail(l.no, `Duplicate key "${kv[0]}"`);
      setKey(o, kv[0], value(kv[1], ind, l.no, true));
    }
    noDeeper(ind);
    return o;
  }

  function seq(ind) {
    const a = [];
    for (let l; (l = next()) && l.ind === ind && isSeq(l.s);) {
      const rest = l.s.slice(1), t = rest.trim();
      if (t && t[0] !== '#' && (isSeq(t) || splitKey(t, l.no))) {
        // Compact nested collection: treat the item's content as if it started a new line at its column.
        const col = ind + 1 + rest.length - rest.trimStart().length;
        L[i] = { ...l, ind: col, s: t };
        a.push(node(col, ind));
      } else a.push(value(rest, ind, l.no, false));
    }
    noDeeper(ind);
    return a;
  }

  const l = next();
  if (!l) return null;
  const v = node(l.ind, -1);
  const r = next();
  if (r) fail(r.no, 'Unexpected content (multi-line plain scalars are not supported)');
  return v;
}

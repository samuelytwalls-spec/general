// JSON parsing with line/column errors, formatting, paths and a small query language. Pure functions, no DOM.

/** 1-based line and column of offset pos in text. */
export function lineCol(text, pos) {
  const before = text.slice(0, pos).split('\n');
  return { line: before.length, column: before[before.length - 1].length + 1 };
}

// Find the first syntax error in invalid JSON: returns { pos, message }. Used only after JSON.parse fails,
// because engine error messages do not always include a position.
function findError(s) {
  let i = 0;
  const fail = (m, p = i) => { throw { pos: p, message: m }; };
  const ws = () => { while (' \t\n\r'.includes(s[i]) && i < s.length) i++; };
  const unexpected = () => fail(i >= s.length ? 'Unexpected end of input' : `Unexpected character ${JSON.stringify(s[i])}`);
  const str = () => {
    i++;
    for (;;) {
      if (i >= s.length) fail('Unterminated string');
      const c = s[i];
      if (c === '"') { i++; return; }
      if (c < ' ') fail('Control character in string (escape it, e.g. \\n)');
      if (c === '\\') {
        const e = s[i + 1];
        if (e === 'u') { if (!/^[0-9a-fA-F]{4}$/.test(s.slice(i + 2, i + 6))) fail('Invalid \\u escape'); i += 6; continue; }
        if (!'"\\/bfnrt'.includes(e)) fail('Invalid escape sequence', i);
        i += 2; continue;
      }
      i++;
    }
  };
  const value = () => {
    ws();
    const c = s[i];
    if (c === '{') {
      i++; ws();
      if (s[i] === '}') { i++; return; }
      for (;;) {
        ws(); if (s[i] !== '"') fail(s[i] === '}' ? 'Trailing comma' : 'Expected a double-quoted property name');
        str(); ws();
        if (s[i] !== ':') fail("Expected ':' after property name");
        i++; value(); ws();
        if (s[i] === ',') { i++; continue; }
        if (s[i] === '}') { i++; return; }
        fail(i >= s.length ? 'Unexpected end of input' : "Expected ',' or '}'");
      }
    }
    if (c === '[') {
      i++; ws();
      if (s[i] === ']') { i++; return; }
      for (;;) {
        ws(); if (s[i] === ']') fail('Trailing comma');
        value(); ws();
        if (s[i] === ',') { i++; continue; }
        if (s[i] === ']') { i++; return; }
        fail(i >= s.length ? 'Unexpected end of input' : "Expected ',' or ']'");
      }
    }
    if (c === '"') return str();
    const lit = /true|false|null|-?(0|[1-9]\d*)(\.\d+)?([eE][-+]?\d+)?/y;
    lit.lastIndex = i;
    const m = lit.exec(s);
    if (m) { i += m[0].length; if (/[\w.]/.test(s[i] || '')) unexpected(); return; }
    if (c === "'") fail('Strings must use double quotes');
    unexpected();
  };
  try { value(); ws(); if (i < s.length) fail('Unexpected data after the JSON value'); } catch (e) { if ('pos' in e) return e; throw e; }
  return { pos: 0, message: 'Invalid JSON' };
}

/** JSON.parse that reports errors as "Line L, column C: message". */
export function parseJson(text) {
  try { return JSON.parse(text); } catch {
    if (!text.trim()) throw new Error('Empty input');
    const e = findError(text), { line, column } = lineCol(text, e.pos);
    const err = new Error(`Line ${line}, column ${column}: ${e.message}`);
    Object.assign(err, { line, column, pos: e.pos });
    throw err;
  }
}

/** Recursively sort object keys. */
export const sortKeys = v => Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object'
  ? Object.keys(v).sort().reduce((o, k) => setKey(o, k, sortKeys(v[k])), {}) : v;
const setKey = (o, k, v) => { if (k === '__proto__') Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true }); else o[k] = v; return o; };

/** Format JSON text. indent: '2' | '4' | 'tab'; minify: single line; sort: sort keys. */
export function formatJson(text, { indent = '2', minify = false, sort = false } = {}) {
  let v = parseJson(text);
  if (sort) v = sortKeys(v);
  return JSON.stringify(v, null, minify ? 0 : indent === 'tab' ? '\t' : Number(indent));
}

const IDENT = /^[A-Za-z_$][\w$]*$/;
/** Path string for an array of keys/indexes, e.g. $.a.b[0] or $["key with space"]. */
export const pathToString = parts => '$' + parts.map(p => typeof p === 'number' ? `[${p}]` : IDENT.test(p) ? '.' + p : `[${JSON.stringify(p)}]`).join('');

/** Parse a query path into steps: {key}, {index}, {wild: true}, each optionally {deep: true} for recursive descent. */
export function parsePath(path) {
  const s = path.trim().replace(/^\$/, ''), steps = [];
  let i = 0, deep = false;
  const bad = m => { throw new Error(`Path error at character ${i + 1}: ${m}`); };
  while (i < s.length) {
    const c = s[i];
    if (s.startsWith('..', i)) { deep = true; i += 2; }
    else if (c === '.') { i++; }
    if (s[i] === '[') {
      const m = /^\[\s*(?:(\*)|(-?\d+)|"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')\s*\]/.exec(s.slice(i));
      if (!m) bad('expected [index], [*] or ["key"]');
      steps.push(m[1] ? { wild: true, deep } : m[2] !== undefined ? { index: Number(m[2]), deep }
        : { key: m[3] !== undefined ? JSON.parse('"' + m[3] + '"') : m[4].replace(/\\(.)/g, '$1'), deep });
      i += m[0].length;
    } else {
      const m = /^(\*|[^.[\]\s]+)/.exec(s.slice(i));
      if (!m) bad(i >= s.length ? 'path ends with a dot' : `unexpected ${JSON.stringify(s[i])}`);
      steps.push(m[1] === '*' ? { wild: true, deep } : { key: m[1], deep });
      i += m[0].length;
    }
    deep = false;
  }
  return steps;
}

const children = v => Array.isArray(v) ? v.map((x, i) => [i, x]) : v && typeof v === 'object' ? Object.entries(v) : [];

/** Evaluate a path against a value. Returns [{ path, value }] for every match. */
export function queryJson(root, path) {
  let cur = [{ parts: [], value: root }];
  for (const st of parsePath(path)) {
    const next = [];
    const visit = (n) => {
      const { value: v, parts } = n;
      if (st.wild) for (const [k, x] of children(v)) next.push({ parts: [...parts, k], value: x });
      else if (st.index !== undefined) {
        if (Array.isArray(v)) { const i = st.index < 0 ? v.length + st.index : st.index; if (i >= 0 && i < v.length) next.push({ parts: [...parts, i], value: v[i] }); }
      } else if (v && typeof v === 'object' && !Array.isArray(v) && Object.hasOwn(v, st.key)) next.push({ parts: [...parts, st.key], value: v[st.key] });
      if (st.deep) for (const [k, x] of children(v)) visit({ parts: [...parts, k], value: x });
    };
    cur.forEach(visit);
    cur = next;
  }
  return cur.map(n => ({ path: pathToString(n.parts), value: n.value }));
}

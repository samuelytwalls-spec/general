// CSV parsing (RFC 4180), delimiter detection, profiling and conversions. Pure functions, no DOM.

export const DELIMITERS = [',', ';', '\t', '|'];
const NL = '\n', CR = '\r';

// Assign a property, treating '__proto__' as an ordinary key.
export const setKey = (o, k, v) => { if (k === '__proto__') Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true }); else o[k] = v; return o; };

/** Parse CSV text into an array of rows (arrays of strings). Handles quotes, "" escapes, newlines in quotes, CRLF and a BOM. */
export function parseCsv(text, { delimiter } = {}) {
  const s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const d = delimiter || detectDelimiter(s);
  const rows = [];
  let row = [], cell = '', i = 0, line = 1;
  const endCell = () => { row.push(cell); cell = ''; };
  const endRow = () => { endCell(); rows.push(row); row = []; };
  while (i < s.length) {
    const c = s[i];
    if (c === '"' && cell === '') {
      const start = line;
      i++;
      for (;;) {
        if (i >= s.length) throw new Error(`Unterminated quoted field starting on line ${start}`);
        if (s[i] === '"') { if (s[i + 1] === '"') { cell += '"'; i += 2; continue; } i++; break; }
        if (s[i] === NL) line++;
        cell += s[i++];
      }
      // Text after a closing quote (not RFC 4180) is kept as part of the cell.
      while (i < s.length && s[i] !== d && s[i] !== NL && s[i] !== CR) cell += s[i++];
    } else if (c === d) { endCell(); i++; }
    else if (c === NL || c === CR) { endRow(); line++; i += c === CR && s[i + 1] === NL ? 2 : 1; }
    else { cell += c; i++; }
  }
  if (cell !== '' || row.length) endRow();
  return rows;
}

// Count delimiter characters outside quotes on each of the first lines.
function counts(s, d, maxLines = 20) {
  const out = []; let n = 0, q = false;
  for (let i = 0; i < s.length && out.length < maxLines; i++) {
    const c = s[i];
    if (c === '"') q = !q;
    else if (!q && c === d) n++;
    else if (!q && (c === NL || c === CR)) { if (c === CR && s[i + 1] === NL) i++; out.push(n); n = 0; }
  }
  if (n && out.length < maxLines) out.push(n);
  return out.filter((x, i, a) => x || i < a.length - 1);
}

/** Pick the delimiter (, ; tab |) that splits the first lines most consistently. */
export function detectDelimiter(text) {
  let best = ',', bestScore = 0;
  for (const d of DELIMITERS) {
    const c = counts(text, d);
    if (!c.length || !c[0]) continue;
    const consistent = c.filter(x => x === c[0]).length / c.length;
    const score = consistent * 10 + Math.min(c[0], 9);
    if (score > bestScore) { best = d; bestScore = score; }
  }
  return best;
}

const quoteCell = (v, d) => {
  const s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
  return s.includes(d) || /["\r\n]/.test(s) || /^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
/** Serialize rows to CSV, quoting cells that need it. */
export const toCsv = (rows, { delimiter = ',', eol = NL } = {}) => rows.map(r => r.map(c => quoteCell(c, delimiter)).join(delimiter)).join(eol);

const INT = /^[-+]?\d+$/, NUM = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/, BOOL = /^(true|false)$/i;
const DATE = /^(\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?|\d{1,2}[/.]\d{1,2}[/.]\d{4})$/;
const isDate = v => DATE.test(v) && (!/^\d{4}/.test(v) || (d => !isNaN(d) && d.toISOString().slice(0, 10) === v.slice(0, 10))(new Date(v.slice(0, 10))));

/** Infer the type of a column from its non-empty values: integer, number, boolean, date or text. */
export function inferType(values) {
  const v = values.filter(x => x.trim() !== '').map(x => x.trim());
  if (!v.length) return 'text';
  if (v.every(x => INT.test(x))) return 'integer';
  if (v.every(x => NUM.test(x))) return 'number';
  if (v.every(x => BOOL.test(x))) return 'boolean';
  if (v.every(isDate)) return 'date';
  return 'text';
}

/** Per-column profile: name, type, empty count, distinct non-empty values and min/max/mean for numeric columns. */
export function profile(rows, { header = true } = {}) {
  const width = Math.max(0, ...rows.map(r => r.length));
  const body = header ? rows.slice(1) : rows;
  return Array.from({ length: width }, (_, j) => {
    const vals = body.map(r => r[j] ?? '');
    const type = inferType(vals);
    const p = { name: header ? rows[0]?.[j] ?? '' : 'Column ' + (j + 1), type, empty: vals.filter(v => v.trim() === '').length, unique: new Set(vals.filter(v => v.trim() !== '')).size };
    if (type === 'integer' || type === 'number') {
      const nums = vals.filter(v => v.trim() !== '').map(Number);
      p.min = Math.min(...nums); p.max = Math.max(...nums); p.mean = nums.reduce((a, b) => a + b, 0) / nums.length;
    }
    return p;
  });
}

/** Convert a cell to a JSON value: numbers (without leading zeros), booleans and empty as null. */
export function inferValue(s) {
  const t = s.trim();
  if (t === '') return null;
  if (NUM.test(t) && !/^[-+]?0\d/.test(t)) return Number(t);
  if (BOOL.test(t)) return t.toLowerCase() === 'true';
  return s;
}

/** CSV text to an array of objects (header) or arrays. */
export function csvToJson(text, { header = true, infer = true, delimiter } = {}) {
  const rows = parseCsv(text, { delimiter });
  const conv = infer ? inferValue : x => x;
  if (!header) return rows.map(r => r.map(conv));
  const [head = [], ...body] = rows;
  return body.map(r => head.reduce((o, k, j) => setKey(o, k, j < r.length ? conv(r[j]) : null), {}));
}

/** JSON (array of objects, array of arrays, array of scalars or one object) to CSV text. */
export function jsonToCsv(data, { delimiter = ',', header = true } = {}) {
  const arr = Array.isArray(data) ? data : data && typeof data === 'object' ? [data] : null;
  if (!arr) throw new Error('Expected a JSON array or object');
  if (arr.every(Array.isArray)) return toCsv(arr, { delimiter });
  if (arr.every(x => x && typeof x === 'object')) {
    const keys = [...new Set(arr.flatMap(Object.keys))];
    return toCsv([...(header ? [keys] : []), ...arr.map(o => keys.map(k => Object.hasOwn(o, k) ? o[k] : ''))], { delimiter });
  }
  return toCsv(arr.map(x => [x]), { delimiter });
}

/** Clean rows: trim cells, drop empty rows, dedupe body rows (first row kept as header), remove column indexes. */
export function cleanRows(rows, { trim = true, removeEmpty = true, dedupe = true, drop = [] } = {}) {
  const gone = new Set(drop), seen = new Set();
  let out = rows.map(r => r.filter((_, j) => !gone.has(j)).map(c => trim ? c.trim() : c));
  if (removeEmpty) out = out.filter(r => r.some(c => c.trim() !== ''));
  if (dedupe) out = out.filter((r, i) => { const k = JSON.stringify(r); if (i && seen.has(k)) return false; seen.add(k); return true; });
  return out;
}

const pad = (rows) => { const w = Math.max(0, ...rows.map(r => r.length)); return rows.map(r => Array.from({ length: w }, (_, j) => r[j] ?? '')); };

/** Rows (first = header) to a Markdown table. align: none | left | center | right | auto (numeric columns right). */
export function toMarkdown(rows, { align = 'none' } = {}) {
  const t = pad(rows);
  if (!t.length) return '';
  const esc = c => c.replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
  const marks = t[0].map((_, j) => {
    const a = align === 'auto' ? (t.length > 1 && ['integer', 'number'].includes(inferType(t.slice(1).map(r => r[j]))) ? 'right' : 'none') : align;
    return { none: '---', left: ':---', center: ':---:', right: '---:' }[a];
  });
  const line = r => '| ' + r.join(' | ') + ' |';
  return [line(t[0].map(esc)), line(marks), ...t.slice(1).map(r => line(r.map(esc)))].join(NL);
}

const escHtml = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/** Rows (first = header) to an HTML table with escaped cells. */
export function toHtmlTable(rows) {
  const t = pad(rows);
  if (!t.length) return '';
  const tr = (r, tag) => '    <tr>' + r.map(c => `<${tag}>${escHtml(c)}</${tag}>`).join('') + '</tr>';
  return ['<table>', '  <thead>', tr(t[0], 'th'), '  </thead>', '  <tbody>', ...t.slice(1).map(r => tr(r, 'td')), '  </tbody>', '</table>'].join(NL);
}

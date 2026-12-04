// Myers O(ND) diff over arrays, with line and word helpers, unified output and side-by-side pairing.

/**
 * Diff arrays a and b comparing keys ka/kb (defaults to the values). Returns ops in order:
 * { op: '=' | '-' | '+', a?: index in a, b?: index in b }.
 */
export function diffArrays(a, b, ka = a, kb = b) {
  // Trim the common prefix and suffix; Myers only runs on the middle.
  let start = 0;
  while (start < a.length && start < b.length && ka[start] === kb[start]) start++;
  let endA = a.length, endB = b.length;
  while (endA > start && endB > start && ka[endA - 1] === kb[endB - 1]) { endA--; endB--; }
  const N = endA - start, M = endB - start, MAX = N + M, off = MAX + 1;
  const mid = [];
  if (N === 0) for (let j = 0; j < M; j++) mid.push({ op: '+', b: start + j });
  else if (M === 0) for (let i = 0; i < N; i++) mid.push({ op: '-', a: start + i });
  else {
    const v = new Int32Array(2 * MAX + 3);
    const trace = [];
    let found = false;
    for (let d = 0; d <= MAX && !found; d++) {
      trace.push(v.slice(off - d - 1, off + d + 2));
      for (let k = -d; k <= d; k += 2) {
        let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1;
        let y = x - k;
        while (x < N && y < M && ka[start + x] === kb[start + y]) { x++; y++; }
        v[off + k] = x;
        if (x >= N && y >= M) { found = true; break; }
      }
    }
    // Backtrack through the saved V arrays (trace[d] holds V before step d, indexed from k = -d - 1).
    let x = N, y = M;
    for (let d = trace.length - 1; d > 0; d--) {
      const vd = trace[d], at = k => vd[k + d + 1];
      const k = x - y;
      const prevK = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1;
      const prevX = at(prevK), prevY = prevX - prevK;
      while (x > prevX && y > prevY) { mid.push({ op: '=', a: start + --x, b: start + --y }); }
      if (prevK === k + 1) mid.push({ op: '+', b: start + --y });
      else mid.push({ op: '-', a: start + --x });
    }
    while (x > 0 && y > 0) mid.push({ op: '=', a: start + --x, b: start + --y });
    mid.reverse();
  }
  const ops = [];
  for (let i = 0; i < start; i++) ops.push({ op: '=', a: i, b: i });
  ops.push(...mid);
  for (let i = 0; i < a.length - endA; i++) ops.push({ op: '=', a: endA + i, b: endB + i });
  return ops;
}

const normalizer = ({ ignoreWhitespace = false, ignoreCase = false } = {}) => s => {
  if (ignoreWhitespace) s = s.replace(/\s+/g, ' ').trim();
  if (ignoreCase) s = s.toLowerCase();
  return s;
};

export const splitLines = text => text === '' ? [] : text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n');

/** Line diff. Returns { a: lines, b: lines, ops } with ops as from diffArrays. */
export function diffLines(textA, textB, opts) {
  const a = splitLines(textA), b = splitLines(textB), n = normalizer(opts);
  return { a, b, ops: diffArrays(a, b, a.map(n), b.map(n)) };
}

/** Split text into words, whitespace runs and single punctuation characters. */
export const tokenizeWords = text => text.match(/[\p{L}\p{N}_]+|\s+|[^\p{L}\p{N}_\s]/gu) || [];

/** Word diff of two strings: [{ op: '=' | '-' | '+', text }], adjacent same-op tokens merged. */
export function diffWords(textA, textB, opts) {
  const a = tokenizeWords(textA), b = tokenizeWords(textB), n = normalizer(opts);
  // Whitespace tokens compare equal to each other when ignoring whitespace.
  const key = t => /^\s+$/.test(t) && opts?.ignoreWhitespace ? ' ' : n(t);
  const out = [];
  for (const o of diffArrays(a, b, a.map(key), b.map(key))) {
    const text = o.op === '+' ? b[o.b] : a[o.a];
    const last = out.at(-1);
    if (last && last.op === o.op) last.text += text; else out.push({ op: o.op, text });
  }
  return out;
}

/** Unified diff text with `context` lines around each change. */
export function unifiedDiff({ a, b, ops }, { context = 3, nameA = 'original', nameB = 'changed' } = {}) {
  const changes = ops.map((o, i) => o.op !== '=' ? i : -1).filter(i => i >= 0);
  if (!changes.length) return '';
  const hunks = [];
  let cur = null;
  for (const i of changes) {
    if (cur && i - cur.end <= context * 2) cur.end = i + 1;
    else { cur = { start: i, end: i + 1 }; hunks.push(cur); }
  }
  const lines = [`--- ${nameA}`, `+++ ${nameB}`];
  for (const hk of hunks) {
    const s = Math.max(0, hk.start - context), e = Math.min(ops.length, hk.end + context);
    const slice = ops.slice(s, e);
    // Line numbers of the first line on each side (1-based); for an empty side use the preceding line.
    const firstA = slice.find(o => o.a !== undefined)?.a, firstB = slice.find(o => o.b !== undefined)?.b;
    const countA = slice.filter(o => o.op !== '+').length, countB = slice.filter(o => o.op !== '-').length;
    const before = ops.slice(0, s);
    const startA = countA ? firstA + 1 : before.filter(o => o.op !== '+').length;
    const startB = countB ? firstB + 1 : before.filter(o => o.op !== '-').length;
    lines.push(`@@ -${startA},${countA} +${startB},${countB} @@`);
    for (const o of slice) lines.push(o.op === '=' ? ' ' + a[o.a] : o.op === '-' ? '-' + a[o.a] : '+' + b[o.b]);
  }
  return lines.join('\n');
}

/**
 * Pair ops into side-by-side rows: { type: 'same' | 'change' | 'del' | 'add', left?: { n, text }, right?: { n, text } }.
 * A run of deletions followed by insertions is paired row by row as changes.
 */
export function sideBySide({ a, b, ops }) {
  const rows = [];
  for (let i = 0; i < ops.length;) {
    if (ops[i].op === '=') { rows.push({ type: 'same', left: { n: ops[i].a + 1, text: a[ops[i].a] }, right: { n: ops[i].b + 1, text: b[ops[i].b] } }); i++; continue; }
    const dels = [], adds = [];
    while (i < ops.length && ops[i].op === '-') dels.push(ops[i++]);
    while (i < ops.length && ops[i].op === '+') adds.push(ops[i++]);
    for (let j = 0; j < Math.max(dels.length, adds.length); j++) {
      const d = dels[j], ad = adds[j];
      rows.push({
        type: d && ad ? 'change' : d ? 'del' : 'add',
        left: d ? { n: d.a + 1, text: a[d.a] } : null, right: ad ? { n: ad.b + 1, text: b[ad.b] } : null,
      });
    }
  }
  return rows;
}

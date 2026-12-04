// SQL formatter and minifier. Tokenizer-based and dialect-agnostic; it never changes strings, identifiers or comments.

const KEYWORDS = new Set(('select from where and or not in is null like ilike between exists as on using join inner left right full outer cross natural '
  + 'group by order having limit offset fetch first next rows only union all intersect except distinct insert into values update set delete '
  + 'create table view index drop alter add column primary key foreign references default unique check constraint if replace temporary temp '
  + 'with recursive case when then else end asc desc nulls returning lateral window over partition filter true false any some cast '
  + 'begin commit rollback transaction grant revoke truncate database schema conflict do nothing merge matched collate escape interval').split(' '));

// Clause keywords start a new line at the current level; their content goes on following lines one step deeper.
const CLAUSES = new Set(['SELECT', 'SELECT DISTINCT', 'FROM', 'WHERE', 'GROUP BY', 'ORDER BY', 'HAVING', 'LIMIT', 'OFFSET', 'FETCH', 'UNION', 'UNION ALL',
  'INTERSECT', 'EXCEPT', 'INSERT INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE FROM', 'WITH', 'WITH RECURSIVE', 'RETURNING', 'WINDOW', 'ON CONFLICT']);
const JOINS = new Set(['JOIN', 'INNER JOIN', 'LEFT JOIN', 'RIGHT JOIN', 'FULL JOIN', 'CROSS JOIN', 'LEFT OUTER JOIN', 'RIGHT OUTER JOIN', 'FULL OUTER JOIN', 'NATURAL JOIN']);
const MULTI = [['UNION', 'ALL'], ['GROUP', 'BY'], ['ORDER', 'BY'], ['PARTITION', 'BY'], ['INSERT', 'INTO'], ['DELETE', 'FROM'], ['SELECT', 'DISTINCT'], ['WITH', 'RECURSIVE'], ['ON', 'CONFLICT'],
  ['LEFT', 'OUTER', 'JOIN'], ['RIGHT', 'OUTER', 'JOIN'], ['FULL', 'OUTER', 'JOIN'], ['INNER', 'JOIN'], ['LEFT', 'JOIN'], ['RIGHT', 'JOIN'], ['FULL', 'JOIN'], ['CROSS', 'JOIN'], ['NATURAL', 'JOIN']];
// Keywords that keep a space before "(" (any other word directly before "(" is treated as a function call).
const SPACE_BEFORE_PAREN = new Set(['IN', 'VALUES', 'AS', 'ON', 'AND', 'OR', 'NOT', 'EXISTS', 'FROM', 'JOIN', 'WHERE', 'USING', 'INTO', 'SELECT', 'THEN', 'ELSE', 'WHEN',
  'OVER', 'ALL', 'ANY', 'SOME', 'TABLE', 'BETWEEN', 'IS', 'LIKE', 'RETURNING', 'WITH', 'UNION', 'UNION ALL', 'EXCEPT', 'INTERSECT']);

const TYPES = ['ws', 'comment', 'string', 'ident', 'number', 'op', 'word', 'punct'];
const TOKEN = /(\s+)|(--[^\n]*|#[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|('(?:[^']|'')*'?|\$\$[\s\S]*?(?:\$\$|$))|("(?:[^"]|"")*"?|`(?:[^`]|``)*`?|\[[^\]]*\]?)|(\d+(?:\.\d*)?(?:[eE][-+]?\d+)?|\.\d+(?:[eE][-+]?\d+)?)|(::|[<>=!|&+\-*/%^~]+)|([A-Za-z_À-￿][\w$À-￿]*|[@:$?][\w$]*)|([(),;.])/y;

/** Split SQL into tokens { type, text } covering the whole input (joining the texts gives the input back). */
export function tokenizeSql(sql) {
  const tokens = [];
  for (let pos = 0; pos < sql.length;) {
    TOKEN.lastIndex = pos;
    const m = TOKEN.exec(sql);
    if (!m || !m[0]) { tokens.push({ type: 'punct', text: sql[pos++] }); continue; }
    tokens.push({ type: TYPES[m.slice(1).findIndex(x => x !== undefined)], text: m[0] });
    pos = TOKEN.lastIndex;
  }
  return tokens;
}

// Significant tokens (whitespace dropped, recorded as wsAfter) with multi-word keywords merged.
function significant(sql, upper) {
  const toks = [];
  for (const t of tokenizeSql(sql)) {
    if (t.type === 'ws') { if (toks.length) toks.at(-1).wsAfter = true; continue; }
    toks.push(t.type === 'word' && KEYWORDS.has(t.text.toLowerCase()) ? { type: 'kw', text: t.text, up: t.text.toUpperCase() } : { ...t });
  }
  const out = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    const seq = t.type === 'kw' && MULTI.find(s => s.every((w, j) => toks[i + j]?.type === 'kw' && toks[i + j].up === w));
    if (seq) {
      const parts = toks.slice(i, i + seq.length);
      out.push({ type: 'kw', up: seq.join(' '), text: parts.map(p => p.text).join(' '), wsAfter: parts.at(-1).wsAfter });
      i += seq.length - 1;
    } else out.push(t);
  }
  if (upper) for (const t of out) if (t.type === 'kw') t.text = t.up;
  return out;
}

/** Pretty-print SQL. indent: string per level; upper: uppercase keywords. */
export function formatSql(sql, { indent = '  ', upper = true } = {}) {
  const toks = significant(sql, upper);
  const lines = [];
  let line = '', lineIndent = 0;
  let level = 0;          // indentation of clause keywords
  let inline = 0;         // open non-subquery parentheses inside the current clause
  let caseDepth = 0, betweenPending = false;
  const stack = [];       // open parentheses
  const flush = () => { if (line.trim()) lines.push(indent.repeat(lineIndent) + line.trim()); line = ''; };
  const newline = n => { flush(); lineIndent = n; };
  let prev = null;
  const append = t => {
    const tight = !line || /[(.]$/.test(line) || /^[,);.]$/.test(t.text) || t.text === '::' || prev?.text === '::'
      || (t.text === '(' && prev && !prev.wsAfter && (prev.type === 'word' || prev.type === 'ident' || (prev.type === 'kw' && !SPACE_BEFORE_PAREN.has(prev.up))));
    line += (tight ? '' : ' ') + t.text;
  };
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i], up = t.type === 'kw' ? t.up : null;
    if (t.type === 'comment') {
      append(t);
      if (/^(--|#)/.test(t.text)) newline(lineIndent);
    } else if (up && CLAUSES.has(up) && inline === 0) {
      newline(level); line = t.text; newline(level + 1);
    } else if (up && JOINS.has(up) && inline === 0) {
      newline(level + 1); line = t.text;
    } else if ((up === 'AND' || up === 'OR') && inline === 0 && caseDepth === 0 && !(up === 'AND' && betweenPending)) {
      newline(level + 1); line = t.text;
    } else if (t.text === '(') {
      const next = toks[i + 1];
      const sub = next?.type === 'kw' && /^(SELECT|WITH)/.test(next.up);
      append(t);
      stack.push({ sub, level, inline, openIndent: lineIndent });
      if (sub) { level = lineIndent + 1; inline = 0; newline(level); } else inline++;
    } else if (t.text === ')') {
      const open = stack.pop();
      if (open?.sub) { level = open.level; inline = open.inline; newline(open.openIndent); line = ')'; }
      else { inline = Math.max(0, inline - 1); append(t); }
    } else if (t.text === ',') {
      append(t);
      if (inline === 0 && caseDepth === 0) newline(level + 1);
    } else if (t.text === ';') {
      append(t); flush(); lines.push('');
      level = 0; inline = 0; caseDepth = 0; stack.length = 0; lineIndent = 0;
    } else {
      if (up === 'AND') betweenPending = false;
      if (up === 'BETWEEN') betweenPending = true;
      if (up === 'CASE') caseDepth++;
      if (up === 'END' && caseDepth) caseDepth--;
      append(t);
    }
    if (up === 'AND' && betweenPending) betweenPending = false;
    prev = t;
  }
  flush();
  while (lines.length && lines.at(-1) === '') lines.pop();
  return lines.join('\n');
}

/** Collapse SQL onto one line, dropping comments and unneeded whitespace. */
export function minifySql(sql) {
  let out = '', prev = null;
  for (const t of tokenizeSql(sql)) {
    if (t.type === 'ws' || t.type === 'comment') continue;
    const space = prev && ((/[\w$"'`\]]$/.test(prev.text) && /^[\w$@:?"'`[]/.test(t.text)) || (prev.type === 'op' && t.type === 'op'));
    out += (space ? ' ' : '') + t.text;
    prev = t;
  }
  return out;
}

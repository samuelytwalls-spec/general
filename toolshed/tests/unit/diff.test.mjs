import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffArrays, diffLines, diffWords, unifiedDiff, sideBySide } from '../../tools/lib/diff.js';
import { formatSql, minifySql, tokenizeSql } from '../../tools/lib/sql.js';

// Applying the ops to a must give b, and the number of edits must be minimal (checked against an LCS table).
function check(a, b) {
  const ops = diffArrays(a, b);
  assert.deepEqual(ops.filter(o => o.op !== '-').map(o => o.op === '=' ? a[o.a] : b[o.b]), b);
  assert.deepEqual(ops.filter(o => o.op !== '+').map(o => a[o.a]), a);
  const L = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  assert.equal(ops.filter(o => o.op === '=').length, L[0][0]);
}

test('Myers diff is correct and minimal', () => {
  check([...'ABCABBA'], [...'CBABAC']);
  check([], [...'abc']); check([...'abc'], []); check([...'same'], [...'same']);
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) % 4;
  for (let t = 0; t < 200; t++) check(Array.from({ length: rnd() * 4 }, rnd).map(String), Array.from({ length: rnd() * 4 }, rnd).map(String));
});

test('line diff with ignore options, unified and side by side', () => {
  const d = diffLines('one\ntwo\nthree\n', 'one\n2\nthree\nfour');
  assert.equal(unifiedDiff(d), '--- original\n+++ changed\n@@ -1,3 +1,4 @@\n one\n-two\n+2\n three\n+four');
  assert.deepEqual(sideBySide(d).map(r => r.type), ['same', 'change', 'same', 'add']);
  assert.equal(diffLines('A  b', 'a b', { ignoreWhitespace: true, ignoreCase: true }).ops[0].op, '=');
  assert.equal(unifiedDiff(diffLines('x', 'x')), '');
});

test('word diff', () => {
  assert.deepEqual(diffWords('the quick fox', 'the slow fox'), [{ op: '=', text: 'the ' }, { op: '-', text: 'quick' }, { op: '+', text: 'slow' }, { op: '=', text: ' fox' }]);
});

test('sql format: clauses, joins, subqueries, between and strings', () => {
  assert.equal(formatSql("select a, count(*) as n from t left join u on t.id = u.id where x between 1 and 5 and name = 'a, b' group by a order by n desc;"),
    "SELECT\n  a,\n  count(*) AS n\nFROM\n  t\n  LEFT JOIN u ON t.id = u.id\nWHERE\n  x BETWEEN 1 AND 5\n  AND name = 'a, b'\nGROUP BY\n  a\nORDER BY\n  n DESC;");
  assert.equal(formatSql('select * from (select id from t) s', { indent: '    ' }), 'SELECT\n    *\nFROM\n    (\n        SELECT\n            id\n        FROM\n            t\n    ) s');
  assert.equal(formatSql('select "from" from t', { upper: false }), 'select\n  "from"\nfrom\n  t');
});

test('sql minify and tokenizer keep all text', () => {
  const q = "SELECT a -- comment\n  , b /* c */ FROM t WHERE x = -1 AND s = 'it''s'";
  assert.equal(tokenizeSql(q).map(t => t.text).join(''), q);
  assert.equal(minifySql(q), "SELECT a,b FROM t WHERE x= -1 AND s='it''s'");
  assert.equal(minifySql('a - -1'), 'a- -1');
});

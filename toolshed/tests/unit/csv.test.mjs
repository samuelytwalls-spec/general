import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, detectDelimiter, toCsv, inferType, profile, csvToJson, jsonToCsv, cleanRows, toMarkdown, toHtmlTable } from '../../tools/lib/csv.js';

test('RFC 4180 parsing edge cases', () => {
  assert.deepEqual(parseCsv('a,b\r\n1,2\r\n'), [['a', 'b'], ['1', '2']]);
  assert.deepEqual(parseCsv('﻿a,b\n1,2'), [['a', 'b'], ['1', '2']], 'BOM stripped, no trailing newline');
  assert.deepEqual(parseCsv('"x,y","say ""hi""",z'), [['x,y', 'say "hi"', 'z']]);
  assert.deepEqual(parseCsv('"multi\r\nline",2\n3,4'), [['multi\r\nline', '2'], ['3', '4']]);
  assert.deepEqual(parseCsv('a,,\n,,'), [['a', '', ''], ['', '', '']], 'empty cells kept');
  assert.deepEqual(parseCsv('a\n\nb\n'), [['a'], [''], ['b']], 'blank line is an empty row');
  assert.deepEqual(parseCsv('"",""'), [['', '']]);
  assert.deepEqual(parseCsv('a\rb'), [['a'], ['b']], 'old Mac line endings');
  assert.deepEqual(parseCsv(''), []);
  assert.throws(() => parseCsv('a\n"open,1\n2'), /Unterminated quoted field starting on line 2/);
  assert.deepEqual(parseCsv('a;b', { delimiter: ';' }), [['a', 'b']]);
});

test('delimiter detection ignores delimiters inside quotes', () => {
  assert.equal(detectDelimiter('a,b,c\n1,2,3'), ',');
  assert.equal(detectDelimiter('a;b;c\n1;2,5;3'), ';');
  assert.equal(detectDelimiter('a\tb\n1\t2'), '\t');
  assert.equal(detectDelimiter('a|b|c\n1|2|3'), '|');
  assert.equal(detectDelimiter('"x,y,z";b\n"1,2";3'), ';');
  assert.equal(detectDelimiter('single'), ',');
});

test('toCsv quotes only when needed and round-trips through parseCsv', () => {
  const rows = [['plain', 'with,comma', 'with "quote"', 'line\nbreak', ' padded', ''], ['1', '2', '3', '4', '5', '6']];
  assert.equal(toCsv([['a', 'b,c', 'q"']]), 'a,"b,c","q"""');
  assert.deepEqual(parseCsv(toCsv(rows)), rows);
  assert.deepEqual(parseCsv(toCsv(rows, { delimiter: '\t' }), { delimiter: '\t' }), rows);
  assert.equal(toCsv([[null, 1, { a: 1 }]]), ',1,"{""a"":1}"');
});

test('type inference and column profile', () => {
  assert.equal(inferType(['1', '-2', '', '+3']), 'integer');
  assert.equal(inferType(['1', '2.5', '1e3']), 'number');
  assert.equal(inferType(['true', 'FALSE']), 'boolean');
  assert.equal(inferType(['2024-01-31', '2024-02-29T10:00:00Z', '31/12/2024']), 'date');
  assert.equal(inferType(['2023-02-29']), 'text', 'invalid calendar date');
  assert.equal(inferType(['1', 'x']), 'text');
  assert.equal(inferType(['', ' ']), 'text');
  const p = profile(parseCsv('n,x\n4,a\n,a\n10,b\n1,'));
  assert.deepEqual(p[0], { name: 'n', type: 'integer', empty: 1, unique: 3, min: 1, max: 10, mean: 5 });
  assert.deepEqual(p[1], { name: 'x', type: 'text', empty: 1, unique: 2 });
  assert.equal(profile([['1', '2']], { header: false })[1].name, 'Column 2');
});

test('CSV to JSON and back', () => {
  assert.deepEqual(csvToJson('id,zip,ok,v\n1,007,TRUE,\n2,10,no,x'), [{ id: 1, zip: '007', ok: true, v: null }, { id: 2, zip: 10, ok: 'no', v: 'x' }]);
  assert.deepEqual(csvToJson('a,b\n1', { infer: false }), [{ a: '1', b: null }], 'missing cells become null');
  assert.deepEqual(csvToJson('1,2\n3,4', { header: false }), [[1, 2], [3, 4]]);
  assert.equal(Object.getPrototypeOf(csvToJson('__proto__\n1')[0]), Object.prototype);
  assert.deepEqual(csvToJson('__proto__\n1')[0], JSON.parse('{"__proto__":1}'));
  assert.equal(jsonToCsv([{ a: 1, b: 'x' }, { c: true, a: null }]), 'a,b,c\n1,x,\n,,true');
  assert.equal(jsonToCsv([[1, 'a,b'], [2]]), '1,"a,b"\n2');
  assert.equal(jsonToCsv({ a: 1 }), 'a\n1');
  assert.equal(jsonToCsv([1, 'two']), '1\ntwo');
  assert.throws(() => jsonToCsv(3), /array or object/);
  const data = [{ name: 'A, "B"', n: 1.5, t: 'x\ny' }];
  assert.deepEqual(csvToJson(jsonToCsv(data)), data);
});

test('cleaning rows', () => {
  const rows = parseCsv(' a , b ,c\n1, 2 ,3\n , ,\n1,2,3\n4,5,6');
  assert.deepEqual(cleanRows(rows), [['a', 'b', 'c'], ['1', '2', '3'], ['4', '5', '6']]);
  assert.deepEqual(cleanRows(rows, { drop: [1] }), [['a', 'c'], ['1', '3'], ['4', '6']]);
  assert.equal(cleanRows(rows, { trim: false, removeEmpty: false, dedupe: false }).length, 5);
  assert.deepEqual(cleanRows([['h'], ['h']]), [['h'], ['h']].slice(0, 1), 'a body row equal to the header is a duplicate');
});

test('Markdown and HTML tables', () => {
  assert.equal(toMarkdown([['a|b', 'n'], ['x', '1'], ['y']], { align: 'auto' }), '| a\\|b | n |\n| --- | ---: |\n| x | 1 |\n| y |  |');
  assert.equal(toMarkdown([['h'], ['l1\nl2']], { align: 'center' }), '| h |\n| :---: |\n| l1<br>l2 |');
  assert.equal(toMarkdown([]), '');
  assert.equal(toHtmlTable([['<h>'], ['a & "b"']]), '<table>\n  <thead>\n    <tr><th>&lt;h&gt;</th></tr>\n  </thead>\n  <tbody>\n    <tr><td>a &amp; &quot;b&quot;</td></tr>\n  </tbody>\n</table>');
});

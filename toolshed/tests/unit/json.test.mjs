import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseJson, formatJson, lineCol, sortKeys, pathToString, parsePath, queryJson } from '../../tools/lib/json.js';

const errOf = s => { try { parseJson(s); } catch (e) { return e.message; } return null; };

test('parse errors carry line and column', () => {
  assert.equal(errOf('{"a":}'), 'Line 1, column 6: Unexpected character "}"');
  assert.equal(errOf('{\n  "a": 1,\n}'), 'Line 3, column 1: Trailing comma');
  assert.equal(errOf('[1,2'), 'Line 1, column 5: Unexpected end of input');
  assert.equal(errOf("{'a':1}"), 'Line 1, column 2: Expected a double-quoted property name');
  assert.equal(errOf('{"a" 1}'), "Line 1, column 6: Expected ':' after property name");
  assert.equal(errOf('[1 2]'), "Line 1, column 4: Expected ',' or ']'");
  assert.equal(errOf('{"a":1} x'), 'Line 1, column 9: Unexpected data after the JSON value');
  assert.equal(errOf('01'), 'Line 1, column 2: Unexpected character "1"');
  assert.equal(errOf('"\\x"'), 'Line 1, column 2: Invalid escape sequence');
  assert.equal(errOf('  '), 'Empty input');
  assert.equal(errOf('{"ok": [1, -2.5e3, true, null, "\\u00e9"]}'), null);
  assert.deepEqual(lineCol('ab\ncd', 4), { line: 2, column: 2 });
});

test('formatting options', () => {
  const s = '{"b":1,"a":[1,{"d":2,"c":3}]}';
  assert.equal(formatJson(s), '{\n  "b": 1,\n  "a": [\n    1,\n    {\n      "d": 2,\n      "c": 3\n    }\n  ]\n}');
  assert.equal(formatJson(s, { minify: true, sort: true }), '{"a":[1,{"c":3,"d":2}],"b":1}');
  assert.equal(formatJson('[1]', { indent: 'tab' }), '[\n\t1\n]');
  assert.equal(formatJson('{"a":1}', { indent: '4' }), '{\n    "a": 1\n}');
  assert.deepEqual(Object.keys(sortKeys(JSON.parse('{"__proto__":1,"a":2}'))), ['__proto__', 'a']);
});

test('paths and queries', () => {
  assert.equal(pathToString(['a', 0, 'b c', '$x']), '$.a[0]["b c"].$x');
  assert.deepEqual(parsePath('$.a["b"][0][*]..c'), [{ key: 'a', deep: false }, { key: 'b', deep: false }, { index: 0, deep: false }, { wild: true, deep: false }, { key: 'c', deep: true }]);
  const d = { store: { book: [{ title: 'A', price: 8 }, { title: 'B', price: 12, author: { name: 'X' } }], 'key with space': { name: 'Y' } }, name: 'top' };
  const q = p => queryJson(d, p).map(m => m.value);
  assert.deepEqual(q('store.book[0].title'), ['A']);
  assert.deepEqual(q('$.store["key with space"].name'), ['Y']);
  assert.deepEqual(q("store['key with space']"), [{ name: 'Y' }]);
  assert.deepEqual(q('store.book[*].price'), [8, 12]);
  assert.deepEqual(q('store.book[-1].title'), ['B']);
  assert.deepEqual(q('..name'), ['top', 'X', 'Y']);
  assert.deepEqual(q('store..price'), [8, 12]);
  assert.deepEqual(q('$..[1].title'), ['B']);
  assert.deepEqual(q('store.*.name'), ['Y']);
  assert.deepEqual(q('missing.x'), []);
  assert.deepEqual(q('$'), [d]);
  assert.deepEqual(queryJson(d, 'store.book[1].author').map(m => m.path), ['$.store.book[1].author']);
  assert.throws(() => queryJson(d, 'a[x]'), /Path error at character 2/);
  assert.throws(() => queryJson(d, 'a.'), /ends with a dot/);
});

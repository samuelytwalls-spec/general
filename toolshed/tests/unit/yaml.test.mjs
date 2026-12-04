import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toYaml, parseYaml, resolveScalar } from '../../tools/lib/yaml.js';

const samples = [
  { a: 1, b: [1, 'two', { c: null, d: [true, false] }], e: { f: { g: 'h' } } },
  { 'k y': '', 'x: y': 'a #b', n: '123', yes: 'no', on: 'off', ver: '1.2.3', date: '2024-01-01', time: '12:30', neg: -1.5e-7, big: 1e21 },
  { lines: 'one\ntwo\n', l2: 'a\nb', l3: 'x\n\n', lead: '\nfirst blank', sp: ' lead', ind: 'multi\n  indented\nback\n', ws: 'a\n  \nb' },
  { q: 'it\'s "q"\t\\', cr: 'a\r\nb', u: 'naïve ☃ 😀', star: '*bold*', amp: '&x', bang: '!x', dash: '- x', hash: '#tag', colon: ':x', empty: '' },
  { emp: [], eo: {}, nested: [[1, [2, 3]], [], [{}], [{ a: [{ b: 'c' }] }]], ml: [{ t: 'p\nq', u: [1] }] },
  JSON.parse('{"__proto__": {"x": 1}, "constructor": 2}'),
  [1, 'a', null], [[[]]], 'just text', 'two\nlines\n', 42, -0.5, true, null, [], {}, '',
];

test('JSON → YAML → JSON round-trips', () => {
  for (const s of samples) assert.deepEqual(parseYaml(toYaml(s)), s, toYaml(s));
});

test('emitter output', () => {
  assert.equal(toYaml({ a: 1, b: [1, { c: 'x', d: [] }], s: 'l1\nl2' }), 'a: 1\nb:\n  - 1\n  - c: x\n    d: []\ns: |-\n  l1\n  l2\n');
  assert.equal(toYaml({ n: 'true', m: '5' }), '"n": "true"\nm: "5"\n');
  assert.equal(toYaml([[1, 2]]), '- - 1\n  - 2\n');
});

test('core schema scalars', () => {
  for (const [s, v] of [['~', null], ['', null], ['Null', null], ['TRUE', true], ['false', false], ['0x1F', 31], ['0o17', 15], ['-12', -12], ['1.5e3', 1500], ['.5', 0.5], ['-.inf', -Infinity], ['yes', 'yes'], ['1.2.3', '1.2.3']])
    assert.deepEqual(resolveScalar(s), v, s);
  assert.ok(Number.isNaN(resolveScalar('.nan')));
});

test('parses the supported subset', () => {
  const doc = [
    '--- # start', '# comment', 'name: Toolshed   # trailing', 'version: 1.0', 'tags: [a, "b c", {x: 1}]',
    'obj: {k: v, n: null, list: [1,', '  2, 3]}', 'lit: |', '  line 1', '    indented', '', '  line 3',
    'folded: >-', '  a', '  b', '', '  c', 'keep: |+', '  k', '', 'strip: |-', '  s', 'clip: |', '  c', '', '',
    "'quoted key': 'it''s'", 'dq: "tab\\tnl\\n\\u263A\\x41"', 'list:', '- a', '-', '  - b', '- - c', '  - d',
    '- k: v', '  k2:', '    deep: true', 'empty:', 'nulls: [~, null, ]', 'url: http://x.org/a#b', 'explicit: |2', '   two', 'end: 1', '...', '# after end',
  ].join('\r\n') + '\r\n';
  assert.deepEqual(parseYaml(doc), {
    name: 'Toolshed', version: 1, tags: ['a', 'b c', { x: 1 }], obj: { k: 'v', n: null, list: [1, 2, 3] },
    lit: 'line 1\n  indented\n\nline 3\n', folded: 'a b\nc', keep: 'k\n\n', strip: 's', clip: 'c\n',
    'quoted key': "it's", dq: 'tab\tnl\n☺A', list: ['a', ['b'], ['c', 'd'], { k: 'v', k2: { deep: true } }],
    empty: null, nulls: [null, null], url: 'http://x.org/a#b', explicit: ' two\n', end: 1,
  });
  assert.equal(parseYaml('> \n  a\n  b\n\n\n  c\n    more\n  d\n'), 'a b\n\nc\n  more\nd\n');
  assert.equal(parseYaml(''), null);
  assert.equal(parseYaml('# only a comment\n'), null);
  assert.equal(parseYaml('plain words'), 'plain words');
  assert.deepEqual(parseYaml('key:\n- a\n- b\nnext: 1'), { key: ['a', 'b'], next: 1 });
});

test('unsupported features and bad input report the line', () => {
  for (const [s, re] of [
    ['a: &x 1\nb: *x', /: Line 1: Anchors/], ['a: 1\nb: *x', /: Line 2: Aliases/], ['a: !!str 1', /: Line 1: Tags/],
    ['? x\n: y', /: Line 1: Complex keys/], ['a: 1\n---\nb: 2', /: Line 2: Multiple documents/], ['a: 1\n...\nb: 2', /: Line 3: Multiple documents/],
    ['%YAML 1.2\n---\na: 1', /: Line 1: Directives/], ['a:\n  b: 1\n   c: 2', /: Line 3: Unexpected indentation/],
    ['a: 1\nb', /: Line 2: Expected "key: value"/], ['a: "x', /: Line 1: Unterminated quoted string/], ['a:\n\t- b', /: Line 2: Tabs/],
    ['a: 1\na: 2', /: Line 2: Duplicate key/], ['a: [1, 2', /: Line 1: Unterminated flow/], ['a: "\\q"', /: Line 1: Invalid escape/],
    ['a: "x" y', /: Line 1: Unexpected text/], ['- a\nb: 1', /: Line 2: Unexpected content/],
  ]) assert.throws(() => parseYaml(s), re, s);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { textStats, formatDuration, splitWords, convertCase, lineOp, shuffle, findReplace, slugify, extract, cleanWhitespace, reverseChars, reverseWords, reverseLines, repeatText, wrapText } from '../../tools/lib/text-tools.js';
import { lorem } from '../../tools/lib/lorem.js';

test('text statistics', () => {
  const s = textStats("Hello world. The world isn't flat!\n\nSecond paragraph here 😀");
  assert.equal(s.words, 9);
  assert.equal(s.sentences, 3);
  assert.equal(s.paragraphs, 2);
  assert.equal(s.lines, 3);
  assert.equal(s.characters, 59);
  assert.equal(s.charactersNoSpaces, 49);
  assert.deepEqual(s.topWords[0], ['world', 2]);
  assert.ok(!s.topWords.some(([w]) => w === 'the' || w === "isn't"));
  assert.equal(textStats('word '.repeat(238)).readingSeconds, 60);
  assert.equal(textStats('word '.repeat(300)).speakingSeconds, 120);
  assert.deepEqual(textStats(''), { words: 0, characters: 0, charactersNoSpaces: 0, sentences: 0, paragraphs: 0, lines: 0, readingSeconds: 0, speakingSeconds: 0, topWords: [] });
  assert.equal(formatDuration(42), '42 sec');
  assert.equal(formatDuration(150), '2 min 30 sec');
});

test('case conversion', () => {
  assert.deepEqual(splitWords('parseHTTPResponse'), ['parse', 'HTTP', 'Response']);
  assert.deepEqual(splitWords('XMLHttpRequest2_fooBar-baz'), ['XML', 'Http', 'Request', '2', 'foo', 'Bar', 'baz']);
  const c = (s, m) => convertCase(s, m);
  assert.equal(c('parseHTTPResponse', 'snake'), 'parse_http_response');
  assert.equal(c('Hello big World', 'camel'), 'helloBigWorld');
  assert.equal(c('hello_big_world', 'pascal'), 'HelloBigWorld');
  assert.equal(c('helloBigWorld', 'kebab'), 'hello-big-world');
  assert.equal(c('helloBigWorld', 'constant'), 'HELLO_BIG_WORLD');
  assert.equal(c('helloBigWorld', 'dot'), 'hello.big.world');
  assert.equal(c('the lord of the rings', 'title'), 'The Lord of the Rings');
  assert.equal(c('what are you looking at', 'title'), 'What Are You Looking At');
  assert.equal(c('HELLO there. how ARE you? i am fine', 'sentence'), 'Hello there. How are you? I am fine');
  assert.equal(c('hello world', 'alternating'), 'hElLo WoRlD');
  assert.equal(c('Hello World', 'inverse'), 'hELLO wORLD');
  assert.equal(c('Straße', 'upper'), 'STRASSE');
  assert.equal(c('one two\nthree four', 'snake'), 'one_two\nthree_four');
});

test('line operations', () => {
  assert.equal(lineOp('b\nC\na', 'sort'), 'a\nb\nC');
  assert.equal(lineOp('b\nC\na', 'sort-desc'), 'C\nb\na');
  assert.equal(lineOp('x10\nx9\nx1', 'natural'), 'x1\nx9\nx10');
  assert.equal(lineOp('ccc\na\nbb', 'length'), 'a\nbb\nccc');
  assert.equal(lineOp('a\nA\na\nb', 'unique'), 'a\nA\nb');
  assert.equal(lineOp('a\nA\na\nb', 'unique', { caseSensitive: false }), 'a\nb');
  assert.equal(lineOp('1\n2\n3', 'reverse'), '3\n2\n1');
  assert.equal(lineOp('a\n\n  \nb', 'remove-empty'), 'a\nb');
  assert.equal(lineOp('  a \n b', 'trim'), 'a\nb');
  assert.equal(lineOp('a\nb', 'affix', { prefix: '<', suffix: '>' }), '<a>\n<b>');
  assert.equal(lineOp('a\nb', 'number'), '1. a\n2. b');
  const items = Array.from({ length: 50 }, (_, i) => i);
  const sh = shuffle(items);
  assert.deepEqual([...sh].sort((a, b) => a - b), items);
  assert.notDeepEqual(sh, items);
});

test('find and replace', () => {
  assert.deepEqual(findReplace('Cat cat concat', 'cat', 'dog'), { output: 'dog dog condog', count: 3 });
  assert.deepEqual(findReplace('Cat cat concat', 'cat', 'dog', { caseSensitive: true, wholeWord: true }), { output: 'Cat dog concat', count: 1 });
  assert.deepEqual(findReplace('a.b.c', '.', '-', { all: false }), { output: 'a-b.c', count: 2 });
  assert.deepEqual(findReplace('a1 b22', '(\\d+)', '<$1>', { regex: true }), { output: 'a<1> b<22>', count: 2 });
  assert.equal(findReplace('x', 'x', '$1').output, '$1');
  assert.throws(() => findReplace('x', '(', '', { regex: true }), /Invalid regular expression/);
});

test('slugify', () => {
  assert.equal(slugify('  Crème Brûlée & Straße! '), 'creme-brulee-strasse');
  assert.equal(slugify('Hello World', { sep: '_' }), 'hello_world');
  assert.equal(slugify('one two three four', { maxLength: 9 }), 'one-two-t');
  assert.equal(slugify('one two three', { maxLength: 8 }), 'one-two');
});

test('extract', () => {
  const t = 'Visit https://a.org/x_(y). or www.b.com, mail me@ex.co.uk or @bob and #tag1 #2 ~ call +1 (555) 123-4567 on 2024-01-01: 1,234.5 and -3 v2';
  assert.deepEqual(extract(t, 'urls'), ['https://a.org/x_(y)', 'www.b.com']);
  assert.deepEqual(extract(t, 'emails'), ['me@ex.co.uk']);
  assert.deepEqual(extract(t, 'mentions'), ['@bob']);
  assert.deepEqual(extract(t, 'hashtags'), ['#tag1']);
  assert.deepEqual(extract(t, 'phones'), ['+1 (555) 123-4567']);
  assert.deepEqual(extract('1 2 1 3.5', 'numbers', { unique: true }), ['1', '2', '3.5']);
  assert.deepEqual(extract('-3 and 1,234.5 not v2', 'numbers'), ['-3', '1,234.5']);
});

test('whitespace cleaner', () => {
  const r = cleanWhitespace('a b​c  d   e  \n\n\n\n\tx “q” — y’s', { invisible: true, ascii: true, trimTrailing: true, collapseBlank: true, collapseSpaces: true, tabs: 'spaces', width: 4 });
  assert.deepEqual(r, { output: 'a bc d e\n\n    x "q" -- y\'s', invisible: 2 });
  assert.equal(cleanWhitespace('ab\tc', { tabs: 'spaces', width: 4 }).output, 'ab  c');
  assert.equal(cleanWhitespace('        x\n      y', { tabs: 'tabs', width: 4 }).output, '\t\tx\n\t  y');
  assert.equal(cleanWhitespace('a​', {}).invisible, 1);
  assert.equal(cleanWhitespace('a​', {}).output, 'a​');
});

test('transforms', () => {
  assert.equal(reverseChars('ab👍🏽c'), 'c👍🏽ba');
  assert.equal(reverseWords('one two  three'), 'three  two one');
  assert.equal(reverseLines('1\n2\n3'), '3\n2\n1');
  assert.equal(repeatText('ab', 3, '-'), 'ab-ab-ab');
  assert.equal(wrapText('the quick brown fox jumps', 10), 'the quick\nbrown fox\njumps');
  assert.equal(wrapText('abcdefghij', 4), 'abcd\nefgh\nij');
  assert.throws(() => wrapText('x', 0));
});

test('lorem ipsum', () => {
  let seed = 1;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const p = lorem({ type: 'paragraphs', count: 3 }, rand);
  assert.equal(p.split('\n\n').length, 3);
  assert.match(p, /^Lorem ipsum dolor sit amet, consectetur adipiscing elit\. [A-Z]/);
  assert.equal(lorem({ type: 'words', count: 4 }, rand), 'Lorem ipsum dolor sit');
  assert.equal(lorem({ type: 'words', count: 20, startWithLorem: false }, rand).split(' ').length, 20);
  const s = lorem({ type: 'sentences', count: 5, startWithLorem: false }, rand);
  assert.equal(s.match(/\./g).length, 5);
  assert.doesNotMatch(s, /^Lorem ipsum dolor/);
  assert.equal(lorem({ count: 0 }), '');
});

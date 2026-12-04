import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRangeGroups, parsePageList, remainingPages, parsePageOrder } from '../../tools/lib/pdf-ranges.js';

test('groups of single pages, ranges and open ranges', () => {
  assert.deepEqual(parseRangeGroups('1-3,5,7-', 9), [[1, 2, 3], [5], [7, 8, 9]]);
  assert.deepEqual(parseRangeGroups(' -2 , 4 - 4 ', 5), [[1, 2], [4]]);
  assert.deepEqual(parseRangeGroups('3-1', 3), [[3, 2, 1]]);
});
test('flat list keeps the written order and the bounds', () => {
  assert.deepEqual(parsePageList('2,4-6', 6), [2, 4, 5, 6]);
  assert.deepEqual(parsePageList('1', 1), [1]);
  assert.deepEqual(parsePageList('5-', 5), [5]);
});
test('out-of-range pages are errors', () => {
  assert.throws(() => parsePageList('0', 3), /Page 0 is out of range/);
  assert.throws(() => parsePageList('2-4', 3), /Page 4 is out of range: the document has 3 pages/);
  assert.throws(() => parsePageList('4-', 3), /Page 4 is out of range/);
});
test('invalid input is an error', () => {
  for (const s of ['', ' , ', 'a', '1-2-3', '-', '1.5', '2;3', '--1'])
    assert.throws(() => parsePageList(s, 9), /Not a page or range|at least one page/, s);
  assert.throws(() => parsePageList('1', 0), /no pages/);
});
test('remaining pages after deletion', () => {
  assert.deepEqual(remainingPages('2,4-', 5), [1, 3]);
  assert.throws(() => remainingPages('1-', 3), /every page/);
});
test('page order must be a permutation', () => {
  assert.deepEqual(parsePageOrder('3,1,2', 3), [3, 1, 2]);
  assert.deepEqual(parsePageOrder('3-1', 3), [3, 2, 1]);
  assert.throws(() => parsePageOrder('1,1,2', 3), /appears more than once/);
  assert.throws(() => parsePageOrder('3,1', 3), /Missing page: 2/);
});

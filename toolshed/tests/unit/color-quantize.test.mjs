import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dominantColors } from '../../tools/lib/color-quantize.js';

const pixels = list => Uint8ClampedArray.from(list.flat());

test('finds the colors of a two-color image, most common first', () => {
  const data = pixels([...Array(30).fill([255, 0, 0, 255]), ...Array(10).fill([0, 0, 255, 255])]);
  const out = dominantColors(data, 5);
  assert.deepEqual(out.map(c => [c.r, c.g, c.b, c.count]), [[255, 0, 0, 30], [0, 0, 255, 10]]);
  assert.equal(out[0].share, 0.75);
});
test('separates four clusters of near colors', () => {
  const base = [[250, 10, 10], [10, 250, 10], [10, 10, 250], [240, 240, 240]];
  const list = [];
  base.forEach(([r, g, b], i) => { for (let j = 0; j < 10 + i; j++) list.push([r + (j % 3), g, b - (j % 2), 255]); });
  const out = dominantColors(pixels(list), 4);
  assert.equal(out.length, 4);
  for (const [r, g, b] of base) assert.ok(out.some(c => Math.abs(c.r - r) < 4 && Math.abs(c.g - g) < 4 && Math.abs(c.b - b) < 4), `${r},${g},${b}`);
});
test('ignores transparent pixels', () => {
  assert.deepEqual(dominantColors(pixels([[0, 0, 0, 0], [9, 9, 9, 0]]), 3), []);
  assert.deepEqual(dominantColors(pixels([[0, 0, 0, 0], [9, 8, 7, 255]]), 3).map(c => [c.r, c.g, c.b]), [[9, 8, 7]]);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitRect, scaledSize, rotatedSize, dragRect, normalizeCrop, centerCrop } from '../../tools/lib/img-geom.js';

test('fitRect cover crops the source, contain letterboxes', () => {
  assert.deepEqual(fitRect(200, 100, 100, 100, 'cover'), { sx: 50, sy: 0, sw: 100, sh: 100, dx: 0, dy: 0, dw: 100, dh: 100 });
  assert.deepEqual(fitRect(200, 100, 100, 100, 'contain'), { sx: 0, sy: 0, sw: 200, sh: 100, dx: 0, dy: 25, dw: 100, dh: 50 });
  assert.deepEqual(fitRect(200, 100, 50, 50, 'stretch'), { sx: 0, sy: 0, sw: 200, sh: 100, dx: 0, dy: 0, dw: 50, dh: 50 });
});
test('scaledSize keeps aspect from one side or a percentage', () => {
  assert.deepEqual(scaledSize(400, 300, { width: 200 }), { width: 200, height: 150 });
  assert.deepEqual(scaledSize(400, 300, { height: 30 }), { width: 40, height: 30 });
  assert.deepEqual(scaledSize(400, 300, { width: 10, height: 10 }), { width: 10, height: 10 });
  assert.deepEqual(scaledSize(400, 300, { percent: 50 }), { width: 200, height: 150 });
  assert.deepEqual(scaledSize(3, 3, { percent: 1 }), { width: 1, height: 1 });
  assert.deepEqual(scaledSize(400, 300, {}), { width: 400, height: 300 });
});
test('rotatedSize', () => {
  assert.deepEqual(rotatedSize(200, 100, 90), { width: 100, height: 200 });
  assert.deepEqual(rotatedSize(200, 100, 180), { width: 200, height: 100 });
  assert.deepEqual(rotatedSize(100, 100, 45), { width: 141, height: 141 });
});
test('dragRect clamps to the image and locks aspect', () => {
  assert.deepEqual(dragRect(10, 10, 60, 40, 100, 100), { x: 10, y: 10, w: 50, h: 30 });
  assert.deepEqual(dragRect(60, 40, 10, 10, 100, 100), { x: 10, y: 10, w: 50, h: 30 });
  assert.deepEqual(dragRect(10, 10, 500, 500, 100, 50), { x: 10, y: 10, w: 90, h: 40 });
  assert.deepEqual(dragRect(10, 10, 60, 40, 100, 100, 1), { x: 10, y: 10, w: 30, h: 30 });
  assert.deepEqual(dragRect(50, 50, 0, 40, 100, 100, 16 / 9), { x: 32, y: 40, w: 18, h: 10 });
});
test('normalizeCrop keeps typed values valid', () => {
  assert.deepEqual(normalizeCrop({ x: 90, y: -5, w: 50, h: 0 }, 100, 100), { x: 90, y: 0, w: 10, h: 1 });
  assert.deepEqual(normalizeCrop({ x: 0, y: 0, w: 80, h: 1 }, 100, 50, 1, 'w'), { x: 0, y: 0, w: 50, h: 50 });
  assert.deepEqual(normalizeCrop({ x: 0, y: 0, w: 1, h: 30 }, 100, 50, 2, 'h'), { x: 0, y: 0, w: 60, h: 30 });
});
test('centerCrop', () => {
  assert.deepEqual(centerCrop(200, 100, 1), { x: 50, y: 0, w: 100, h: 100 });
  assert.deepEqual(centerCrop(200, 100, 0), { x: 0, y: 0, w: 200, h: 100 });
  assert.deepEqual(centerCrop(100, 200, 4 / 3), { x: 0, y: 63, w: 100, h: 75 });
});

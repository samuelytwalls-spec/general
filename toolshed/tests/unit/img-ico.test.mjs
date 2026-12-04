import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeIco, pngDimensions } from '../../tools/lib/img-ico.js';
import { makePng } from '../fixtures/img-fixtures.mjs';

test('writes an ICO directory pointing at each embedded PNG', () => {
  const pngs = [16, 32, 256].map(n => new Uint8Array(makePng(n, n)));
  const ico = encodeIco(pngs);
  const v = new DataView(ico.buffer);
  assert.deepEqual([v.getUint16(0, true), v.getUint16(2, true), v.getUint16(4, true)], [0, 1, 3]);
  let expectOffset = 6 + 16 * 3;
  pngs.forEach((png, i) => {
    const e = 6 + 16 * i;
    assert.equal(ico[e], png === pngs[2] ? 0 : [16, 32][i]); // 256 is stored as 0
    assert.equal(v.getUint16(e + 4, true), 1);
    assert.equal(v.getUint16(e + 6, true), 32);
    assert.equal(v.getUint32(e + 8, true), png.length);
    assert.equal(v.getUint32(e + 12, true), expectOffset);
    assert.deepEqual(ico.subarray(expectOffset, expectOffset + png.length), png);
    expectOffset += png.length;
  });
  assert.equal(ico.length, expectOffset);
});
test('rejects non-PNG and oversized images', () => {
  assert.throws(() => encodeIco([new Uint8Array(30)]), /Not a PNG/);
  assert.throws(() => encodeIco([new Uint8Array(makePng(257, 1))]), /at most 256/);
  assert.deepEqual(pngDimensions(new Uint8Array(makePng(5, 7))), { width: 5, height: 7 });
});

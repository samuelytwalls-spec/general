import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseColor, formatColor, toHex, rgbToOklch, oklchToRgb, rgbToHsl, rgbToHsv, rgbToCmyk, contrastRatio, wcagLevels, harmonies } from '../../tools/lib/color.js';

const near = (a, b, eps = 1e-3) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`);
const fmtAll = c => Object.fromEntries(['hex', 'rgb', 'hsl', 'hsv', 'oklch', 'cmyk'].map(f => [f, formatColor(parseColor(c), f)]));

test('red in every format', () => {
  assert.deepEqual(fmtAll('#ff0000'), {
    hex: '#ff0000', rgb: 'rgb(255, 0, 0)', hsl: 'hsl(0, 100%, 50%)', hsv: 'hsv(0, 100%, 100%)',
    oklch: 'oklch(62.8% 0.2577 29.23)', cmyk: 'cmyk(0%, 100%, 100%, 0%)',
  });
});
test('known values', () => {
  assert.equal(formatColor(parseColor('#336699'), 'hsl'), 'hsl(210, 50%, 40%)');
  assert.equal(formatColor(parseColor('#336699'), 'cmyk'), 'cmyk(66.7%, 33.3%, 0%, 40%)');
  assert.equal(formatColor(parseColor('#336699'), 'hsv'), 'hsv(210, 66.7%, 60%)');
  const ok = rgbToOklch({ r: 255, g: 255, b: 255 }); near(ok.l, 1); near(ok.c, 0);
  const blue = rgbToOklch({ r: 0, g: 0, b: 255 }); near(blue.l, 0.45201, 1e-4); near(blue.c, 0.31321, 1e-4); near(blue.h, 264.052, 1e-2);
});
test('parses every input format to the same color', () => {
  for (const s of ['#f00', 'f00', '#FF0000FF', 'rgb(255,0,0)', 'rgb(100% 0% 0%)', 'rgba(255, 0, 0, 1)', 'hsl(0 100% 50%)', 'hsl(360deg, 100%, 50%)',
    'hsv(0, 100%, 100%)', 'hsb(0,100,100)', 'oklch(62.8% 0.2577 29.23)', 'oklch(0.628 0.2577 29.23)', 'cmyk(0%,100%,100%,0%)', '255 0 0'])
    assert.equal(toHex(parseColor(s)), '#ff0000', s);
});
test('alpha survives', () => {
  const c = parseColor('rgba(0, 0, 255, 0.5)');
  assert.equal(c.a, 0.5);
  assert.equal(formatColor(c, 'rgb'), 'rgba(0, 0, 255, 0.5)');
  assert.equal(toHex(c), '#0000ff80');
  assert.equal(parseColor('#0000ff80').a, 128 / 255);
});
test('round-trips through every format', () => {
  for (const hex of ['#000000', '#ffffff', '#123456', '#abcdef', '#7f3a00', '#00ff7f']) {
    for (const f of ['rgb', 'hsl', 'hsv', 'oklch', 'cmyk']) assert.equal(toHex(parseColor(formatColor(parseColor(hex), f))), hex, `${hex} via ${f}`);
  }
});
test('out-of-gamut OKLCH is chroma-reduced, keeping hue', () => {
  const r = oklchToRgb({ l: 0.7, c: 0.4, h: 150 });
  assert.equal(r.inGamut, false);
  for (const v of [r.r, r.g, r.b]) assert.ok(v >= 0 && v <= 255);
  near(rgbToOklch(r).h, 150, 0.5); near(rgbToOklch(r).l, 0.7, 0.002);
});
test('rejects garbage', () => {
  assert.throws(() => parseColor('nope(1,2,3)'), /Unknown color format/);
  assert.throws(() => parseColor('rgb(1,2)'), /needs 3 values/);
  assert.throws(() => parseColor(''), /Enter a color/);
  assert.throws(() => parseColor('rgb(a, b, c)'), /not a number/);
});
test('HSL/HSV/CMYK of gray and black', () => {
  assert.deepEqual(rgbToHsl({ r: 128, g: 128, b: 128 }).s, 0);
  assert.deepEqual(rgbToHsv({ r: 0, g: 0, b: 0 }), { h: 0, s: 0, v: 0 });
  assert.deepEqual(rgbToCmyk({ r: 0, g: 0, b: 0 }), { c: 0, m: 0, y: 0, k: 100 });
});
test('WCAG contrast', () => {
  near(contrastRatio(parseColor('#000'), parseColor('#fff')), 21);
  near(contrastRatio(parseColor('#fff'), parseColor('#fff')), 1);
  const r = contrastRatio(parseColor('#777777'), parseColor('#ffffff'));
  near(r, 4.478, 1e-3);
  assert.deepEqual(wcagLevels(r), { aaNormal: false, aaLarge: true, aaaNormal: false, aaaLarge: false, uiComponents: true });
  assert.equal(wcagLevels(4.5).aaNormal, true);
  // Translucent foreground is composited over the background first.
  near(contrastRatio({ r: 0, g: 0, b: 0, a: 0 }, parseColor('#fff')), 1);
});
test('harmonies', () => {
  const h = harmonies(parseColor('#ff0000'));
  assert.deepEqual(h.complementary.map(toHex), ['#ff0000', '#00ffff']);
  assert.deepEqual(h.triadic.map(toHex), ['#ff0000', '#00ff00', '#0000ff']);
  assert.deepEqual(h.tetradic.map(toHex), ['#ff0000', '#80ff00', '#00ffff', '#8000ff']);
  assert.deepEqual(h.analogous.map(toHex), ['#ff0080', '#ff0000', '#ff8000']);
  assert.equal(toHex(h.shades[4]), '#330000');
  assert.equal(toHex(h.tints[4]), '#ffcccc');
});

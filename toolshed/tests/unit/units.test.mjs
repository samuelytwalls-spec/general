import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORIES, convert, convertAll, fmt } from '../../tools/lib/units.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), `${a} != ${b}`);

test('temperature is affine', () => {
  near(convert('temperature', 100, 'C', 'F'), 212);
  near(convert('temperature', -40, 'F', 'C'), -40);
  near(convert('temperature', 0, 'K', 'C'), -273.15);
  near(convert('temperature', 491.67, 'R', 'C'), 0);
  near(convert('temperature', 32, 'F', 'K'), 273.15);
});
test('linear categories', () => {
  near(convert('length', 1, 'mi', 'km'), 1.609344);
  near(convert('length', 12, 'in', 'ft'), 1);
  near(convert('mass', 1, 'lb', 'oz'), 16);
  near(convert('volume', 1, 'gal', 'l'), 3.785411784);
  near(convert('volume', 1, 'gal_uk', 'pt_uk'), 8);
  near(convert('volume', 1, 'cup', 'floz'), 8);
  near(convert('area', 1, 'ac', 'ft2'), 43560);
  near(convert('speed', 100, 'kph', 'mps'), 250 / 9);
  near(convert('time', 1, 'd', 'min'), 1440);
  near(convert('pressure', 1, 'atm', 'psi'), 14.6959487755, 1e-10);
  near(convert('energy', 1, 'kWh', 'kJ'), 3600);
  near(convert('angle', Math.PI, 'rad', 'deg'), 180);
});
test('digital storage distinguishes SI and IEC prefixes', () => {
  near(convert('digital', 1, 'GiB', 'MiB'), 1024);
  near(convert('digital', 1, 'GB', 'MB'), 1000);
  near(convert('digital', 1, 'GiB', 'GB'), 1.073741824);
  near(convert('digital', 1, 'B', 'bit'), 8);
  near(convert('digital', 100, 'Mbit', 'MB'), 12.5);
});
test('fuel economy is reciprocal', () => {
  near(convert('fuel', 10, 'l100km', 'mpg_us'), 23.521458333, 1e-9);
  near(convert('fuel', 30, 'mpg_us', 'mpg_uk'), 30 * 4.54609 / 3.785411784);
  near(convert('fuel', 20, 'kml', 'l100km'), 5);
  near(convert('fuel', convert('fuel', 42, 'mpg_uk', 'l100km'), 'l100km', 'mpg_uk'), 42);
  assert.equal(fmt(convert('fuel', 0, 'mpg_us', 'l100km')), '—');
});
test('every unit round-trips and convertAll covers the category', () => {
  for (const [cat, c] of Object.entries(CATEGORIES)) {
    for (const u of c.units) near(convert(cat, convert(cat, 7.5, u.id, c.units[0].id), c.units[0].id, u.id), 7.5);
    assert.equal(convertAll(cat, 1, c.units[0].id).length, c.units.length);
  }
  assert.throws(() => convert('length', 1, 'm', 'parsec'), /Unknown unit/);
  assert.equal(fmt(1 / 3), '0.3333333333');
});

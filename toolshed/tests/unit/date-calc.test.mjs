import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dateDiff, addToDate, parseDate, wallToInstant, offsetAt, formatOffset, wallInZone, weekday } from '../../tools/lib/date-calc.js';

const parts = d => [d.years, d.months, d.days];

test('date difference', () => {
  const d = dateDiff('2024-01-01', '2024-03-01');
  assert.equal(d.totalDays, 60);
  assert.deepEqual([...parts(d), d.weeks, d.weekDays], [0, 2, 0, 8, 4]);
  assert.equal(dateDiff('2023-01-01', '2023-03-01').totalDays, 59);
  assert.deepEqual(parts(dateDiff('2020-02-29', '2024-02-28')), [3, 11, 30]);
  assert.deepEqual(parts(dateDiff('2020-02-29', '2021-02-28')), [1, 0, 0]); // clamped anniversary
  assert.deepEqual(parts(dateDiff('2024-01-31', '2024-03-01')), [0, 1, 1]);
  const r = dateDiff('2024-03-01', '2024-01-01');
  assert.equal(r.sign, -1); assert.equal(r.totalDays, 60);
  assert.equal(dateDiff('2000-01-01', '2100-01-01').totalDays, 36525);
});
test('business days', () => {
  // Mon 2024-01-01 to Mon 2024-01-08: 5 weekdays excluding the end, 6 including it.
  assert.equal(dateDiff('2024-01-01', '2024-01-08').businessDays, 5);
  assert.equal(dateDiff('2024-01-01', '2024-01-08', { inclusive: true }).businessDays, 6);
  assert.equal(dateDiff('2024-01-06', '2024-01-08').businessDays, 0); // Sat to Mon
  assert.equal(dateDiff('2024-01-01', '2024-12-31', { inclusive: true }).businessDays, 262);
  assert.equal(dateDiff('1969-12-29', '1970-01-05').businessDays, 5);
});
test('adding with month-end clamping and leap years', () => {
  assert.equal(addToDate('2024-01-31', 1, 'months'), '2024-02-29');
  assert.equal(addToDate('2023-01-31', 1, 'months'), '2023-02-28');
  assert.equal(addToDate('2024-02-29', 1, 'years'), '2025-02-28');
  assert.equal(addToDate('2024-02-29', 4, 'years'), '2028-02-29');
  assert.equal(addToDate('2024-03-31', -1, 'months'), '2024-02-29');
  assert.equal(addToDate('2024-12-15', 1, 'months'), '2025-01-15');
  assert.equal(addToDate('2024-01-15', -13, 'months'), '2022-12-15');
  assert.equal(addToDate('2024-02-28', 1, 'days'), '2024-02-29');
  assert.equal(addToDate('2024-03-09', 1, 'days'), '2024-03-10'); // across a US DST change: no shift
  assert.equal(addToDate('2024-01-01', 2, 'weeks'), '2024-01-15');
  assert.equal(addToDate('2024-01-01', -1, 'days'), '2023-12-31');
  assert.throws(() => parseDate('2023-02-29'), /not a valid date/);
  assert.throws(() => addToDate('2024-01-01', 1.5, 'days'), /whole number/);
  assert.equal(weekday('2024-01-01'), 'Monday');
});
test('wall time to instant across New York DST changes', () => {
  const ny = 'America/New_York';
  const iso = w => new Date(wallToInstant(w, ny)).toISOString();
  assert.equal(iso({ y: 2024, m: 3, d: 9, h: 12, mi: 0 }), '2024-03-09T17:00:00.000Z'); // EST
  assert.equal(iso({ y: 2024, m: 3, d: 10, h: 1, mi: 59 }), '2024-03-10T06:59:00.000Z'); // last EST minute
  assert.equal(iso({ y: 2024, m: 3, d: 10, h: 2, mi: 30 }), '2024-03-10T07:30:00.000Z'); // skipped: becomes 03:30 EDT
  assert.equal(iso({ y: 2024, m: 3, d: 10, h: 3, mi: 0 }), '2024-03-10T07:00:00.000Z'); // EDT
  assert.equal(iso({ y: 2024, m: 3, d: 10, h: 12, mi: 0 }), '2024-03-10T16:00:00.000Z');
  assert.equal(iso({ y: 2024, m: 11, d: 3, h: 1, mi: 30 }), '2024-11-03T05:30:00.000Z'); // repeated: earlier (EDT)
  assert.equal(iso({ y: 2024, m: 11, d: 3, h: 2, mi: 0 }), '2024-11-03T07:00:00.000Z'); // EST
  assert.equal(iso({ y: 2024, m: 7, d: 1, h: 12, mi: 0 }), '2024-07-01T16:00:00.000Z');
  assert.equal(new Date(wallToInstant({ y: 2024, m: 7, d: 1, h: 12, mi: 0 }, 'Asia/Kolkata')).toISOString(), '2024-07-01T06:30:00.000Z');
  assert.equal(wallToInstant({ y: 2024, m: 1, d: 1, h: 0, mi: 0 }, 'UTC'), Date.UTC(2024, 0, 1));
});
test('offsets and wall parts', () => {
  assert.equal(formatOffset(offsetAt(Date.UTC(2024, 0, 1), 'America/New_York')), 'UTC−05:00');
  assert.equal(formatOffset(offsetAt(Date.UTC(2024, 6, 1), 'America/New_York')), 'UTC−04:00');
  assert.equal(formatOffset(offsetAt(Date.UTC(2024, 6, 1), 'Asia/Kathmandu')), 'UTC+05:45');
  assert.deepEqual(wallInZone(Date.UTC(2024, 6, 1, 16), 'Asia/Tokyo'), { y: 2024, m: 7, d: 2, h: 1, mi: 0, s: 0, wd: 'Tue' });
});

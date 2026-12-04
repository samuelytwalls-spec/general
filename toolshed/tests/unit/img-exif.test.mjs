import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspectImage, parseTiff, exifRows, metadataSummary, formatExposure } from '../../tools/lib/img-exif.js';
import { makePng, sampleTiff, insertExif, makeTiff } from '../fixtures/img-fixtures.mjs';

// A minimal JPEG marker stream: SOI, SOF0 (64×48), SOS, EOI. Enough for the marker parser.
const sof = Buffer.from([0xFF, 0xC0, 0, 11, 8, 0, 48, 0, 64, 1, 1, 0x11, 0]);
const fakeJpeg = Buffer.concat([Buffer.from([0xFF, 0xD8]), sof, Buffer.from([0xFF, 0xDA, 0, 2, 0xFF, 0xD9])]);

for (const le of [false, true]) {
  test(`reads camera EXIF and GPS from a JPEG (${le ? 'little' : 'big'}-endian)`, () => {
    const info = inspectImage(insertExif(fakeJpeg, sampleTiff({ le })));
    assert.equal(info.format, 'jpeg');
    assert.equal(info.width, 64); assert.equal(info.height, 48);
    const e = info.exif;
    assert.equal(e.Make, 'TestCam'); assert.equal(e.Model, 'Model X100'); assert.equal(e.Software, 'Toolshed 1.0');
    assert.equal(e.Orientation, 6);
    assert.equal(e.DateTimeOriginal, '2024:05:06 07:08:09');
    assert.equal(e.ExposureTime, 1 / 250); assert.equal(e.FNumber, 2.8); assert.equal(e.ISO, 400); assert.equal(e.FocalLength, 4.2);
    assert.equal(e.GPSLatitude, 51.5);
    assert.ok(Math.abs(e.GPSLongitude - -0.127667) < 1e-6);
    assert.equal(e.tagCount, 15);
  });
}
test('exifRows formats values for display', () => {
  const rows = Object.fromEntries(exifRows(parseTiff(sampleTiff())));
  assert.equal(rows['Camera make'], 'TestCam');
  assert.equal(rows.Exposure, '1/250 s');
  assert.equal(rows.Aperture, 'f/2.8');
  assert.equal(rows['Focal length'], '4.2 mm');
  assert.equal(rows.Orientation, '6 (Rotated 90° CW)');
  assert.equal(rows['GPS location'], '51.500000, -0.127667');
  assert.equal(formatExposure(2), '2 s');
});
test('summary lists what was found', () => {
  assert.deepEqual(metadataSummary(inspectImage(insertExif(fakeJpeg, sampleTiff()))), ['EXIF (15 tags)', 'GPS location', 'Camera make/model', 'Date and time']);
  assert.deepEqual(metadataSummary(inspectImage(fakeJpeg)), []);
});
test('reads PNG size and text chunks', () => {
  const info = inspectImage(makePng(3, 2, { text: { Author: 'Ada', Comment: 'héllo' } }));
  assert.equal(info.format, 'png');
  assert.equal(info.width, 3); assert.equal(info.height, 2);
  assert.deepEqual(info.text, [{ keyword: 'Author', text: 'Ada' }, { keyword: 'Comment', text: 'héllo' }]);
  assert.deepEqual(metadataSummary(info), ['PNG text (2)']);
});
test('tolerates broken data', () => {
  assert.equal(parseTiff(Buffer.from('MM\0\x2a\xff\xff\xff\xff')).tagCount, 0);
  assert.equal(parseTiff(Buffer.from('nope')), null);
  const truncated = insertExif(fakeJpeg, makeTiff({ ifd0: [[0x010F, 2, 'A long make string']] })).subarray(0, 30);
  assert.doesNotThrow(() => inspectImage(truncated));
  assert.equal(inspectImage(Buffer.from('hello world')).format, 'other');
});

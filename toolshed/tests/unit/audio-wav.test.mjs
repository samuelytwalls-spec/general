import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeWav, parseWav, sliceChannels, applyFades, normalize, remixChannels, peaks, formatTime } from '../../tools/lib/audio-wav.js';

test('16-bit stereo WAV header', () => {
  const l = Float32Array.from([0, 1, -1, 0.5]), r = Float32Array.from([0, -1, 2, -0.5]);
  const wav = encodeWav([l, r], 44100);
  const dv = new DataView(wav.buffer);
  const tag = at => String.fromCharCode(...wav.subarray(at, at + 4));
  assert.equal(wav.length, 44 + 4 * 2 * 2);
  assert.equal(tag(0), 'RIFF'); assert.equal(dv.getUint32(4, true), wav.length - 8); assert.equal(tag(8), 'WAVE');
  assert.equal(tag(12), 'fmt '); assert.equal(dv.getUint32(16, true), 16);
  assert.equal(dv.getUint16(20, true), 1);           // PCM
  assert.equal(dv.getUint16(22, true), 2);           // channels
  assert.equal(dv.getUint32(24, true), 44100);       // sample rate
  assert.equal(dv.getUint32(28, true), 44100 * 4);   // byte rate
  assert.equal(dv.getUint16(32, true), 4);           // block align
  assert.equal(dv.getUint16(34, true), 16);          // bits per sample
  assert.equal(tag(36), 'data'); assert.equal(dv.getUint32(40, true), 16);
  // Interleaved samples, clipped to [-1, 1]
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(i => dv.getInt16(44 + i * 2, true)), [0, 0, 32767, -32768, -32768, 32767, 16384, -16384]);
});
test('parseWav reads what encodeWav writes', () => {
  const wav = encodeWav([new Float32Array(48000)], 48000);
  const info = parseWav(wav);
  assert.deepEqual({ ...info }, { format: 1, channels: 1, sampleRate: 48000, byteRate: 96000, blockAlign: 2, bitsPerSample: 16, dataOffset: 44, dataSize: 96000, duration: 1 });
  assert.equal(parseWav(encodeWav([new Float32Array(3)], 8000, { bitDepth: 24 })).bitsPerSample, 24);
  assert.throws(() => parseWav(new Uint8Array(20)), /Not a WAV/);
});
test('odd-sized 8-bit data is padded to an even chunk', () => {
  const wav = encodeWav([Float32Array.from([-1, 0, 1])], 8000, { bitDepth: 8 });
  assert.equal(wav.length, 48);
  assert.deepEqual([...wav.subarray(44, 47)], [0, 128, 255]);
  assert.equal(new DataView(wav.buffer).getUint32(40, true), 3);
});
test('slice, fades and normalize', () => {
  const ch = [Float32Array.from({ length: 10 }, () => 0.5)];
  const s = sliceChannels(ch, 10, 0.2, 0.7);
  assert.equal(s[0].length, 5);
  applyFades(s, 10, 0.2, 0.2);
  assert.deepEqual([...s[0]], [0, 0.25, 0.5, 0.25, 0]);
  normalize(s);
  assert.deepEqual([...s[0]], [0, 0.5, 1, 0.5, 0]);
  assert.deepEqual([...normalize([new Float32Array(3)])[0]], [0, 0, 0]);
  assert.equal(sliceChannels(ch, 10, 2, 5)[0].length, 0);
});
test('remix and peaks', () => {
  const [m] = remixChannels([Float32Array.from([1, 0]), Float32Array.from([0, 0])], 1);
  assert.deepEqual([...m], [0.5, 0]);
  const st = remixChannels([Float32Array.from([1])], 2);
  assert.equal(st.length, 2); assert.equal(st[1][0], 1);
  assert.deepEqual(peaks(Float32Array.from([0.125, -0.5, 0.75, -0.25]), 2), [[-0.5, 0.125], [-0.25, 0.75]]);
  assert.equal(formatTime(75.5), '1:15.500');
});

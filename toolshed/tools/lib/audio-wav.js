// Audio sample helpers and a WAV (RIFF, PCM) encoder/parser (pure, no DOM).
// Audio is handled as an array of Float32Array channels in the range [-1, 1].

/** Encode channels as a 16-bit (or 8/24/32-bit) PCM WAV file. */
export function encodeWav(channels, sampleRate, { bitDepth = 16 } = {}) {
  if (!channels.length) throw new Error('No audio channels');
  if (![8, 16, 24, 32].includes(bitDepth)) throw new Error('Unsupported bit depth');
  const n = channels[0].length, nc = channels.length, bps = bitDepth / 8;
  const dataSize = n * nc * bps;
  if (44 + dataSize > 0xFFFFFFFF) throw new Error('Audio is too long for a WAV file');
  const out = new Uint8Array(44 + dataSize + (dataSize & 1));
  const dv = new DataView(out.buffer);
  const str = (at, s) => { for (let i = 0; i < s.length; i++) out[at + i] = s.charCodeAt(i); };
  str(0, 'RIFF'); dv.setUint32(4, out.length - 8, true); str(8, 'WAVE');
  str(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, nc, true);
  dv.setUint32(24, sampleRate, true); dv.setUint32(28, sampleRate * nc * bps, true);
  dv.setUint16(32, nc * bps, true); dv.setUint16(34, bitDepth, true);
  str(36, 'data'); dv.setUint32(40, dataSize, true);
  let p = 44;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < nc; c++) {
      const s = Math.max(-1, Math.min(1, channels[c][i] || 0));
      if (bitDepth === 8) { out[p] = Math.round((s + 1) * 127.5); }
      else if (bitDepth === 16) dv.setInt16(p, Math.round(s < 0 ? s * 0x8000 : s * 0x7FFF), true);
      else if (bitDepth === 24) { const v = Math.round(s < 0 ? s * 0x800000 : s * 0x7FFFFF); out[p] = v & 255; out[p + 1] = (v >> 8) & 255; out[p + 2] = (v >> 16) & 255; }
      else dv.setInt32(p, Math.round(s < 0 ? s * 0x80000000 : s * 0x7FFFFFFF), true);
      p += bps;
    }
  }
  return out;
}

/** Parse a PCM WAV header: { channels, sampleRate, bitsPerSample, format, dataOffset, dataSize, duration }. */
export function parseWav(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const tag = at => String.fromCharCode(...u8.subarray(at, at + 4));
  if (u8.length < 12 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('Not a WAV file');
  let p = 12, fmt = null;
  while (p + 8 <= u8.length) {
    const id = tag(p), size = dv.getUint32(p + 4, true);
    if (id === 'fmt ') fmt = { format: dv.getUint16(p + 8, true), channels: dv.getUint16(p + 10, true), sampleRate: dv.getUint32(p + 12, true), byteRate: dv.getUint32(p + 16, true), blockAlign: dv.getUint16(p + 20, true), bitsPerSample: dv.getUint16(p + 22, true) };
    if (id === 'data') {
      if (!fmt) throw new Error('WAV data chunk before fmt chunk');
      const dataSize = Math.min(size, u8.length - p - 8);
      return { ...fmt, dataOffset: p + 8, dataSize, duration: dataSize / fmt.byteRate };
    }
    p += 8 + size + (size & 1);
  }
  throw new Error('WAV file has no data chunk');
}

/** Copy of the samples between start and end seconds. */
export function sliceChannels(channels, sampleRate, start, end) {
  const n = channels[0]?.length ?? 0;
  const a = Math.max(0, Math.min(n, Math.round(start * sampleRate)));
  const b = Math.max(a, Math.min(n, Math.round(end * sampleRate)));
  return channels.map(ch => ch.slice(a, b));
}

/** Linear fade in / fade out (seconds), in place. */
export function applyFades(channels, sampleRate, fadeIn = 0, fadeOut = 0) {
  const n = channels[0]?.length ?? 0;
  const fi = Math.min(n, Math.round(fadeIn * sampleRate)), fo = Math.min(n, Math.round(fadeOut * sampleRate));
  for (const ch of channels) {
    for (let i = 0; i < fi; i++) ch[i] *= i / fi;
    for (let i = 0; i < fo; i++) ch[n - 1 - i] *= i / fo;
  }
  return channels;
}

/** Scale so the loudest sample reaches `peak` (default 1, i.e. 0 dBFS), in place. Silence stays silent. */
export function normalize(channels, peak = 1) {
  let max = 0;
  for (const ch of channels) for (let i = 0; i < ch.length; i++) { const a = Math.abs(ch[i]); if (a > max) max = a; }
  if (max > 0) { const g = peak / max; for (const ch of channels) for (let i = 0; i < ch.length; i++) ch[i] *= g; }
  return channels;
}

/** Up/down-mix to `count` channels (1 = average of all, 2 = mono duplicated or first two). */
export function remixChannels(channels, count) {
  if (count === channels.length) return channels;
  if (count === 1) {
    const out = new Float32Array(channels[0].length);
    for (const ch of channels) for (let i = 0; i < ch.length; i++) out[i] += ch[i] / channels.length;
    return [out];
  }
  return Array.from({ length: count }, (_, c) => channels[Math.min(c, channels.length - 1)]);
}

/** Min/max pairs for drawing a waveform with `buckets` columns. */
export function peaks(samples, buckets) {
  const out = [];
  const size = samples.length / buckets;
  for (let b = 0; b < buckets; b++) {
    let lo = 0, hi = 0;
    const end = Math.min(samples.length, Math.floor((b + 1) * size));
    for (let i = Math.floor(b * size); i < end; i++) { const s = samples[i]; if (s < lo) lo = s; if (s > hi) hi = s; }
    out.push([lo, hi]);
  }
  return out;
}

/** Seconds as m:ss.mmm */
export function formatTime(sec) {
  if (!Number.isFinite(sec)) return '?';
  const m = Math.floor(sec / 60), s = sec - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

// Base64 for binary data, with data: URL support (pure, no DOM).

/** Bytes to standard Base64 (with padding). */
export function bytesToBase64(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = '';
  for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(bin);
}

/**
 * Decode Base64 text, or a data: URL, to bytes. Accepts whitespace, URL-safe Base64 and missing padding.
 * Returns { bytes, mime } where mime comes from a data: URL ('' otherwise).
 */
export function base64ToBytes(input) {
  let s = String(input ?? '').trim(), mime = '';
  const m = /^data:([^,;]*)((?:;[^,;]*)*?),/i.exec(s);
  if (m) {
    if (!/;base64/i.test(m[2])) throw new Error('This data URL is not Base64-encoded');
    mime = m[1].toLowerCase(); s = s.slice(m[0].length);
  }
  s = s.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (!s) throw new Error('Paste some Base64 text or a data: URL');
  if (/[^A-Za-z0-9+/=]/.test(s) || /=[^=]/.test(s)) throw new Error('Input contains characters that are not Base64');
  s = s.replace(/=+$/, '');
  if (s.length % 4 === 1) throw new Error('Base64 input has an impossible length (truncated?)');
  const bin = atob(s + '='.repeat((4 - s.length % 4) % 4));
  return { bytes: Uint8Array.from(bin, c => c.charCodeAt(0)), mime };
}

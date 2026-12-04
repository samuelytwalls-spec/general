// ICO writer (pure): packs PNG images into a Windows icon file. Every modern browser and Windows
// since Vista read PNG-compressed ICO entries.

/** Width and height from a PNG's IHDR chunk. */
export function pngDimensions(png) {
  const sig = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
  if (png.length < 24 || !sig.every((v, i) => png[i] === v)) throw new Error('Not a PNG image');
  const v = new DataView(png.buffer, png.byteOffset, png.byteLength);
  return { width: v.getUint32(16), height: v.getUint32(20) };
}

/** Build an .ico file from PNG byte arrays (each at most 256×256). Returns a Uint8Array. */
export function encodeIco(pngs) {
  if (!pngs.length) throw new Error('No images');
  const head = 6 + 16 * pngs.length;
  const total = head + pngs.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total), v = new DataView(out.buffer);
  v.setUint16(0, 0, true); v.setUint16(2, 1, true); v.setUint16(4, pngs.length, true);
  let offset = head;
  pngs.forEach((png, i) => {
    const { width, height } = pngDimensions(png);
    if (width > 256 || height > 256) throw new Error('ICO images can be at most 256×256');
    const e = 6 + 16 * i;
    out[e] = width & 0xFF; out[e + 1] = height & 0xFF; // 0 means 256
    out[e + 2] = 0; out[e + 3] = 0;                    // palette size, reserved
    v.setUint16(e + 4, 1, true); v.setUint16(e + 6, 32, true); // color planes, bits per pixel
    v.setUint32(e + 8, png.length, true); v.setUint32(e + 12, offset, true);
    out.set(png, offset); offset += png.length;
  });
  return out;
}

// Pure geometry for image tools: fitting, resizing, rotation bounds and crop rectangles.

/**
 * Where to draw a sw×sh source into a dw×dh target. 'cover' fills the target and crops the
 * source (centered); 'contain' fits the whole source and letterboxes; 'stretch' ignores aspect.
 * Returns drawImage arguments { sx, sy, sw, sh, dx, dy, dw, dh }.
 */
export function fitRect(sw, sh, dw, dh, mode = 'contain') {
  if (mode === 'stretch') return { sx: 0, sy: 0, sw, sh, dx: 0, dy: 0, dw, dh };
  if (mode === 'cover') {
    const s = Math.max(dw / sw, dh / sh), cw = dw / s, ch = dh / s;
    return { sx: (sw - cw) / 2, sy: (sh - ch) / 2, sw: cw, sh: ch, dx: 0, dy: 0, dw, dh };
  }
  const s = Math.min(dw / sw, dh / sh), w = sw * s, h = sh * s;
  return { sx: 0, sy: 0, sw, sh, dx: (dw - w) / 2, dy: (dh - h) / 2, dw: w, dh: h };
}

/**
 * New size for a w×h image. Give `percent`, or `width` and/or `height`; with only one of them the
 * other follows the aspect ratio. Results are whole pixels, at least 1.
 */
export function scaledSize(w, h, { width, height, percent } = {}) {
  const ok = x => Number.isFinite(x) && x > 0;
  const px = x => Math.max(1, Math.round(x));
  if (ok(percent)) return { width: px(w * percent / 100), height: px(h * percent / 100) };
  if (ok(width) && ok(height)) return { width: px(width), height: px(height) };
  if (ok(width)) return { width: px(width), height: px(width * h / w) };
  if (ok(height)) return { width: px(height * w / h), height: px(height) };
  return { width: w, height: h };
}

/** Size of the canvas that holds a w×h image rotated by `deg` degrees. */
export function rotatedSize(w, h, deg) {
  const a = deg * Math.PI / 180;
  const snap = x => Math.abs(x) < 1e-9 ? 0 : x;
  const c = Math.abs(snap(Math.cos(a))), s = Math.abs(snap(Math.sin(a)));
  return { width: Math.max(1, Math.round(w * c + h * s)), height: Math.max(1, Math.round(w * s + h * c)) };
}

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

/**
 * Crop rectangle from a drag between (x0, y0) and (x1, y1) inside a W×H image, optionally locked to
 * `aspect` (width / height). The rectangle stays anchored at the start point and inside the image.
 */
export function dragRect(x0, y0, x1, y1, W, H, aspect = 0) {
  x0 = clamp(x0, 0, W); y0 = clamp(y0, 0, H); x1 = clamp(x1, 0, W); y1 = clamp(y1, 0, H);
  let w = Math.abs(x1 - x0), h = Math.abs(y1 - y0);
  if (aspect > 0) { if (w / aspect > h) w = h * aspect; else h = w / aspect; }
  const x = x1 < x0 ? x0 - w : x0, y = y1 < y0 ? y0 - h : y0;
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
}

/**
 * Make a typed-in crop rectangle valid for a W×H image: whole pixels, at least 1×1, inside the
 * image. With `aspect`, the side the user did not edit (`changed` is 'w' or 'h') follows it and
 * both shrink if needed to fit.
 */
export function normalizeCrop({ x, y, w, h }, W, H, aspect = 0, changed = 'w') {
  x = clamp(Math.round(x) || 0, 0, W - 1); y = clamp(Math.round(y) || 0, 0, H - 1);
  w = Math.max(1, Math.round(w) || 1); h = Math.max(1, Math.round(h) || 1);
  if (aspect > 0) { if (changed === 'h') w = h * aspect; else h = w / aspect; }
  const k = Math.min(1, (W - x) / w, (H - y) / h);
  if (aspect > 0) { w *= k; h *= k; } else { w = Math.min(w, W - x); h = Math.min(h, H - y); }
  return { x, y, w: Math.max(1, Math.round(w)), h: Math.max(1, Math.round(h)) };
}

/** The largest centered rectangle of the given aspect (0 = whole image). */
export function centerCrop(W, H, aspect = 0) {
  if (!(aspect > 0)) return { x: 0, y: 0, w: W, h: H };
  let w = W, h = W / aspect;
  if (h > H) { h = H; w = H * aspect; }
  return { x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w: Math.round(w), h: Math.round(h) };
}

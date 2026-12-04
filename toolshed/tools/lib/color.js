// Pure color math (no DOM): parsing, conversions between sRGB, HSL, HSV, OKLCH and CMYK,
// WCAG 2 contrast and color harmonies. Colors are { r, g, b, a } with r, g, b in 0..255 (floats
// allowed) and a in 0..1.

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const mod = (x, n) => ((x % n) + n) % n;
/** Round to `d` decimals and drop trailing zeros. */
const fmt = (x, d = 0) => String(Number((Math.round(x * 10 ** d) / 10 ** d).toFixed(d)));

// ---------- sRGB <-> HSL / HSV / CMYK ----------
export function rgbToHsl({ r, g, b }) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  return { h: hueOf(r, g, b, max, d), s: s * 100, l: l * 100 };
}
export function hslToRgb({ h, s, l }) {
  s = clamp(s, 0, 100) / 100; l = clamp(l, 0, 100) / 100;
  const k = n => mod(n + h / 30, 12), a = s * Math.min(l, 1 - l);
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return { r: f(0) * 255, g: f(8) * 255, b: f(4) * 255 };
}
export function rgbToHsv({ r, g, b }) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  return { h: hueOf(r, g, b, max, d), s: max === 0 ? 0 : d / max * 100, v: max * 100 };
}
export function hsvToRgb({ h, s, v }) {
  s = clamp(s, 0, 100) / 100; v = clamp(v, 0, 100) / 100;
  const f = n => { const k = mod(n + h / 60, 6); return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return { r: f(5) * 255, g: f(3) * 255, b: f(1) * 255 };
}
function hueOf(r, g, b, max, d) {
  if (d === 0) return 0;
  const h = max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return mod(h * 60, 360);
}
export function rgbToCmyk({ r, g, b }) {
  r /= 255; g /= 255; b /= 255;
  const k = 1 - Math.max(r, g, b);
  if (k >= 1) return { c: 0, m: 0, y: 0, k: 100 };
  return { c: (1 - r - k) / (1 - k) * 100, m: (1 - g - k) / (1 - k) * 100, y: (1 - b - k) / (1 - k) * 100, k: k * 100 };
}
export function cmykToRgb({ c, m, y, k }) {
  const K = 1 - clamp(k, 0, 100) / 100;
  return { r: 255 * (1 - clamp(c, 0, 100) / 100) * K, g: 255 * (1 - clamp(m, 0, 100) / 100) * K, b: 255 * (1 - clamp(y, 0, 100) / 100) * K };
}

// ---------- sRGB <-> OKLab / OKLCH (Björn Ottosson's matrices) ----------
const toLinear = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const fromLinear = c => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

export function rgbToOklab({ r, g, b }) {
  const R = toLinear(r), G = toLinear(g), B = toLinear(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return {
    L: 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  };
}
/** OKLab to linear-light sRGB (may be outside 0..1 when out of gamut). */
function oklabToLinear({ L, a, b }) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ];
}
export function rgbToOklch(rgb) {
  const { L, a, b } = rgbToOklab(rgb);
  const C = Math.hypot(a, b);
  return { l: L, c: C, h: C < 1e-4 ? 0 : mod(Math.atan2(b, a) * 180 / Math.PI, 360) };
}
/**
 * OKLCH to sRGB. Colors outside the sRGB gamut keep their lightness and hue and have their chroma
 * reduced until they fit; `inGamut` reports whether that happened.
 */
export function oklchToRgb({ l, c, h }) {
  const lab = C => ({ L: clamp(l, 0, 1), a: C * Math.cos(h * Math.PI / 180), b: C * Math.sin(h * Math.PI / 180) });
  const fits = lin => lin.every(v => v >= -1e-6 && v <= 1 + 1e-6);
  let lin = oklabToLinear(lab(c)), inGamut = fits(lin);
  if (!inGamut) {
    let lo = 0, hi = c;
    for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (fits(oklabToLinear(lab(mid)))) lo = mid; else hi = mid; }
    lin = oklabToLinear(lab(lo));
  }
  const [r, g, b] = lin.map(v => clamp(fromLinear(clamp(v, 0, 1)), 0, 255));
  return { r, g, b, inGamut };
}

// ---------- parsing ----------
const NUM = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(%|deg|turn|rad)?$/i;
function num(tok, { pct = 1, hue = false } = {}) {
  const m = NUM.exec(tok);
  if (!m) throw new Error(`"${tok}" is not a number`);
  const v = parseFloat(m[1]), u = (m[2] || '').toLowerCase();
  if (u === '%') return v * pct;
  if (hue && u === 'turn') return v * 360;
  if (hue && u === 'rad') return v * 180 / Math.PI;
  return v;
}
const alphaOf = tok => tok == null ? 1 : clamp(num(tok, { pct: 0.01 }), 0, 1);

/**
 * Parse a color written as hex (#rgb, #rgba, #rrggbb, #rrggbbaa, with or without #), rgb()/rgba(),
 * hsl()/hsla(), hsv()/hsb(), oklch(), cmyk(), or three bare numbers ("255 0 0" / "255,0,0").
 * Returns { r, g, b, a } or throws.
 */
export function parseColor(input) {
  const s = String(input).trim().toLowerCase();
  if (!s) throw new Error('Enter a color');
  const hex = /^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(s);
  if (hex) {
    let x = hex[1];
    if (x.length <= 4) x = [...x].map(c => c + c).join('');
    const n = i => parseInt(x.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: x.length === 8 ? n(6) / 255 : 1 };
  }
  const fn = /^([a-z]+)\s*\((.*)\)$/.exec(s);
  const name = fn ? fn[1] : 'rgb';
  const args = (fn ? fn[2] : s).split(/[\s,/]+/).filter(Boolean);
  const need = n => { if (args.length < n || args.length > n + 1) throw new Error(`${name}() needs ${n} values${n < 4 ? ' (plus optional alpha)' : ''}`); };
  switch (name) {
    case 'rgb': case 'rgba': {
      need(3);
      const [r, g, b] = args.slice(0, 3).map(t => clamp(num(t, { pct: 2.55 }), 0, 255));
      return { r, g, b, a: alphaOf(args[3]) };
    }
    case 'hsl': case 'hsla': {
      need(3);
      const rgb = hslToRgb({ h: num(args[0], { hue: true }), s: num(args[1]), l: num(args[2]) });
      return { ...rgb, a: alphaOf(args[3]) };
    }
    case 'hsv': case 'hsva': case 'hsb': {
      need(3);
      const rgb = hsvToRgb({ h: num(args[0], { hue: true }), s: num(args[1]), v: num(args[2]) });
      return { ...rgb, a: alphaOf(args[3]) };
    }
    case 'oklch': {
      need(3);
      let l = num(args[0], { pct: 0.01 });
      if (!args[0].endsWith('%') && l > 1) l /= 100; // "62.8" means 62.8%
      const { r, g, b } = oklchToRgb({ l, c: Math.max(0, num(args[1], { pct: 0.004 })), h: num(args[2], { hue: true }) });
      return { r, g, b, a: alphaOf(args[3]) };
    }
    case 'cmyk': {
      if (args.length !== 4) throw new Error('cmyk() needs 4 values');
      const [c, m, y, k] = args.map(t => num(t));
      return { ...cmykToRgb({ c, m, y, k }), a: 1 };
    }
    default: throw new Error(`Unknown color format "${name}"`);
  }
}

// ---------- formatting ----------
const hex2 = v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0');
export const toHex = ({ r, g, b, a = 1 }) => '#' + hex2(r) + hex2(g) + hex2(b) + (a < 1 ? hex2(a * 255) : '');
const alphaSuffix = a => a < 1 ? ', ' + fmt(a, 3) : '';
export function formatColor(c, format) {
  const a = c.a ?? 1;
  switch (format) {
    case 'hex': return toHex(c);
    case 'rgb': { const v = [c.r, c.g, c.b].map(x => Math.round(x)).join(', '); return a < 1 ? `rgba(${v}${alphaSuffix(a)})` : `rgb(${v})`; }
    case 'hsl': { const { h, s, l } = rgbToHsl(c); return `hsl${a < 1 ? 'a' : ''}(${fmt(h, 1)}, ${fmt(s, 1)}%, ${fmt(l, 1)}%${alphaSuffix(a)})`; }
    case 'hsv': { const { h, s, v } = rgbToHsv(c); return `hsv(${fmt(h, 1)}, ${fmt(s, 1)}%, ${fmt(v, 1)}%)`; }
    case 'oklch': { const { l, c: C, h } = rgbToOklch(c); return `oklch(${fmt(l * 100, 2)}% ${fmt(C, 4)} ${fmt(h, 2)}${a < 1 ? ' / ' + fmt(a, 3) : ''})`; }
    case 'cmyk': { const { c: C, m, y, k } = rgbToCmyk(c); return `cmyk(${fmt(C, 1)}%, ${fmt(m, 1)}%, ${fmt(y, 1)}%, ${fmt(k, 1)}%)`; }
    default: throw new Error('Unknown format ' + format);
  }
}
export const FORMATS = ['hex', 'rgb', 'hsl', 'hsv', 'oklch', 'cmyk'];

// ---------- WCAG 2 contrast ----------
export function luminance({ r, g, b }) {
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}
/** Composite a (possibly translucent) color over an opaque background. */
export function blend(fg, bg) {
  const a = fg.a ?? 1;
  return { r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a), a: 1 };
}
export function contrastRatio(fg, bg) {
  const L1 = luminance(blend(fg, bg)), L2 = luminance(bg);
  return (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
}
/** Pass/fail per WCAG 2.x success criteria 1.4.3 / 1.4.6 / 1.4.11. Uses the unrounded ratio. */
export function wcagLevels(ratio) {
  return {
    aaNormal: ratio >= 4.5, aaLarge: ratio >= 3, aaaNormal: ratio >= 7, aaaLarge: ratio >= 4.5, uiComponents: ratio >= 3,
  };
}

// ---------- harmonies ----------
export function mix(a, b, t) {
  return { r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t, a: 1 };
}
/** Palettes derived from a base color by rotating its HSL hue, plus shades and tints. */
export function harmonies(base) {
  const hsl = rgbToHsl(base);
  const rot = (...deg) => [base, ...deg.map(d => hslToRgb({ ...hsl, h: mod(hsl.h + d, 360) }))];
  const black = { r: 0, g: 0, b: 0 }, white = { r: 255, g: 255, b: 255 };
  return {
    complementary: rot(180),
    analogous: [hslToRgb({ ...hsl, h: mod(hsl.h - 30, 360) }), base, hslToRgb({ ...hsl, h: mod(hsl.h + 30, 360) })],
    triadic: rot(120, 240),
    splitComplementary: rot(150, 210),
    tetradic: rot(90, 180, 270),
    shades: [0, 0.2, 0.4, 0.6, 0.8].map(t => mix(base, black, t)),
    tints: [0, 0.2, 0.4, 0.6, 0.8].map(t => mix(base, white, t)),
  };
}

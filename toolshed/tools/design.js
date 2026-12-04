// Tools for the 'design' category.
import { h, btn, panel, row, field, optionControls, fileDrop, loadImage, copyText, kvTable } from '../js/ui.js';
import { parseColor, formatColor, toHex, FORMATS, contrastRatio, wcagLevels, harmonies, mix } from './lib/color.js';
import { dominantColors } from './lib/color-quantize.js';

// parseColor plus CSS named colors, resolved by the browser through a 2D context.
let cx;
function readColor(s) {
  s = s.trim();
  try { return parseColor(s); } catch (e) {
    if (!/^[a-z]+$/i.test(s)) throw e;
    cx ??= document.createElement('canvas').getContext('2d');
    cx.fillStyle = '#000'; cx.fillStyle = s;
    if (cx.fillStyle === '#000000' && s.toLowerCase() !== 'black') throw new Error(`"${s}" is not a known color`);
    return parseColor(cx.fillStyle);
  }
}
const opaqueHex = c => toHex({ ...c, a: 1 });
const num = (x, d) => String(+(+x).toFixed(d));
const outBox = () => h('div', { class: 'out' });
const cssOut = out => row(h('b', {}, 'CSS'), btn('Copy', () => copyText(out.textContent)));

/** Text input accepting any color format, plus a native picker kept in sync. */
function colorField(label, value, onChange) {
  const text = h('input', { type: 'text', value, spellcheck: false, 'aria-label': label, style: 'width:16em' });
  const pick = h('input', { type: 'color', 'aria-label': label + ' picker' });
  const sync = () => { try { pick.value = opaqueHex(readColor(text.value)); } catch { /* keep last */ } };
  text.addEventListener('input', () => { sync(); onChange(); });
  pick.addEventListener('input', () => { text.value = pick.value; onChange(); });
  sync();
  return { el: h('label', { class: 'f' }, label, row(text, pick)), text, get: () => readColor(text.value), set(v) { text.value = v; sync(); } };
}

/** Clickable swatches; clicking copies the hex value. */
const swatches = (colors, extra) => h('div', { style: 'display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 14px' }, colors.map(c => {
  const hex = opaqueHex(c);
  return h('button', { type: 'button', class: 'btn', title: 'Copy ' + hex, 'data-hex': hex, onclick: () => copyText(hex), style: 'display:flex;flex-direction:column;align-items:center;gap:4px;padding:6px' },
    h('span', { style: `display:block;width:72px;height:48px;border-radius:6px;border:1px solid var(--border);background:${hex}` }),
    h('code', {}, hex), extra ? extra(c) : '');
}));

const HARMONY_NAMES = { complementary: 'Complementary', analogous: 'Analogous', triadic: 'Triadic', splitComplementary: 'Split complementary', tetradic: 'Tetradic', shades: 'Shades', tints: 'Tints' };
const RATIOS = [[1.067, 'Minor second'], [1.125, 'Major second'], [1.2, 'Minor third'], [1.25, 'Major third'], [1.333, 'Perfect fourth'], [1.414, 'Augmented fourth'], [1.5, 'Perfect fifth'], [1.618, 'Golden ratio']];

export default [
  {
    id: 'color-convert', name: 'Color Converter', desc: 'Convert a color between HEX, RGB, HSL, HSV, OKLCH and CMYK.',
    keywords: ['hex', 'rgb', 'hsl', 'hsv', 'oklch', 'cmyk', 'picker'],
    render(el) {
      const err = h('div', { class: 'err' }), sw = h('div', { class: 'swatch', style: 'height:120px' }), list = h('div');
      const f = colorField('Color', '#3b82f6', update);
      function update() {
        try {
          const c = f.get(); err.textContent = ''; sw.style.background = formatColor(c, 'rgb');
          list.replaceChildren(kvTable(FORMATS.map(k => { const v = formatColor(c, k); return [k.toUpperCase(), row(h('code', { 'data-format': k }, v), btn('Copy', () => copyText(v)))]; })));
        } catch (e) { err.textContent = e.message; list.replaceChildren(); }
      }
      el.append(panel(f.el, h('p', { class: 'muted' }, 'Accepts hex, rgb(), hsl(), hsv(), oklch(), cmyk(), three numbers or a CSS color name.'), sw, err), panel(list));
      update();
    },
  },
  {
    id: 'contrast', name: 'Contrast Checker', desc: 'Check the WCAG contrast ratio between text and background colors.',
    keywords: ['wcag', 'accessibility', 'a11y', 'aa', 'aaa'],
    render(el) {
      const fg = colorField('Foreground', '#1f2937', update), bg = colorField('Background', '#ffffff', update);
      const ratio = h('div', { 'data-testid': 'ratio', style: 'font-size:2.2rem;font-weight:700' }), levels = h('div'), err = h('div', { class: 'err' });
      const sample = h('div', { style: 'padding:16px;border-radius:8px;border:1px solid var(--border)' },
        h('p', { style: 'font-size:24px;font-weight:700;margin:0 0 8px' }, 'Large text sample (24px bold)'),
        h('p', { style: 'margin:0' }, 'Normal text sample: the quick brown fox jumps over the lazy dog.'));
      const pf = ok => h('b', { style: ok ? '' : 'color:var(--danger)' }, ok ? 'Pass' : 'Fail');
      function update() {
        try {
          const f = fg.get(), b = { ...bg.get(), a: 1 }; // the background is treated as opaque
          const r = contrastRatio(f, b), L = wcagLevels(r);
          err.textContent = '';
          ratio.textContent = (Math.floor(r * 100 + 1e-6) / 100).toFixed(2) + ':1';
          levels.replaceChildren(kvTable([['AA normal text (4.5:1)', pf(L.aaNormal)], ['AA large text (3:1)', pf(L.aaLarge)], ['AAA normal text (7:1)', pf(L.aaaNormal)], ['AAA large text (4.5:1)', pf(L.aaaLarge)], ['UI components (3:1)', pf(L.uiComponents)]]));
          sample.style.color = formatColor(f, 'rgb'); sample.style.background = formatColor(b, 'rgb');
        } catch (e) { err.textContent = e.message; ratio.textContent = '–'; levels.replaceChildren(); }
      }
      const swap = btn('Swap', () => { const t = fg.text.value; fg.set(bg.text.value); bg.set(t); update(); });
      el.append(panel(row(fg.el, bg.el, swap), err), panel(ratio, levels), panel(sample));
      update();
    },
  },
  {
    id: 'gradient', name: 'Gradient Generator', desc: 'Build linear, radial and conic CSS gradients with up to five stops.',
    keywords: ['css', 'linear-gradient', 'radial', 'conic', 'background'],
    render(el) {
      const stops = [['#3b82f6', 0], ['#ec4899', 100]];
      const opts = optionControls([
        { id: 'type', label: 'Type', type: 'select', options: [['linear', 'Linear'], ['radial', 'Radial'], ['conic', 'Conic']] },
        { id: 'angle', label: 'Angle (deg)', type: 'number', value: 90, min: 0, max: 360, width: '6em' }], update);
      const stopsEl = h('div'), out = outBox();
      const prev = h('div', { 'data-testid': 'preview', style: 'height:180px;border-radius:8px;border:1px solid var(--border)' });
      const add = btn('Add stop', () => {
        const [a, b] = stops.slice(-2);
        stops.splice(stops.length - 1, 0, [opaqueHex(mix(parseColor(a[0]), parseColor(b[0]), 0.5)), Math.round((a[1] + b[1]) / 2)]);
        drawStops(); update();
      });
      function drawStops() {
        stopsEl.replaceChildren(...stops.map((s, i) => row(
          field(`Stop ${i + 1} color`, h('input', { type: 'color', value: s[0], oninput: e => { s[0] = e.target.value; update(); } })),
          field(`Stop ${i + 1} position (%)`, h('input', { type: 'number', min: 0, max: 100, value: s[1], style: 'width:6em', oninput: e => { s[1] = Number(e.target.value) || 0; update(); } })),
          h('button', { class: 'btn', type: 'button', disabled: stops.length <= 2, onclick: () => { stops.splice(i, 1); drawStops(); update(); } }, 'Remove'))));
        add.disabled = stops.length >= 5;
      }
      function update() {
        const { type, angle } = opts.values(), deg = Number.isFinite(angle) ? angle : 0;
        const list = [...stops].sort((a, b) => a[1] - b[1]).map(([c, p]) => `${c} ${p}%`).join(', ');
        const g = type === 'radial' ? `radial-gradient(circle, ${list})` : type === 'conic' ? `conic-gradient(from ${deg}deg, ${list})` : `linear-gradient(${deg}deg, ${list})`;
        prev.style.background = g; out.textContent = `background: ${g};`;
      }
      el.append(panel(opts.el, stopsEl, add), panel(prev), panel(cssOut(out), out));
      drawStops(); update();
    },
  },
  {
    id: 'palette', name: 'Palette Generator', desc: 'Color harmonies from a base color, or the dominant colors of an image.',
    keywords: ['harmony', 'complementary', 'triadic', 'scheme', 'extract', 'dominant'], accepts: ['image/*'],
    render(el, ctx) {
      const err = h('div', { class: 'err' }), out = h('div');
      const base = colorField('Base color', '#3b82f6', update);
      function update() {
        try { const hs = harmonies(base.get()); err.textContent = ''; out.replaceChildren(...Object.entries(hs).map(([k, cs]) => h('div', { 'data-harmony': k }, h('b', {}, HARMONY_NAMES[k] ?? k), swatches(cs)))); }
        catch (e) { err.textContent = e.message; out.replaceChildren(); }
      }
      // Image extraction: downscale to at most 200px, then quantize.
      let pixels = null;
      const err2 = h('div', { class: 'err' }), found = h('div', { 'data-testid': 'extracted' });
      const k = optionControls([{ id: 'k', label: 'Colors', type: 'number', value: 5, min: 3, max: 10, width: '5em' }], extract);
      function extract() {
        if (!pixels) return;
        const n = Math.min(10, Math.max(3, Math.round(k.values().k) || 5));
        found.replaceChildren(swatches(dominantColors(pixels, n), c => h('small', { class: 'muted' }, num(c.share * 100, 1) + '%')));
      }
      const drop = fileDrop(async ([file]) => {
        try {
          const img = await loadImage(file), s = Math.min(1, 200 / Math.max(img.naturalWidth, img.naturalHeight));
          const c = h('canvas', { width: Math.max(1, Math.round(img.naturalWidth * s)), height: Math.max(1, Math.round(img.naturalHeight * s)) });
          const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height);
          pixels = g.getImageData(0, 0, c.width, c.height).data; err2.textContent = ''; extract();
        } catch (e) { err2.textContent = e.message; pixels = null; found.replaceChildren(); }
      }, { accept: 'image/*', label: 'Drop an image to extract its colors, or', ctx });
      el.append(panel(base.el, err, out), panel(h('b', {}, 'Colors from an image'), drop, k.el, err2, found));
      update();
    },
  },
  {
    id: 'box-shadow', name: 'Box Shadow', desc: 'Design layered CSS box shadows with a live preview.',
    keywords: ['css', 'shadow', 'elevation', 'drop shadow'],
    render(el) {
      const layers = [], list = h('div'), out = outBox();
      const prev = h('div', { 'data-testid': 'preview', style: 'width:200px;height:120px;margin:40px auto;background:var(--panel);border:1px solid var(--border);border-radius:12px' });
      const addLayer = () => {
        const o = optionControls([
          { id: 'x', label: 'X', type: 'number', value: 0, width: '5em' }, { id: 'y', label: 'Y', type: 'number', value: 8, width: '5em' },
          { id: 'blur', label: 'Blur', type: 'number', value: 24, min: 0, width: '5em' }, { id: 'spread', label: 'Spread', type: 'number', value: 0, width: '5em' },
          { id: 'color', label: 'Color', type: 'color', value: '#000000' },
          { id: 'opacity', label: 'Opacity', type: 'number', value: 0.25, min: 0, max: 1, step: 0.05, width: '5em' },
          { id: 'inset', label: 'Inset', type: 'checkbox' }], update);
        const L = { o };
        L.el = h('div', { style: 'border-bottom:1px solid var(--border);padding-bottom:8px;margin-bottom:8px' }, row(o.el, btn('Remove', () => {
          if (layers.length < 2) return;
          layers.splice(layers.indexOf(L), 1); L.el.remove(); update();
        })));
        layers.push(L); list.append(L.el); update();
      };
      function update() {
        const px = x => (Number.isFinite(x) ? x : 0) + 'px';
        const css = layers.map(({ o }) => {
          const v = o.values(), a = Number.isFinite(v.opacity) ? Math.min(1, Math.max(0, v.opacity)) : 1;
          return `${v.inset ? 'inset ' : ''}${px(v.x)} ${px(v.y)} ${px(v.blur)} ${px(v.spread)} ${formatColor({ ...parseColor(v.color), a }, 'rgb')}`;
        }).join(', ');
        prev.style.boxShadow = css; out.textContent = `box-shadow: ${css};`;
      }
      el.append(panel(list, btn('Add layer', addLayer)), panel(prev), panel(cssOut(out), out));
      addLayer();
    },
  },
  {
    id: 'border-radius', name: 'Border Radius', desc: 'Set each corner radius with a live preview and CSS output.',
    keywords: ['css', 'rounded corners', 'radius'],
    render(el) {
      const link = h('input', { type: 'checkbox', checked: true });
      const unit = h('select', {}, h('option', { value: 'px' }, 'px'), h('option', { value: '%' }, '%'));
      const corners = ['Top left', 'Top right', 'Bottom right', 'Bottom left'].map(n => [n, h('input', { type: 'number', min: 0, value: 16, style: 'width:6em' })]);
      const inputs = corners.map(c => c[1]), out = outBox();
      const prev = h('div', { 'data-testid': 'preview', style: 'width:240px;height:160px;margin:24px auto;background:var(--accent)' });
      inputs.forEach(i => i.addEventListener('input', () => { if (link.checked) inputs.forEach(j => { j.value = i.value; }); update(); }));
      link.addEventListener('change', () => { if (link.checked) inputs.forEach(j => { j.value = inputs[0].value; }); update(); });
      unit.addEventListener('change', update);
      function update() {
        const vals = inputs.map(i => Math.max(0, Number(i.value) || 0) + unit.value);
        const v = vals.every(x => x === vals[0]) ? vals[0] : vals.join(' ');
        prev.style.borderRadius = v; out.textContent = `border-radius: ${v};`;
      }
      el.append(panel(row(...corners.map(([n, i]) => field(n, i)), field('Unit', unit), h('label', { class: 'chk' }, link, 'Link corners'))), panel(prev), panel(cssOut(out), out));
      update();
    },
  },
  {
    id: 'type-scale', name: 'Type Scale', desc: 'Generate a modular type scale with CSS custom properties.',
    keywords: ['typography', 'font size', 'modular scale', 'css variables'],
    render(el) {
      const opts = optionControls([
        { id: 'base', label: 'Base size (px)', type: 'number', value: 16, min: 1, width: '6em' },
        { id: 'ratio', label: 'Ratio', type: 'select', value: '1.25', options: [...RATIOS.map(([r, n]) => [String(r), `${r} – ${n}`]), ['custom', 'Custom']] },
        { id: 'custom', label: 'Custom value', type: 'number', value: 1.3, min: 1, step: 0.001, width: '6em' },
        { id: 'up', label: 'Steps up', type: 'number', value: 5, min: 0, max: 12, width: '5em' },
        { id: 'down', label: 'Steps down', type: 'number', value: 2, min: 0, max: 6, width: '5em' },
        { id: 'text', label: 'Sample text', type: 'text', value: 'The quick brown fox' }], update);
      const err = h('div', { class: 'err' }), list = h('div', { 'data-testid': 'scale' }), out = outBox();
      function update() {
        const v = opts.values(), custom = v.ratio === 'custom';
        opts.inputs.custom.closest('label').style.display = custom ? '' : 'none';
        const r = custom ? v.custom : Number(v.ratio);
        const up = Math.min(12, Math.max(0, Math.round(v.up) || 0)), down = Math.min(6, Math.max(0, Math.round(v.down) || 0));
        if (!(v.base > 0) || !(r > 0)) { err.textContent = 'Base size and ratio must be positive numbers'; list.replaceChildren(); out.textContent = ''; return; }
        err.textContent = '';
        const steps = Array.from({ length: up + down + 1 }, (_, i) => up - i).map(i => [i, v.base * r ** i]);
        list.replaceChildren(...steps.map(([i, px]) => h('div', { style: 'display:flex;gap:12px;align-items:baseline;padding:4px 0;border-bottom:1px solid var(--border);overflow:hidden' },
          h('code', { style: 'flex:none;min-width:15em' }, `step ${i} · ${num(px, 2)}px · ${num(px / 16, 4)}rem`),
          h('span', { style: `font-size:${px}px;line-height:1.2;white-space:nowrap` }, v.text))));
        out.textContent = ':root {\n' + steps.map(([i, px]) => `  --step-${i}: ${num(px / 16, 4)}rem; /* ${num(px, 2)}px */`).join('\n') + '\n}';
      }
      el.append(panel(opts.el, err), panel(list), panel(cssOut(out), out));
      update();
    },
  },
];

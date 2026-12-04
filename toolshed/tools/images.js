// Tools for the 'images' category. Everything is decoded and re-encoded with the browser's canvas.
import { h, btn, panel, row, field, fileDrop, download, kvTable, table, formatBytes, baseName, copyText, loadImage, canvasToBlob, readDataURL, optionControls } from '../js/ui.js';
import { scaledSize, rotatedSize, dragRect, normalizeCrop, centerCrop } from './lib/img-geom.js';
import { inspectImage, metadataSummary, exifRows } from './lib/img-exif.js';
import { encodeIco } from './lib/img-ico.js';
import { createZip } from './lib/zip.js';

const ACCEPT = 'image/*';
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/avif': 'avif' };
const FORMATS = [['image/png', 'PNG'], ['image/jpeg', 'JPEG'], ['image/webp', 'WebP']];
const LOSSY = t => t !== 'image/png';
const status = () => ({ out: h('div', { class: 'out', 'aria-live': 'polite' }), err: h('div', { class: 'err' }) });
const bytesOf = async blob => new Uint8Array(await blob.arrayBuffer());
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const sameFormat = type => (EXT[type] && type !== 'image/avif' ? type : 'image/png');
const canvas = (w, hh) => h('canvas', { width: w, height: hh });
const ctx2d = c => { const g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; return g; };
const pct = (a, b) => { const p = Math.round((1 - b / a) * 100); return p >= 0 ? `${p}% saved` : `${-p}% larger`; };

/** Whether this browser's canvas can encode `type` (unsupported types silently fall back to PNG). */
const canEncode = type => new Promise(res => canvas(1, 1).toBlob(b => res(b?.type === type), type));

/** Draw `src` (sw×sh) at tw×th with high-quality smoothing, halving step by step for big downscales. */
function resample(src, sw, sh, tw, th) {
  let cur = src, w = sw, hh = sh;
  while (w / 2 >= tw && hh / 2 >= th) {
    const c = canvas(Math.round(w / 2), Math.round(hh / 2));
    ctx2d(c).drawImage(cur, 0, 0, w, hh, 0, 0, c.width, c.height);
    cur = c; w = c.width; hh = c.height;
  }
  const out = canvas(tw, th);
  ctx2d(out).drawImage(cur, 0, 0, w, hh, 0, 0, tw, th);
  return out;
}

/** Encode a canvas; JPEG has no alpha, so it is flattened onto `bg` first. */
function encode(c, type, quality = 0.92, bg = '#ffffff') {
  if (type === 'image/jpeg') {
    const f = canvas(c.width, c.height), g = f.getContext('2d');
    g.fillStyle = bg; g.fillRect(0, 0, f.width, f.height); g.drawImage(c, 0, 0);
    c = f;
  }
  return canvasToBlob(c, type, LOSSY(type) ? quality : undefined);
}

const formatSelect = (type, label = 'Format') => ({ id: 'format', label, type: 'select', options: FORMATS, value: sameFormat(type) });
const imgPreview = blob => h('img', { class: 'preview', src: URL.createObjectURL(blob), alt: 'Preview', style: 'max-height:360px' });

/** Single-image tool: a drop zone, then setup(img, file, work, err) builds the controls. */
function singleImage(el, ctx, setup) {
  const work = h('div'), { err } = status();
  el.append(fileDrop(async ([file]) => {
    err.textContent = ''; work.replaceChildren();
    try { await setup(await loadImage(file), file, work, err); } catch (e) { err.textContent = e.message || String(e); }
  }, { accept: ACCEPT, ctx, label: 'Drop an image here or' }), work, err);
}

export default [
  {
    id: 'image-convert', name: 'Image Converter', desc: 'Convert images between PNG, JPEG, WebP and AVIF, one or many at a time.',
    keywords: ['png to jpg', 'jpg to png', 'webp', 'avif', 'format', 'batch'], accepts: ['image/*'],
    render(el, ctx) {
      const { out, err } = status();
      let files = [], results = [];
      const list = h('div', {}, h('p', { class: 'muted' }, 'No images yet.'));
      const opts = optionControls([
        { id: 'format', label: 'Output format', type: 'select', options: FORMATS, value: 'image/webp' },
        { id: 'quality', label: 'Quality (lossy)', type: 'range', min: 1, max: 100, value: 85 },
        { id: 'bg', label: 'JPEG background', type: 'color', value: '#ffffff' },
      ]);
      canEncode('image/avif').then(ok => { if (ok) opts.inputs.format.append(h('option', { value: 'image/avif' }, 'AVIF')); });
      const zipBtn = btn('Download all as ZIP', async () => {
        const zip = await createZip(await Promise.all(results.map(async r => ({ name: r.name, data: await bytesOf(r.blob) }))), { method: 'store' });
        download(new Blob([zip], { type: 'application/zip' }), 'converted.zip');
      });
      const draw = () => list.replaceChildren(table([['File', 'Before', 'After', 'Change', ''], ...files.map((f, i) => {
        const r = results[i];
        return [f.name, formatBytes(f.size), r ? formatBytes(r.blob.size) : '', r ? pct(f.size, r.blob.size) : '', r ? btn('Download', () => download(r.blob, r.name)) : ''];
      })]), results.length > 1 ? row(zipBtn) : '');
      const go = btn('Convert', async () => {
        err.textContent = ''; out.textContent = ''; results = [];
        if (!files.length) { err.textContent = 'Add at least one image'; return; }
        go.disabled = true;
        const { format, quality, bg } = opts.values(), names = new Set();
        try {
          for (const f of files) {
            const img = await loadImage(f).catch(() => { throw new Error(`Could not decode ${f.name}`); });
            const c = canvas(img.naturalWidth, img.naturalHeight);
            c.getContext('2d').drawImage(img, 0, 0);
            let name = `${baseName(f.name)}.${EXT[format]}`;
            for (let n = 2; names.has(name); n++) name = `${baseName(f.name)}-${n}.${EXT[format]}`;
            names.add(name);
            results.push({ name, blob: await encode(c, format, quality / 100, bg) });
          }
          out.textContent = `Converted ${results.length} image${results.length === 1 ? '' : 's'}`;
        } catch (e) { err.textContent = e.message; } finally { go.disabled = false; draw(); }
      }, true);
      el.append(fileDrop(fs => { files = fs; results = []; err.textContent = ''; draw(); }, { accept: ACCEPT, multiple: true, ctx, label: 'Drop images here or' }),
        panel(opts.el, row(go)), list, err, out);
    },
  },
  {
    id: 'image-compress', name: 'Image Compressor', desc: 'Shrink a photo with a live quality preview and see how many bytes you save.',
    keywords: ['reduce size', 'optimize', 'jpeg quality', 'smaller'], accepts: ['image/*'],
    render(el, ctx) {
      singleImage(el, ctx, (img, file, work, err) => {
        const { out } = status();
        const view = h('div');
        let result = null;
        const run = debounce(async () => {
          const o = opts.values();
          const W = img.naturalWidth, H = img.naturalHeight;
          const size = o.edge > 0 && Math.max(W, H) > o.edge ? scaledSize(W, H, W >= H ? { width: o.edge } : { height: o.edge }) : { width: W, height: H };
          try {
            const blob = await encode(resample(img, W, H, size.width, size.height), o.format, o.quality / 100);
            result = { blob, name: `${baseName(file.name)}-compressed.${EXT[o.format]}` };
            view.replaceChildren(imgPreview(blob));
            out.textContent = `${formatBytes(file.size)} → ${formatBytes(blob.size)} (${pct(file.size, blob.size)}), ${size.width}×${size.height}`;
            err.textContent = '';
          } catch (e) { err.textContent = e.message; }
        }, 200);
        const opts = optionControls([
          { id: 'format', label: 'Format', type: 'select', options: FORMATS.slice(1), value: file.type === 'image/webp' ? 'image/webp' : 'image/jpeg' },
          { id: 'quality', label: 'Quality', type: 'range', min: 1, max: 100, value: 75 },
          { id: 'edge', label: 'Max long edge (px, optional)', type: 'number', min: 1, placeholder: 'none' },
        ], run);
        work.append(panel(opts.el, out, row(btn('Download', () => result && download(result.blob, result.name), true))), view);
        run();
      });
    },
  },
  {
    id: 'image-resize', name: 'Image Resizer', desc: 'Resize an image by pixels or percent with high-quality smoothing.',
    keywords: ['scale', 'dimensions', 'shrink', 'enlarge', 'thumbnail'], accepts: ['image/*'],
    render(el, ctx) {
      singleImage(el, ctx, (img, file, work, err) => {
        const W = img.naturalWidth, H = img.naturalHeight;
        const { out } = status();
        const opts = optionControls([
          { id: 'width', label: 'Width', type: 'number', min: 1, value: W, width: '7em' },
          { id: 'height', label: 'Height', type: 'number', min: 1, value: H, width: '7em' },
          { id: 'keep', label: 'Keep aspect ratio', type: 'checkbox', value: true },
          { id: 'percent', label: 'Or percent', type: 'number', min: 1, placeholder: '%', width: '6em' },
          formatSelect(file.type),
        ], () => show());
        const { width: wi, height: hi, percent: pi } = opts.inputs;
        const size = () => { const o = opts.values(); return o.percent > 0 ? scaledSize(W, H, { percent: o.percent }) : scaledSize(W, H, { width: o.width, height: o.height }); };
        const show = () => { const s = size(); out.textContent = `${W}×${H} → ${s.width}×${s.height}`; };
        const follow = (src, dst, key) => src.addEventListener('input', () => {
          pi.value = '';
          if (opts.values().keep && Number(src.value) > 0) dst.value = scaledSize(W, H, { [key]: Number(src.value) })[key === 'width' ? 'height' : 'width'];
          show();
        });
        follow(wi, hi, 'width'); follow(hi, wi, 'height');
        const go = btn('Resize and download', async () => {
          err.textContent = '';
          try {
            const s = size(), { format } = opts.values();
            download(await encode(resample(img, W, H, s.width, s.height), format), `${baseName(file.name)}-${s.width}x${s.height}.${EXT[format]}`);
          } catch (e) { err.textContent = e.message; }
        }, true);
        work.append(panel(opts.el, out, row(go)));
        show();
      });
    },
  },
  {
    id: 'image-crop', name: 'Image Cropper', desc: 'Crop an image by dragging a box or typing exact pixels, with aspect presets.',
    keywords: ['cut', 'trim', 'aspect ratio', 'square'], accepts: ['image/*'],
    render(el, ctx) {
      singleImage(el, ctx, (img, file, work, err) => {
        const W = img.naturalWidth, H = img.naturalHeight, s = Math.min(1, 900 / Math.max(W, H));
        const view = canvas(Math.max(1, Math.round(W * s)), Math.max(1, Math.round(H * s)));
        view.className = 'preview';
        view.setAttribute('aria-label', 'Crop area');
        view.style.cssText = `width:${Math.max(view.width, 320)}px;max-width:100%;cursor:crosshair;touch-action:none`;
        let rect = { x: 0, y: 0, w: W, h: H };
        const ASPECTS = [['0', 'Free'], ['1', '1:1'], [String(4 / 3), '4:3'], [String(3 / 2), '3:2'], [String(16 / 9), '16:9'], [String(9 / 16), '9:16']];
        const num = (id, label) => ({ id, label, type: 'number', min: id === 'x' || id === 'y' ? 0 : 1, width: '6em' });
        const opts = optionControls([{ id: 'aspect', label: 'Aspect', type: 'select', options: ASPECTS }, num('x', 'X'), num('y', 'Y'), num('w', 'Width'), num('h', 'Height'), formatSelect(file.type)]);
        const aspect = () => Number(opts.inputs.aspect.value);
        const { out } = status();
        const draw = () => {
          const g = view.getContext('2d');
          g.clearRect(0, 0, view.width, view.height); g.drawImage(img, 0, 0, view.width, view.height);
          g.fillStyle = 'rgba(0,0,0,.5)';
          const [x, y, w, hh] = [rect.x * s, rect.y * s, rect.w * s, rect.h * s];
          g.fillRect(0, 0, view.width, y); g.fillRect(0, y + hh, view.width, view.height - y - hh);
          g.fillRect(0, y, x, hh); g.fillRect(x + w, y, view.width - x - w, hh);
          g.strokeStyle = '#fff'; g.lineWidth = 1; g.strokeRect(x + .5, y + .5, Math.max(0, w - 1), Math.max(0, hh - 1));
          for (const k of ['x', 'y', 'w', 'h']) opts.inputs[k].value = rect[k];
          out.textContent = `${rect.w}×${rect.h} at ${rect.x}, ${rect.y}`;
        };
        const set = r => { rect = r; draw(); };
        for (const k of ['x', 'y', 'w', 'h']) opts.inputs[k].addEventListener('change', () => set(normalizeCrop(
          { x: +opts.inputs.x.value, y: +opts.inputs.y.value, w: +opts.inputs.w.value, h: +opts.inputs.h.value }, W, H, aspect(), k === 'h' ? 'h' : 'w')));
        opts.inputs.aspect.addEventListener('change', () => set(centerCrop(W, H, aspect())));
        const toImage = e => { const b = view.getBoundingClientRect(); return [(e.clientX - b.left) * W / b.width, (e.clientY - b.top) * H / b.height]; };
        let start = null;
        view.addEventListener('pointerdown', e => { view.setPointerCapture(e.pointerId); start = toImage(e); });
        view.addEventListener('pointermove', e => {
          if (!start) return;
          const r = dragRect(...start, ...toImage(e), W, H, aspect());
          if (r.w >= 1 && r.h >= 1) set(r);
        });
        const end = () => { start = null; };
        view.addEventListener('pointerup', end); view.addEventListener('pointercancel', end);
        const go = btn('Crop and download', async () => {
          err.textContent = '';
          try {
            const c = canvas(rect.w, rect.h), { format } = opts.values();
            c.getContext('2d').drawImage(img, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
            download(await encode(c, format), `${baseName(file.name)}-cropped.${EXT[format]}`);
          } catch (e) { err.textContent = e.message; }
        }, true);
        work.append(panel(opts.el, out, row(go)), view);
        draw();
      });
    },
  },
  {
    id: 'image-rotate', name: 'Rotate & Flip', desc: 'Rotate by 90° steps or any angle, and flip horizontally or vertically.',
    keywords: ['turn', 'mirror', 'orientation', 'straighten'], accepts: ['image/*'],
    render(el, ctx) {
      singleImage(el, ctx, (img, file, work, err) => {
        const W = img.naturalWidth, H = img.naturalHeight, s = Math.min(1, 600 / Math.max(W, H));
        const small = resample(img, W, H, Math.max(1, Math.round(W * s)), Math.max(1, Math.round(H * s)));
        const view = h('canvas', { class: 'preview', 'aria-label': 'Preview' });
        const { out } = status();
        const opts = optionControls([
          { id: 'angle', label: 'Angle (°)', type: 'number', value: 0, step: 1, width: '6em' },
          { id: 'flipH', label: 'Flip horizontal', type: 'checkbox' },
          { id: 'flipV', label: 'Flip vertical', type: 'checkbox' },
          { id: 'fill', label: 'Corners', type: 'select', options: [['transparent', 'Transparent'], ['color', 'Color']] },
          { id: 'bg', label: 'Color', type: 'color', value: '#ffffff' },
          formatSelect(file.type),
        ], () => draw());
        const render = (src, w, hh, target) => {
          const o = opts.values(), a = o.angle || 0, size = rotatedSize(w, hh, a);
          const c = target || canvas(0, 0); c.width = size.width; c.height = size.height;
          const g = ctx2d(c);
          if (o.fill === 'color') { g.fillStyle = o.bg; g.fillRect(0, 0, c.width, c.height); }
          g.translate(c.width / 2, c.height / 2); g.rotate(a * Math.PI / 180); g.scale(o.flipH ? -1 : 1, o.flipV ? -1 : 1);
          g.drawImage(src, -w / 2, -hh / 2, w, hh);
          return c;
        };
        const draw = () => { render(small, small.width, small.height, view); const z = rotatedSize(W, H, opts.values().angle || 0); out.textContent = `Output ${z.width}×${z.height}`; };
        const turn = d => { opts.inputs.angle.value = (((Number(opts.inputs.angle.value) || 0) + d) % 360 + 360) % 360; draw(); };
        const go = btn('Download', async () => {
          err.textContent = '';
          try { const { format, fill, bg } = opts.values(); download(await encode(render(img, W, H), format, 0.92, fill === 'color' ? bg : '#ffffff'), `${baseName(file.name)}-rotated.${EXT[format]}`); }
          catch (e) { err.textContent = e.message; }
        }, true);
        work.append(panel(row(btn('Rotate left 90°', () => turn(-90)), btn('Rotate right 90°', () => turn(90))), opts.el, out, row(go)), view);
        draw();
      });
    },
  },
  {
    id: 'image-adjust', name: 'Image Filters', desc: 'Adjust brightness, contrast, saturation and hue, or apply blur, grayscale, sepia and invert.',
    keywords: ['brightness', 'contrast', 'saturation', 'grayscale', 'black and white', 'sepia', 'invert', 'blur', 'effects'], accepts: ['image/*'],
    render(el, ctx) {
      singleImage(el, ctx, (img, file, work, err) => {
        const W = img.naturalWidth, H = img.naturalHeight, s = Math.min(1, 700 / Math.max(W, H));
        const view = canvas(Math.max(1, Math.round(W * s)), Math.max(1, Math.round(H * s)));
        Object.assign(view, { className: 'preview' }); view.setAttribute('aria-label', 'Preview');
        const SPECS = [
          ['brightness', 'Brightness', 0, 200, 100, '%'], ['contrast', 'Contrast', 0, 200, 100, '%'], ['saturate', 'Saturation', 0, 200, 100, '%'],
          ['hue-rotate', 'Hue', 0, 360, 0, 'deg'], ['blur', 'Blur', 0, 20, 0, 'px'],
          ['grayscale', 'Grayscale', 0, 100, 0, '%'], ['sepia', 'Sepia', 0, 100, 0, '%'], ['invert', 'Invert', 0, 100, 0, '%'],
        ];
        const opts = optionControls(SPECS.map(([id, label, min, max, value]) => ({ id, label, type: 'range', min, max, value })), () => draw());
        const fmt = optionControls([formatSelect(file.type)]);
        const filter = (scale = 1) => {
          const o = opts.values();
          return SPECS.filter(([id, , , , def]) => o[id] !== def).map(([id, , , , , unit]) => `${id}(${id === 'blur' ? o[id] * scale : o[id]}${unit})`).join(' ') || 'none';
        };
        const paint = (c, scale) => { const g = ctx2d(c); g.clearRect(0, 0, c.width, c.height); g.filter = filter(scale); g.drawImage(img, 0, 0, c.width, c.height); return c; };
        const draw = () => paint(view, s);
        const reset = () => { SPECS.forEach(([id, , , , def]) => { opts.inputs[id].value = def; }); draw(); };
        const go = btn('Download', async () => {
          err.textContent = '';
          try { const { format } = fmt.values(); download(await encode(paint(canvas(W, H), 1), format), `${baseName(file.name)}-edited.${EXT[format]}`); }
          catch (e) { err.textContent = e.message; }
        }, true);
        work.append(panel(opts.el, row(btn('Reset', reset)), fmt.el, row(go)), view);
        draw();
      });
    },
  },
  {
    id: 'image-metadata', name: 'Image Metadata', desc: 'See EXIF, GPS, camera and other metadata stored in a photo.',
    keywords: ['exif', 'gps', 'camera', 'location', 'xmp', 'icc', 'info'], accepts: ['image/*'],
    render(el, ctx) {
      const work = h('div'), { err } = status();
      el.append(fileDrop(async ([file]) => {
        err.textContent = ''; work.replaceChildren();
        try {
          const info = inspectImage(new Uint8Array(await file.arrayBuffer()));
          const img = await loadImage(file).catch(() => null);
          const w = img?.naturalWidth || info.width, hh = img?.naturalHeight || info.height;
          const found = metadataSummary(info);
          work.append(panel(kvTable([
            ['File name', file.name], ['Type', file.type || info.format], ['Size', formatBytes(file.size)],
            ['Dimensions', w ? `${w}×${hh}` : 'unknown'], ['Metadata found', found.length ? found.join(', ') : 'None'],
          ])));
          const rows = exifRows(info.exif);
          if (rows.length) work.append(panel(h('h3', {}, 'EXIF'), kvTable(rows)));
          const texts = info.text.filter(t => t.text != null).map(t => [t.keyword, t.text]);
          if (info.comment) texts.push(['Comment', info.comment]);
          if (texts.length) work.append(panel(h('h3', {}, 'Text'), kvTable(texts)));
        } catch (e) { err.textContent = e.message; }
      }, { accept: ACCEPT, ctx, label: 'Drop an image here or' }), work, err);
    },
  },
  {
    id: 'image-strip-metadata', name: 'Remove Metadata', desc: 'Strip EXIF, GPS location and other hidden data from a photo before sharing it.',
    keywords: ['exif remover', 'privacy', 'gps', 'clean', 'scrub', 'location'], accepts: ['image/*'],
    render(el, ctx) {
      singleImage(el, ctx, async (img, file, work, err) => {
        const found = metadataSummary(inspectImage(new Uint8Array(await file.arrayBuffer())));
        const type = sameFormat(file.type), { out } = status();
        const go = btn('Remove metadata and download', async () => {
          err.textContent = ''; out.textContent = '';
          try {
            const c = canvas(img.naturalWidth, img.naturalHeight);
            c.getContext('2d').drawImage(img, 0, 0);
            const blob = await encode(c, type, 0.92);
            download(blob, `${baseName(file.name)}-clean.${EXT[type]}`);
            // Chrome's JPEG and WebP encoders write their own sRGB color profile; it is not the original's and holds no personal data.
            const info = inspectImage(await bytesOf(blob)), left = metadataSummary({ ...info, icc: false });
            out.textContent = `Saved ${formatBytes(blob.size)}. Check of the cleaned file: ${left.length ? 'still contains ' + left.join(', ') : 'no metadata found'}.`
              + (info.icc ? ' It carries only the standard color profile the browser\'s encoder adds, which holds no personal data.' : '');
          } catch (e) { err.textContent = e.message; }
        }, true);
        work.append(panel(
          h('p', {}, h('b', {}, 'Found: '), found.length ? found.join(', ') : 'no metadata'),
          h('p', { class: 'muted' }, `The image is redrawn and re-encoded as ${EXT[type].toUpperCase()}, which drops EXIF, GPS, XMP, IPTC, the original ICC profile and comments. Rotation from EXIF is applied to the pixels. Lossy formats are compressed again, so quality may change slightly.`),
          row(go), out));
      });
    },
  },
  {
    id: 'image-to-base64', name: 'Image to Data URI', desc: 'Turn an image into a Base64 data URI with ready-to-paste CSS and HTML.',
    keywords: ['base64', 'data url', 'inline', 'embed', 'css background'], accepts: ['image/*'],
    render(el, ctx) {
      const work = h('div'), { err } = status();
      const block = (label, value) => {
        const ta = h('textarea', { readOnly: true, spellcheck: false, 'aria-label': label, style: 'min-height:90px' }); ta.value = value;
        return h('div', {}, row(h('b', {}, label), btn('Copy', () => copyText(value))), ta);
      };
      el.append(fileDrop(async ([file]) => {
        err.textContent = ''; work.replaceChildren();
        try {
          const uri = await readDataURL(file);
          work.append(panel(
            h('img', { class: 'preview', src: uri, alt: 'Preview', style: 'max-height:160px' }),
            h('p', {}, `${file.name}: ${formatBytes(file.size)} → data URI of ${uri.length.toLocaleString()} characters`),
            block('Data URI', uri), block('CSS', `background-image: url("${uri}");`), block('HTML', `<img src="${uri}" alt="">`)));
        } catch (e) { err.textContent = e.message; }
      }, { accept: ACCEPT, ctx, label: 'Drop an image here or' }), work, err);
    },
  },
  {
    id: 'favicon', name: 'Favicon Generator', desc: 'Make favicon.ico and PNG icons for browsers, iOS and Android from one image.',
    keywords: ['icon', 'ico', 'apple touch icon', 'website', 'pwa'], accepts: ['image/*'],
    render(el, ctx) {
      const ICONS = [[16, 'favicon-16x16.png'], [32, 'favicon-32x32.png'], [48, 'favicon-48x48.png'], [180, 'apple-touch-icon.png'], [192, 'android-chrome-192x192.png'], [512, 'android-chrome-512x512.png']];
      const SNIPPET = [
        '<link rel="icon" href="/favicon.ico" sizes="48x48">',
        '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">',
        '<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">',
        '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">',
      ].join('\n') + '\n';
      singleImage(el, ctx, async (img, file, work) => {
        const W = img.naturalWidth, H = img.naturalHeight, sq = centerCrop(W, H, 1);
        const square = canvas(sq.w, sq.h);
        square.getContext('2d').drawImage(img, sq.x, sq.y, sq.w, sq.h, 0, 0, sq.w, sq.h);
        const icons = await Promise.all(ICONS.map(async ([n, name]) => ({ n, name, blob: await canvasToBlob(resample(square, sq.w, sq.h, n, n)) })));
        const ico = async () => new Blob([encodeIco(await Promise.all(icons.filter(i => i.n <= 48).map(i => bytesOf(i.blob))))], { type: 'image/x-icon' });
        const all = btn('Download all as ZIP', async () => {
          const entries = await Promise.all(icons.map(async i => ({ name: i.name, data: await bytesOf(i.blob) })));
          entries.push({ name: 'favicon.ico', data: await bytesOf(await ico()) }, { name: 'favicon-links.txt', data: new TextEncoder().encode(SNIPPET) });
          download(new Blob([await createZip(entries)], { type: 'application/zip' }), 'favicon.zip');
        }, true);
        const snippet = h('textarea', { readOnly: true, spellcheck: false, 'aria-label': 'HTML snippet', style: 'min-height:100px' }); snippet.value = SNIPPET;
        work.append(
          panel(h('div', { class: 'row', style: 'align-items:flex-end;flex-wrap:wrap;gap:16px' }, icons.map(i => h('div', { style: 'text-align:center' },
            h('img', { src: URL.createObjectURL(i.blob), alt: i.name, width: Math.min(i.n, 96), height: Math.min(i.n, 96), style: 'display:block;margin:0 auto 4px;image-rendering:auto' }),
            btn(`${i.n}×${i.n}`, () => download(i.blob, i.name))))),
            row(all, btn('Download favicon.ico', async () => download(await ico(), 'favicon.ico')))),
          panel(row(h('b', {}, 'Add to your <head>'), btn('Copy', () => copyText(SNIPPET))), snippet));
      });
    },
  },
];

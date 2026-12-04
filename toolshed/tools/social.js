// Tools for the 'social' category.
import { h, btn, panel, row, textTool, optionControls, fileDrop, loadImage, canvasToBlob, download, baseName } from '../js/ui.js';
import { checkPost, smsInfo, toHashtags, extractHashtags, removeHashtags, cleanCaption } from './lib/social.js';
import { fitRect } from './lib/img-geom.js';

const PRESETS = [['Instagram post', 1080, 1080], ['Instagram portrait', 1080, 1350], ['Instagram story', 1080, 1920], ['X post', 1600, 900], ['X header', 1500, 500],
  ['LinkedIn post', 1200, 627], ['LinkedIn banner', 1584, 396], ['YouTube thumbnail', 1280, 720], ['YouTube banner', 2560, 1440], ['Open Graph', 1200, 630],
  ['Facebook cover', 851, 315], ['Profile picture', 400, 400]];

export default [
  {
    id: 'post-length', name: 'Post Length Checker', desc: 'Count characters the way X, Threads, Bluesky, Mastodon, Instagram and others do, plus SMS segments.',
    keywords: ['character count', 'twitter', 'limit', 'sms', 'tweet'], accepts: ['text/*'],
    render(el, ctx) {
      const ta = h('textarea', { 'aria-label': 'Post', placeholder: 'Type or paste your post…', style: 'min-height:160px' });
      ta.value = ctx?.text ?? '';
      const res = h('div'), sms = h('div', { class: 'out', 'data-testid': 'sms' });
      function update() {
        const rows = checkPost(ta.value);
        res.replaceChildren(h('div', { class: 'tablewrap' }, h('table', {},
          h('thead', {}, h('tr', {}, ['Platform', 'Count', 'Limit', 'Remaining'].map(c => h('th', {}, c)))),
          h('tbody', {}, rows.map(r => h('tr', { 'data-platform': r.id, 'data-over': r.ok ? null : '', style: r.ok ? null : 'color:var(--danger);font-weight:600' },
            h('td', {}, r.name, r.note ? h('small', { class: 'muted' }, ` (${r.note})`) : ''), h('td', {}, r.count), h('td', {}, r.limit),
            h('td', {}, r.ok ? r.remaining : `${-r.remaining} over`)))))));
        const s = smsInfo(ta.value);
        sms.textContent = s.segments ? `SMS: ${s.encoding}, ${s.units} ${s.encoding === 'GSM-7' ? 'septets' : 'UTF-16 units'}, ${s.segments} segment${s.segments > 1 ? 's' : ''}, ${s.remaining} left in the last segment` : 'SMS: empty';
      }
      ta.addEventListener('input', update);
      if (ctx?.file && !ctx.text) ctx.file.text().then(t => { ta.value = t; update(); });
      el.append(panel(ta), panel(res, sms));
      update();
    },
  },
  {
    id: 'social-image', name: 'Social Image Resizer', desc: 'Resize and crop an image to the sizes social networks use for posts, covers and thumbnails.',
    keywords: ['instagram', 'open graph', 'og image', 'banner', 'thumbnail', 'crop'], accepts: ['image/*'],
    render(el, ctx) {
      let img = null, name = 'image';
      const err = h('div', { class: 'err' }), info = h('div', { class: 'muted', 'data-testid': 'info' });
      const canvas = h('canvas', { class: 'preview', 'data-testid': 'preview', style: 'max-height:420px' });
      const opts = optionControls([
        { id: 'preset', label: 'Preset', type: 'select', options: [...PRESETS.map(([n, w, hh], i) => [String(i), `${n} (${w}×${hh})`]), ['custom', 'Custom']] },
        { id: 'w', label: 'Width', type: 'number', value: 1080, min: 1, max: 10000, width: '7em' },
        { id: 'h', label: 'Height', type: 'number', value: 1080, min: 1, max: 10000, width: '7em' },
        { id: 'fit', label: 'Fit', type: 'select', options: [['cover', 'Cover (crop)'], ['contain', 'Contain (letterbox)'], ['stretch', 'Stretch']] },
        { id: 'bg', label: 'Background', type: 'color', value: '#ffffff' },
        { id: 'format', label: 'Format', type: 'select', options: [['png', 'PNG'], ['jpeg', 'JPEG']] }], draw);
      const { preset, w: wIn, h: hIn } = opts.inputs;
      preset.addEventListener('input', () => { const p = PRESETS[preset.value]; if (p) { wIn.value = p[1]; hIn.value = p[2]; draw(); } });
      [wIn, hIn].forEach(i => i.addEventListener('input', () => { preset.value = 'custom'; }));
      const size = () => { const { w, h: hh } = opts.values(); return [w, hh].every(n => Number.isInteger(n) && n >= 1 && n <= 10000) ? [w, hh] : null; };
      function draw() {
        if (!img) return;
        const s = size();
        if (!s) { err.textContent = 'Width and height must be whole numbers from 1 to 10000'; return; }
        const { fit, bg } = opts.values(), g = canvas.getContext('2d');
        [canvas.width, canvas.height] = s; err.textContent = '';
        g.fillStyle = bg; g.fillRect(0, 0, s[0], s[1]); g.imageSmoothingQuality = 'high';
        const r = fitRect(img.naturalWidth, img.naturalHeight, s[0], s[1], fit);
        g.drawImage(img, r.sx, r.sy, r.sw, r.sh, r.dx, r.dy, r.dw, r.dh);
        info.textContent = `${img.naturalWidth}×${img.naturalHeight} → ${s[0]}×${s[1]} px`;
      }
      const save = btn('Download', async () => {
        const s = size(); if (!img || !s) return;
        const fmt = opts.values().format;
        try { download(await canvasToBlob(canvas, 'image/' + fmt, 0.92), `${baseName(name)}-${s[0]}x${s[1]}.${fmt === 'jpeg' ? 'jpg' : 'png'}`); }
        catch (e) { err.textContent = e.message; }
      }, true);
      const drop = fileDrop(async ([file]) => {
        try { img = await loadImage(file); name = file.name; draw(); } catch (e) { img = null; err.textContent = e.message; }
      }, { accept: 'image/*', ctx });
      el.append(panel(drop), panel(opts.el, row(save, info), err), panel(canvas));
    },
  },
  {
    id: 'hashtag-format', name: 'Caption & Hashtag Formatter', desc: 'Turn words or lines into hashtags, extract or remove hashtags, and tidy captions.',
    keywords: ['hashtags', 'caption', 'instagram', 'tags'],
    render: (el, ctx) => textTool(el, {
      ctx, placeholder: 'Type words, lines or a caption…', outputName: 'caption.txt',
      options: [
        { id: 'mode', label: 'Mode', type: 'select', options: [['words', 'Words → hashtags'], ['lines', 'Lines → hashtags'], ['extract', 'Extract hashtags'], ['remove', 'Remove hashtags'], ['clean', 'Clean caption']] },
        { id: 'dedupe', label: 'Remove duplicates', type: 'checkbox', value: true },
        { id: 'lowercase', label: 'Lowercase', type: 'checkbox' },
      ],
      transform(s, o) {
        if (o.mode === 'remove') return removeHashtags(s);
        if (o.mode === 'clean') return cleanCaption(s);
        if (o.mode !== 'extract') return toHashtags(s, { mode: o.mode, dedupe: o.dedupe, lowercase: o.lowercase }).join(' ');
        let tags = extractHashtags(s);
        if (o.lowercase) tags = tags.map(t => t.toLocaleLowerCase());
        if (o.dedupe) { const seen = new Set(); tags = tags.filter(t => { const k = t.toLocaleLowerCase(); return !seen.has(k) && seen.add(k); }); }
        return tags.join(' ');
      },
    }),
  },
];

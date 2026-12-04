// Shared UI helpers for tools. Everything runs locally; nothing is sent anywhere.

/** Create an element. attrs: props/attributes; `on*` functions become listeners; `class`, `style` strings allowed. */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'string') el.style.cssText = v;
    else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v;
    else if (k === 'value' || k === 'checked') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function toast(msg, ms = 2200) {
  const t = h('div', { class: 'toast' }, msg);
  document.getElementById('toasts').append(t);
  setTimeout(() => t.remove(), ms);
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast('Copied'); }
  catch { toast('Copy failed: clipboard not available'); }
}

/** Save a Blob (or string) as a file download. */
export function download(data, filename, type = 'application/octet-stream') {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export const readText = (file) => file.text();
export const readBuffer = (file) => file.arrayBuffer();
export function readDataURL(file) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
}
export function loadImage(src) {
  return new Promise((res, rej) => {
    const img = new Image();
    const url = src instanceof Blob ? URL.createObjectURL(src) : null;
    // The decoded image stays usable for drawing after its object URL is revoked.
    const done = () => { if (url) URL.revokeObjectURL(url); };
    img.onload = () => { done(); res(img); }; img.onerror = () => { done(); rej(new Error('Could not decode image')); };
    img.src = url || src;
  });
}
export function canvasToBlob(canvas, type = 'image/png', quality) {
  return new Promise((res, rej) => canvas.toBlob(b => b ? res(b) : rej(new Error('Encoding to ' + type + ' is not supported')), type, quality));
}

export function formatBytes(n) {
  if (!Number.isFinite(n)) return '';
  const u = ['B', 'KB', 'MB', 'GB']; let i = 0;
  while (Math.abs(n) >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return (i ? n.toFixed(n < 10 ? 2 : 1) : n) + ' ' + u[i];
}
export function baseName(name) { return name.replace(/\.[^.]+$/, ''); }

export const btn = (label, onClick, primary = false) => h('button', { class: 'btn' + (primary ? ' primary' : ''), type: 'button', onclick: onClick }, label);
export const panel = (...children) => h('div', { class: 'panel' }, ...children);
export const row = (...children) => h('div', { class: 'row' }, ...children);
export const field = (label, input) => h('label', { class: 'f' }, label, input);

/**
 * Build option controls from specs and return { el, values() }.
 * spec: { id, label, type: 'select'|'checkbox'|'number'|'text'|'color'|'range', value, options:[[value,label]|value], min, max, step }
 */
export function optionControls(specs, onChange) {
  const inputs = {};
  const parts = specs.map(s => {
    let input;
    if (s.type === 'select') {
      input = h('select', {}, s.options.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return h('option', { value: v }, l); }));
      input.value = String(s.value ?? (Array.isArray(s.options[0]) ? s.options[0][0] : s.options[0]));
    } else if (s.type === 'checkbox') {
      input = h('input', { type: 'checkbox' }); input.checked = !!s.value;
      inputs[s.id] = input; input.addEventListener('change', () => onChange?.());
      return h('label', { class: 'chk' }, input, s.label);
    } else {
      input = h('input', { type: s.type || 'text', value: s.value ?? '', min: s.min, max: s.max, step: s.step, placeholder: s.placeholder, style: s.width ? `width:${s.width}` : null });
    }
    inputs[s.id] = input;
    input.setAttribute('aria-label', s.label); // exact accessible name (a select's options would otherwise join it)
    input.addEventListener('input', () => onChange?.());
    input.addEventListener('change', () => onChange?.());
    return field(s.label, input);
  });
  const values = () => Object.fromEntries(specs.map(s => {
    const i = inputs[s.id];
    if (s.type === 'checkbox') return [s.id, i.checked];
    if (s.type === 'number' || s.type === 'range') return [s.id, i.value === '' ? NaN : Number(i.value)];
    return [s.id, i.value];
  }));
  return { el: row(...parts), values, inputs };
}

/**
 * Standard text-in / text-out tool. transform(text, opts) returns a string (or Promise of one);
 * throwing shows the message as an error. Re-runs live on every change.
 */
export function textTool(container, { transform, options = [], placeholder = '', initial = '', outputName = 'output.txt', live = true, ctx }) {
  const input = h('textarea', { placeholder, spellcheck: false, 'aria-label': 'Input' });
  input.value = ctx?.text ?? initial;
  const output = h('textarea', { readOnly: true, spellcheck: false, 'aria-label': 'Output' });
  const err = h('div', { class: 'err' });
  let seq = 0;
  const run = async () => {
    const my = ++seq;
    try {
      const r = await transform(input.value, opts.values());
      if (my !== seq) return;
      output.value = r ?? ''; err.textContent = '';
    } catch (e) { if (my === seq) { output.value = ''; err.textContent = e.message || String(e); } }
  };
  const opts = optionControls(options, run);
  if (live) input.addEventListener('input', run);
  if (ctx?.file && !ctx.text) ctx.file.text().then(t => { input.value = t; run(); });
  container.append(
    options.length ? panel(opts.el) : '',
    h('div', { class: 'cols' },
      h('div', {}, row(h('b', {}, 'Input'), btn('Open file', () => pickFile(f => f.text().then(t => { input.value = t; run(); }))), btn('Paste', async () => { try { input.value = await navigator.clipboard.readText(); run(); } catch { toast('Clipboard not available'); } }), btn('Clear', () => { input.value = ''; run(); })), input),
      h('div', {}, row(h('b', {}, 'Output'), live ? '' : btn('Run', run, true), btn('Copy', () => copyText(output.value)), btn('Download', () => download(output.value, outputName, 'text/plain')), btn('Use as input', () => { input.value = output.value; run(); })), output)),
    err);
  run();
  return { input, output, run, opts };
}

/** Open the OS file picker. */
export function pickFile(onFiles, { accept = '', multiple = false } = {}) {
  const i = h('input', { type: 'file', accept, multiple });
  i.addEventListener('change', () => { if (i.files.length) onFiles(multiple ? [...i.files] : i.files[0]); });
  i.click();
}

/** A drop zone + button for picking files. Calls onFiles(File[]). If ctx.file is set it is delivered immediately. */
export function fileDrop(onFiles, { accept = '', multiple = false, label = 'Drop a file here or', ctx } = {}) {
  const zone = h('div', { class: 'drop' },
    h('p', {}, label, ' ', btn(multiple ? 'Choose files' : 'Choose file', () => pickFile(f => onFiles([f].flat()), { accept, multiple }), true)),
    accept ? h('p', {}, h('small', {}, 'Accepts: ' + accept)) : '');
  zone.addEventListener('dragover', e => { e.preventDefault(); e.stopPropagation(); zone.classList.add('over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', e => {
    e.preventDefault(); e.stopPropagation(); zone.classList.remove('over');
    const files = [...e.dataTransfer.files];
    if (files.length) onFiles(multiple ? files : files.slice(0, 1));
  });
  if (ctx?.file) queueMicrotask(() => onFiles([ctx.file]));
  return zone;
}

/** Render rows (array of arrays, first row = header) as a scrollable table. */
export function table(rows, { header = true, max = 500 } = {}) {
  const [head, ...body] = header ? rows : [null, ...rows];
  return h('div', { class: 'tablewrap' }, h('table', {},
    head ? h('thead', {}, h('tr', {}, head.map(c => h('th', {}, c)))) : '',
    h('tbody', {}, body.slice(0, max).map(r => h('tr', {}, r.map(c => h('td', {}, c)))))));
}

export function kvTable(pairs) {
  return h('table', { class: 'kv' }, h('tbody', {}, pairs.map(([k, v]) => h('tr', {}, h('td', {}, k), h('td', {}, v)))));
}

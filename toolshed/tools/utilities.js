// Tools for the 'utilities' category.
import { h, panel, row, btn, field, download, canvasToBlob } from '../js/ui.js';
import { encodeQR, toSVG, wifiPayload, vcardPayload, emailPayload, phonePayload, smsPayload } from './lib/qr.js';

const PRESETS = {
  text: { label: 'Text / URL', fields: [['text', 'Text or URL', 'textarea', 'https://example.com']], build: v => v.text },
  wifi: {
    label: 'Wi-Fi', build: wifiPayload,
    fields: [['ssid', 'Network name (SSID)', 'text', ''], ['password', 'Password', 'text', ''], ['type', 'Security', ['WPA', 'WEP', 'nopass']], ['hidden', 'Hidden network', 'checkbox']],
  },
  contact: {
    label: 'Contact (vCard)', build: vcardPayload,
    fields: [['first', 'First name', 'text', ''], ['last', 'Last name', 'text', ''], ['org', 'Organization', 'text', ''], ['title', 'Job title', 'text', ''],
      ['phone', 'Phone', 'text', ''], ['email', 'Email', 'text', ''], ['url', 'Website', 'text', ''], ['address', 'Address', 'text', ''], ['note', 'Note', 'text', '']],
  },
  email: { label: 'Email', build: emailPayload, fields: [['to', 'To', 'text', ''], ['subject', 'Subject', 'text', ''], ['body', 'Message', 'textarea', '']] },
  phone: { label: 'Phone', build: phonePayload, fields: [['number', 'Phone number', 'text', '']] },
  sms: { label: 'SMS', build: smsPayload, fields: [['number', 'Phone number', 'text', ''], ['message', 'Message', 'textarea', '']] },
};

function qrTool(el, ctx) {
  const kind = h('select', { 'aria-label': 'Content type' }, Object.entries(PRESETS).map(([k, p]) => h('option', { value: k }, p.label)));
  const fieldsBox = h('div', { class: 'row' });
  let inputs = {};
  const opt = (label, input) => { input.addEventListener('input', draw); input.addEventListener('change', draw); return field(label, input); };
  const ec = h('select', {}, [['L', 'L (7%)'], ['M', 'M (15%)'], ['Q', 'Q (25%)'], ['H', 'H (30%)']].map(([v, l]) => h('option', { value: v }, l)));
  ec.value = 'M';
  const size = h('input', { type: 'number', value: '320', min: '64', max: '4096', step: '16' });
  const margin = h('input', { type: 'number', value: '4', min: '0', max: '20' });
  const fg = h('input', { type: 'color', value: '#000000' });
  const bg = h('input', { type: 'color', value: '#ffffff' });
  const canvas = h('canvas', { class: 'preview', 'data-testid': 'qr-canvas' });
  const info = h('div', { class: 'muted', 'data-testid': 'qr-info' });
  const err = h('div', { class: 'err' });
  let current = null;

  function buildFields() {
    const p = PRESETS[kind.value];
    inputs = {};
    fieldsBox.replaceChildren(...p.fields.map(([id, label, type, value]) => {
      let input;
      if (Array.isArray(type)) input = h('select', {}, type.map(o => h('option', { value: o }, o === 'nopass' ? 'None (open)' : o)));
      else if (type === 'textarea') input = h('textarea', { style: 'min-height:80px;min-width:320px' });
      else if (type === 'checkbox') input = h('input', { type: 'checkbox' });
      else input = h('input', { type: 'text' });
      if (value) input.value = id === 'text' && ctx?.text ? ctx.text : value;
      inputs[id] = input;
      input.addEventListener('input', draw); input.addEventListener('change', draw);
      return type === 'checkbox' ? h('label', { class: 'chk' }, input, label) : field(label, input);
    }));
  }
  function payload() {
    const v = Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.type === 'checkbox' ? i.checked : i.value]));
    return PRESETS[kind.value].build(v);
  }
  function draw() {
    try {
      const text = payload();
      if (!text) throw new Error('Enter some content to encode');
      current = encodeQR(text, { ec: ec.value });
      const m = Math.max(0, Math.min(20, Number(margin.value) || 0));
      const dim = current.size + m * 2;
      const px = Math.max(dim, Math.min(4096, Number(size.value) || 320));
      const scale = Math.floor(px / dim) || 1;
      canvas.width = canvas.height = dim * scale;
      const g = canvas.getContext('2d');
      g.fillStyle = bg.value; g.fillRect(0, 0, canvas.width, canvas.height);
      g.fillStyle = fg.value;
      current.modules.forEach((r, y) => r.forEach((c, x) => { if (c) g.fillRect((x + m) * scale, (y + m) * scale, scale, scale); }));
      info.textContent = `Version ${current.version} (${current.size}×${current.size} modules), ${current.mode} mode, mask ${current.mask}, ${canvas.width}px`;
      err.textContent = '';
    } catch (e) { current = null; err.textContent = e.message; info.textContent = ''; }
  }
  kind.addEventListener('change', () => { buildFields(); draw(); });
  buildFields();
  el.append(
    panel(row(field('Content type', kind)), fieldsBox),
    panel(row(opt('Error correction', ec), opt('Size (px)', size), opt('Margin (modules)', margin), opt('Foreground', fg), opt('Background', bg))),
    row(btn('Download PNG', async () => { if (current) download(await canvasToBlob(canvas), 'qr-code.png'); }, true),
      btn('Download SVG', () => { if (current) download(toSVG(current, { margin: Number(margin.value) || 0, fg: fg.value, bg: bg.value, size: canvas.width }), 'qr-code.svg', 'image/svg+xml'); })),
    err, info, h('div', { style: 'margin-top:10px' }, canvas));
  draw();
}

export default [
  {
    id: 'qr-code', name: 'QR Code Generator', desc: 'Make QR codes for links, text, Wi-Fi, contacts, email, phone and SMS. Export PNG or SVG.',
    keywords: ['qr', 'barcode', 'wifi', 'vcard', 'link'], accepts: ['text/url', 'text/*'],
    render: qrTool,
  },
];

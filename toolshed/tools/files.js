// Tools for the 'files' category.
import { h, btn, panel, row, field, fileDrop, download, table, kvTable, formatBytes, copyText, optionControls } from '../js/ui.js';
import { crc32, createZip, readZip, extractEntry, methodName } from './lib/zip.js';
import { detectType, hexDump } from './lib/file-magic.js';
import { bytesToBase64, base64ToBytes } from './lib/file-base64.js';

const status = () => ({ out: h('div', { class: 'out', 'aria-live': 'polite' }), err: h('div', { class: 'err' }) });
const fmtDate = d => d && !isNaN(d) ? d.toLocaleString() : '—';

export default [
  {
    id: 'zip-create', name: 'ZIP Creator', desc: 'Pack files into a ZIP archive, stored or compressed.',
    keywords: ['compress', 'archive', 'pack', 'zip files'],
    render(el, ctx) {
      const { out, err } = status();
      const files = [];
      const list = h('div');
      const opts = optionControls([
        { id: 'method', label: 'Compression', type: 'select', options: [['deflate', 'Deflate (smaller)'], ['store', 'Store (no compression)']] },
        { id: 'name', label: 'Archive name', type: 'text', value: 'archive.zip' },
      ]);
      const draw = () => list.replaceChildren(files.length
        ? table([['File', 'Size', ''], ...files.map((f, i) => [f.name, formatBytes(f.size), btn('Remove', () => { files.splice(i, 1); draw(); })]),
          ['Total', formatBytes(files.reduce((n, f) => n + f.size, 0)), '']])
        : h('p', { class: 'muted' }, 'No files yet.'));
      const go = btn('Build ZIP', async () => {
        err.textContent = ''; out.textContent = '';
        if (!files.length) { err.textContent = 'Add at least one file'; return; }
        go.disabled = true;
        try {
          const o = opts.values();
          const entries = await Promise.all(files.map(async f => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()), date: new Date(f.lastModified) })));
          const zip = await createZip(entries, { method: o.method });
          const name = (o.name.trim() || 'archive.zip').replace(/(\.zip)?$/i, '.zip');
          download(new Blob([zip], { type: 'application/zip' }), name);
          out.textContent = `Saved ${name}: ${files.length} file${files.length === 1 ? '' : 's'}, ${formatBytes(zip.length)}`;
        } catch (e) { err.textContent = e.message; } finally { go.disabled = false; }
      }, true);
      draw();
      el.append(fileDrop(fs => {
        err.textContent = '';
        for (const f of fs) { if (files.some(x => x.name === f.name)) err.textContent = `${f.name} is already in the list`; else files.push(f); }
        draw();
      }, { multiple: true, ctx, label: 'Drop files here or' }), panel(opts.el), panel(list, row(go)), err, out);
    },
  },
  {
    id: 'zip-extract', name: 'ZIP Extractor', desc: 'List the contents of a ZIP archive and save single files from it.',
    keywords: ['unzip', 'open zip', 'decompress', 'archive'], accepts: ['application/zip', 'application/x-zip-compressed', '.zip'],
    render(el, ctx) {
      const { out, err } = status();
      const work = h('div');
      el.append(fileDrop(async ([file]) => {
        err.textContent = ''; out.textContent = ''; work.replaceChildren();
        try {
          const bytes = new Uint8Array(await file.arrayBuffer());
          const entries = readZip(bytes);
          const save = async e => {
            err.textContent = '';
            try { download(new Blob([await extractEntry(bytes, e)]), e.name.split('/').pop()); out.textContent = `Saved ${e.name}`; }
            catch (x) { err.textContent = x.message; }
          };
          const files = entries.filter(e => !e.isDir);
          work.append(panel(
            h('p', {}, h('b', {}, file.name), ` — ${files.length} file${files.length === 1 ? '' : 's'}, ${formatBytes(files.reduce((n, e) => n + e.size, 0))} uncompressed`),
            table([['Name', 'Size', 'Compressed', 'Method', 'Modified', ''], ...entries.map(e => [
              e.name, e.isDir ? '' : formatBytes(e.size), e.isDir ? '' : formatBytes(e.compressedSize),
              e.encrypted ? 'encrypted' : methodName(e.method), fmtDate(e.date),
              e.isDir ? '' : btn('Download', () => save(e)),
            ])])));
        } catch (e) { err.textContent = e.message; }
      }, { accept: '.zip,application/zip', ctx, label: 'Drop a ZIP archive here or' }), work, err, out);
    },
  },
  {
    id: 'file-hash', name: 'File Hash', desc: 'SHA-1, SHA-256, SHA-384, SHA-512 and CRC-32 checksums of a file, and compare with an expected hash.',
    keywords: ['checksum', 'sha256', 'sha1', 'crc32', 'verify', 'integrity', 'digest'],
    render(el, ctx) {
      const { err } = status();
      const work = h('div');
      const expected = h('input', { type: 'text', placeholder: 'Paste an expected hash to compare', style: 'width:100%', 'aria-label': 'Expected hash' });
      const verdict = h('div', { class: 'out', 'aria-live': 'polite' });
      let hashes = null;
      const compare = () => {
        const want = expected.value.trim().toLowerCase().replace(/\s+/g, '');
        if (!want || !hashes) { verdict.textContent = ''; return; }
        const hit = hashes.find(([, v]) => v === want);
        verdict.textContent = hit ? `✓ Matches ${hit[0]}` : '✗ No match with any of the hashes above';
      };
      expected.addEventListener('input', compare);
      el.append(fileDrop(async ([file]) => {
        err.textContent = ''; work.replaceChildren(h('p', { class: 'muted' }, 'Hashing…')); hashes = null;
        try {
          const buf = await file.arrayBuffer();
          const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
          hashes = [];
          for (const alg of ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512']) hashes.push([alg, hex(await crypto.subtle.digest(alg, buf))]);
          hashes.push(['CRC-32', crc32(new Uint8Array(buf)).toString(16).padStart(8, '0')]);
          work.replaceChildren(panel(h('p', {}, h('b', {}, file.name), ` — ${formatBytes(file.size)}`),
            kvTable(hashes.map(([k, v]) => [k, h('span', {}, h('code', { style: 'word-break:break-all' }, v), ' ', btn('Copy', () => copyText(v)))]))));
          compare();
        } catch (e) { work.replaceChildren(); err.textContent = e.message; }
      }, { ctx, label: 'Drop a file here or' }), work, panel(field('Expected hash', expected), verdict), err);
    },
  },
  {
    id: 'file-inspect', name: 'File Inspector', desc: 'See a file’s size, dates and real type from its magic bytes, with a hex dump of its start.',
    keywords: ['magic bytes', 'file type', 'hex', 'mime', 'signature', 'identify'],
    render(el, ctx) {
      const { err } = status();
      const work = h('div');
      el.append(fileDrop(async ([file]) => {
        err.textContent = ''; work.replaceChildren();
        try {
          const head = new Uint8Array(await file.slice(0, 65536).arrayBuffer());
          const t = detectType(head);
          const ext = (file.name.match(/\.([^.]+)$/)?.[1] || '').toLowerCase();
          work.append(
            panel(kvTable([['Name', file.name], ['Size', `${formatBytes(file.size)} (${file.size.toLocaleString()} bytes)`],
              ['MIME (from browser)', file.type || '—'], ['Last modified', fmtDate(new Date(file.lastModified))],
              ['Detected type', t ? `${t.name}${t.mime ? ` — ${t.mime}` : ''}` : 'Unknown (no known signature)'],
              ...(t?.ext && ext && t.ext !== ext && !(t.ext === 'jpg' && ext === 'jpeg') && !(t.ext === 'tif' && ext === 'tiff') ? [['Note', `The extension .${ext} does not match the content (.${t.ext})`]] : [])])),
            panel(h('b', {}, `First ${Math.min(512, file.size)} bytes`), h('pre', { class: 'out', 'aria-label': 'Hex dump', style: 'white-space:pre;overflow:auto' }, hexDump(head.subarray(0, 512)))));
        } catch (e) { err.textContent = e.message; }
      }, { ctx, label: 'Drop any file here or' }), work, err);
    },
  },
  {
    id: 'base64-file', name: 'File ↔ Base64', desc: 'Encode a file as Base64 or a data: URL, or turn Base64 back into a file.',
    keywords: ['data url', 'data uri', 'encode file', 'decode base64', 'b64'],
    render(el, ctx) {
      const err1 = h('div', { class: 'err' }), err2 = h('div', { class: 'err' }), info = h('div', { class: 'out', 'aria-live': 'polite' });
      const asUrl = h('input', { type: 'checkbox' });
      const encOut = h('textarea', { readOnly: true, spellcheck: false, 'aria-label': 'Base64 output', rows: 8 });
      let current = null;
      const encode = async () => {
        if (!current) return;
        try {
          const b64 = bytesToBase64(new Uint8Array(await current.arrayBuffer()));
          encOut.value = asUrl.checked ? `data:${current.type || 'application/octet-stream'};base64,${b64}` : b64;
          err1.textContent = '';
        } catch (e) { err1.textContent = e.message; }
      };
      asUrl.addEventListener('change', encode);
      const decIn = h('textarea', { spellcheck: false, 'aria-label': 'Base64 input', rows: 8, placeholder: 'Paste Base64 or a data: URL…' });
      const fname = h('input', { type: 'text', value: '', placeholder: 'file name (optional)', 'aria-label': 'File name' });
      const decode = btn('Decode and download', () => {
        err2.textContent = ''; info.textContent = '';
        try {
          const { bytes, mime } = base64ToBytes(decIn.value);
          const t = detectType(bytes);
          const name = fname.value.trim() || `decoded.${t?.ext || 'bin'}`;
          download(new Blob([bytes], { type: mime || t?.mime || 'application/octet-stream' }), name);
          info.textContent = `Saved ${name}: ${formatBytes(bytes.length)}${t ? `, ${t.name}` : ''}`;
        } catch (e) { err2.textContent = e.message; }
      }, true);
      el.append(h('div', { class: 'cols' },
        panel(h('b', {}, 'File → Base64'), fileDrop(([f]) => { current = f; encode(); }, { ctx, label: 'Drop a file or' }),
          row(h('label', { class: 'chk' }, asUrl, 'As data: URL'), btn('Copy', () => copyText(encOut.value)), btn('Download .txt', () => download(encOut.value, (current?.name || 'file') + '.b64.txt', 'text/plain'))),
          encOut, err1),
        panel(h('b', {}, 'Base64 → File'), decIn, row(field('File name', fname), decode), info, err2)));
    },
  },
];

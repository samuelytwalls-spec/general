// Tools for the 'pdf' category. PDF reading and writing uses the vendored pdf-lib (MIT).
import { h, btn, panel, row, field, fileDrop, download, table, kvTable, formatBytes, baseName, loadImage, canvasToBlob, optionControls } from '../js/ui.js';
import { PDFDocument, degrees } from '../vendor/pdf-lib/pdf-lib.esm.min.js';
import { parseRangeGroups, parsePageList, remainingPages, parsePageOrder } from './lib/pdf-ranges.js';
import { createZip } from './lib/zip.js';

const PDF_ACCEPT = 'application/pdf,.pdf';
const pdfBlob = bytes => new Blob([bytes], { type: 'application/pdf' });

async function loadPdf(file, opts = {}) {
  try { return await PDFDocument.load(await file.arrayBuffer(), opts); }
  catch (e) {
    if (/encrypted/i.test(e.message)) throw new Error(`${file.name} is password-protected (encrypted); remove the password first`);
    throw new Error(`${file.name} could not be read as a PDF: ${e.message}`);
  }
}

/** New PDF holding the given 1-based pages of src, in that order. */
async function copyPages(src, pages) {
  const out = await PDFDocument.create();
  for (const p of await out.copyPages(src, pages.map(p => p - 1))) out.addPage(p);
  return out;
}

const iconBtn = (label, title, onclick) => h('button', { class: 'btn', type: 'button', title, 'aria-label': title, onclick }, label);

/** A list of files with up / down / remove buttons. Returns { el, items, add(files), onChange }. */
function orderedList(describe, onChange) {
  const items = [];
  const el = h('div');
  const move = (i, d) => { const j = i + d; if (j < 0 || j >= items.length) return; [items[i], items[j]] = [items[j], items[i]]; draw(); };
  function draw() {
    el.replaceChildren(items.length ? table([['#', 'File', 'Details', ''], ...items.map((it, i) => [
      String(i + 1), it.file.name, describe(it),
      h('span', {}, iconBtn('↑', 'Move up', () => move(i, -1)), ' ', iconBtn('↓', 'Move down', () => move(i, 1)), ' ', btn('Remove', () => { items.splice(i, 1); draw(); })),
    ])]) : h('p', { class: 'muted' }, 'No files yet.'));
    onChange?.();
  }
  draw();
  return { el, items, draw };
}

function status() { return { out: h('div', { class: 'out', 'aria-live': 'polite' }), err: h('div', { class: 'err' }) }; }

/** One PDF in, an action panel, one or more files out. setup(doc, file) returns { controls, run() -> [{ name, bytes }] } */
function singlePdfTool(el, ctx, { action, setup }) {
  const { out, err } = status();
  const work = h('div');
  const drop = fileDrop(async ([file]) => {
    err.textContent = ''; out.textContent = ''; work.replaceChildren();
    try {
      const doc = await loadPdf(file);
      const n = doc.getPageCount();
      const tool = setup(doc, file, n);
      const go = btn(action, async () => {
        err.textContent = ''; out.textContent = ''; go.disabled = true;
        try {
          const files = await tool.run();
          if (files.length === 1) download(pdfBlob(files[0].bytes), files[0].name);
          else download(new Blob([await createZip(files.map(f => ({ name: f.name, data: f.bytes })), { method: 'deflate' })], { type: 'application/zip' }), baseName(file.name) + '-split.zip');
          out.textContent = files.length === 1 ? `Saved ${files[0].name} (${files[0].pages} page${files[0].pages === 1 ? '' : 's'}, ${formatBytes(files[0].bytes.length)})`
            : `Saved ${files.length} PDFs in a ZIP: ${files.map(f => `${f.name} (${f.pages} p.)`).join(', ')}`;
        } catch (e) { err.textContent = e.message; } finally { go.disabled = false; }
      }, true);
      work.append(panel(h('p', {}, h('b', {}, file.name), ` — ${n} page${n === 1 ? '' : 's'}, ${formatBytes(file.size)}`), tool.controls, row(go)));
    } catch (e) { err.textContent = e.message; }
  }, { accept: PDF_ACCEPT, ctx, label: 'Drop a PDF here or' });
  el.append(drop, work, err, out);
}

const out1 = async (name, doc) => [{ name, bytes: await doc.save(), pages: doc.getPageCount() }];
const textInput = (value, placeholder) => h('input', { type: 'text', value, placeholder, style: 'min-width:16em' });

const PAGE_SIZES = { a4: [595.28, 841.89], letter: [612, 792] };

export default [
  {
    id: 'pdf-merge', name: 'Merge PDFs', desc: 'Combine several PDF files into one, in the order you choose.',
    keywords: ['combine', 'join', 'append'], accepts: ['application/pdf', '.pdf'],
    render(el, ctx) {
      const { out, err } = status();
      const list = orderedList(it => `${it.pages} page${it.pages === 1 ? '' : 's'}, ${formatBytes(it.file.size)}`);
      const go = btn('Merge', async () => {
        err.textContent = ''; out.textContent = '';
        if (list.items.length < 2) { err.textContent = 'Add at least two PDFs to merge'; return; }
        go.disabled = true;
        try {
          const merged = await PDFDocument.create();
          for (const it of list.items) for (const p of await merged.copyPages(it.doc, it.doc.getPageIndices())) merged.addPage(p);
          const bytes = await merged.save();
          download(pdfBlob(bytes), 'merged.pdf');
          out.textContent = `Saved merged.pdf (${merged.getPageCount()} pages, ${formatBytes(bytes.length)})`;
        } catch (e) { err.textContent = e.message; } finally { go.disabled = false; }
      }, true);
      el.append(
        fileDrop(async files => {
          err.textContent = '';
          for (const file of files) {
            try { const doc = await loadPdf(file); list.items.push({ file, doc, pages: doc.getPageCount() }); }
            catch (e) { err.textContent = e.message; }
          }
          list.draw();
        }, { accept: PDF_ACCEPT, multiple: true, ctx, label: 'Drop PDFs here or' }),
        panel(list.el, row(go)), err, out);
    },
  },
  {
    id: 'pdf-split', name: 'Split PDF', desc: 'Split a PDF into several files by page ranges, or one file per page.',
    keywords: ['separate', 'divide', 'burst', 'pages'], accepts: ['application/pdf', '.pdf'],
    render: (el, ctx) => singlePdfTool(el, ctx, {
      action: 'Split',
      setup(doc, file, n) {
        const mode = h('select', {}, h('option', { value: 'ranges' }, 'By ranges (one file per range)'), h('option', { value: 'each' }, 'Every page into its own file'));
        const ranges = textInput(n > 1 ? `1-${Math.ceil(n / 2)},${Math.ceil(n / 2) + 1}-` : '1', 'e.g. 1-3,5,7-');
        mode.addEventListener('change', () => { ranges.disabled = mode.value === 'each'; });
        return {
          controls: h('div', {}, row(field('Mode', mode), field('Ranges', ranges)), h('p', { class: 'muted' }, 'Several files are downloaded together as a ZIP.')),
          async run() {
            const groups = mode.value === 'each' ? Array.from({ length: n }, (_, i) => [i + 1]) : parseRangeGroups(ranges.value, n);
            const pad = String(n).length, b = baseName(file.name);
            const files = [];
            for (const g of groups) {
              const label = g.length === 1 ? String(g[0]).padStart(pad, '0') : `${String(g[0]).padStart(pad, '0')}-${String(g.at(-1)).padStart(pad, '0')}`;
              files.push(...await out1(`${b}-p${label}.pdf`, await copyPages(doc, g)));
            }
            return files;
          },
        };
      },
    }),
  },
  {
    id: 'pdf-extract', name: 'Extract Pages', desc: 'Keep only the pages you choose, in one new PDF.',
    keywords: ['select', 'keep', 'subset'], accepts: ['application/pdf', '.pdf'],
    render: (el, ctx) => singlePdfTool(el, ctx, {
      action: 'Extract',
      setup(doc, file, n) {
        const pages = textInput('1', 'e.g. 2,4-6');
        return {
          controls: row(field('Pages to keep', pages)),
          run: async () => out1(baseName(file.name) + '-extract.pdf', await copyPages(doc, parsePageList(pages.value, n))),
        };
      },
    }),
  },
  {
    id: 'pdf-delete', name: 'Delete Pages', desc: 'Remove pages from a PDF.',
    keywords: ['remove', 'drop pages'], accepts: ['application/pdf', '.pdf'],
    render: (el, ctx) => singlePdfTool(el, ctx, {
      action: 'Delete pages',
      setup(doc, file, n) {
        const pages = textInput('', 'e.g. 2,4-6');
        return {
          controls: row(field('Pages to delete', pages)),
          run: async () => out1(baseName(file.name) + '-edited.pdf', await copyPages(doc, remainingPages(pages.value, n))),
        };
      },
    }),
  },
  {
    id: 'pdf-reorder', name: 'Reorder Pages', desc: 'Put the pages of a PDF in a new order, or reverse them.',
    keywords: ['rearrange', 'sort', 'reverse', 'order'], accepts: ['application/pdf', '.pdf'],
    render: (el, ctx) => singlePdfTool(el, ctx, {
      action: 'Save reordered PDF',
      setup(doc, file, n) {
        const order = textInput(Array.from({ length: n }, (_, i) => i + 1).join(','), 'e.g. 3,1,2');
        const reverse = btn('Reverse', () => {
          let list; try { list = parsePageList(order.value, n); } catch { list = parsePageList(`1-${n}`, n); }
          order.value = list.reverse().join(',');
        });
        return {
          controls: row(field('New page order (every page once)', order), reverse),
          run: async () => out1(baseName(file.name) + '-reordered.pdf', await copyPages(doc, parsePageOrder(order.value, n))),
        };
      },
    }),
  },
  {
    id: 'pdf-rotate', name: 'Rotate Pages', desc: 'Rotate all pages, or some of them, by 90, 180 or 270 degrees.',
    keywords: ['turn', 'orientation', 'landscape'], accepts: ['application/pdf', '.pdf'],
    render: (el, ctx) => singlePdfTool(el, ctx, {
      action: 'Rotate',
      setup(doc, file, n) {
        const angle = h('select', {}, [['90', '90° clockwise'], ['180', '180°'], ['270', '90° counter-clockwise']].map(([v, l]) => h('option', { value: v }, l)));
        const pages = textInput('', 'all pages, or e.g. 1-3,6');
        return {
          controls: row(field('Rotation', angle), field('Pages (empty = all)', pages)),
          async run() {
            const list = pages.value.trim() ? parsePageList(pages.value, n) : Array.from({ length: n }, (_, i) => i + 1);
            const copy = await copyPages(doc, Array.from({ length: n }, (_, i) => i + 1));
            for (const p of new Set(list)) {
              const page = copy.getPage(p - 1);
              page.setRotation(degrees((page.getRotation().angle + Number(angle.value)) % 360));
            }
            return out1(baseName(file.name) + '-rotated.pdf', copy);
          },
        };
      },
    }),
  },
  {
    id: 'images-to-pdf', name: 'Images to PDF', desc: 'Turn photos and images into a PDF, one image per page.',
    keywords: ['jpg to pdf', 'png to pdf', 'photos', 'scan'], accepts: ['image/*'],
    render(el, ctx) {
      const { out, err } = status();
      const list = orderedList(it => `${it.img.naturalWidth} × ${it.img.naturalHeight}, ${formatBytes(it.file.size)}`);
      const opts = optionControls([
        { id: 'size', label: 'Page size', type: 'select', options: [['a4', 'A4'], ['letter', 'Letter'], ['fit', 'Fit image']] },
        { id: 'orient', label: 'Orientation', type: 'select', options: [['auto', 'Automatic'], ['portrait', 'Portrait'], ['landscape', 'Landscape']] },
        { id: 'margin', label: 'Margin (mm)', type: 'number', value: 10, min: 0, max: 100, step: 1, width: '6em' },
      ]);
      const go = btn('Create PDF', async () => {
        err.textContent = ''; out.textContent = '';
        if (!list.items.length) { err.textContent = 'Add at least one image'; return; }
        go.disabled = true;
        try {
          const o = opts.values();
          const margin = Math.max(0, Number.isFinite(o.margin) ? o.margin : 0) * 72 / 25.4;
          const pdf = await PDFDocument.create();
          for (const it of list.items) {
            const head = new Uint8Array(await it.file.slice(0, 3).arrayBuffer());
            const isJpeg = head[0] === 0xFF && head[1] === 0xD8 && head[2] === 0xFF;
            let image;
            if (isJpeg) image = await pdf.embedJpg(await it.file.arrayBuffer());
            else {
              const c = h('canvas', { width: it.img.naturalWidth, height: it.img.naturalHeight });
              c.getContext('2d').drawImage(it.img, 0, 0);
              image = await pdf.embedPng(await (await canvasToBlob(c, 'image/png')).arrayBuffer());
            }
            const iw = it.img.naturalWidth * 0.75, ih = it.img.naturalHeight * 0.75; // CSS px (96 dpi) to points
            let pw, ph;
            if (o.size === 'fit') { pw = iw + 2 * margin; ph = ih + 2 * margin; }
            else {
              [pw, ph] = PAGE_SIZES[o.size];
              const landscape = o.orient === 'landscape' || (o.orient === 'auto' && iw > ih);
              if (landscape) [pw, ph] = [ph, pw];
            }
            const page = pdf.addPage([pw, ph]);
            const s = Math.min((pw - 2 * margin) / iw, (ph - 2 * margin) / ih, o.size === 'fit' ? 1 : Infinity);
            if (!(s > 0)) throw new Error('The margin is larger than the page');
            const w = iw * s, hh = ih * s;
            page.drawImage(image, { x: (pw - w) / 2, y: (ph - hh) / 2, width: w, height: hh });
          }
          const bytes = await pdf.save();
          download(pdfBlob(bytes), 'images.pdf');
          out.textContent = `Saved images.pdf (${pdf.getPageCount()} page${pdf.getPageCount() === 1 ? '' : 's'}, ${formatBytes(bytes.length)})`;
        } catch (e) { err.textContent = e.message; } finally { go.disabled = false; }
      }, true);
      el.append(
        fileDrop(async files => {
          err.textContent = '';
          for (const file of files) {
            try { list.items.push({ file, img: await loadImage(file) }); }
            catch { err.textContent = `${file.name}: this browser cannot decode the image`; }
          }
          list.draw();
        }, { accept: 'image/*', multiple: true, ctx, label: 'Drop images here or' }),
        panel(opts.el), panel(list.el, row(go)), err, out);
    },
  },
  {
    id: 'pdf-metadata', name: 'PDF Metadata', desc: 'View and edit a PDF’s title, author and other properties, and see its page sizes.',
    keywords: ['properties', 'info', 'title', 'author', 'document info'], accepts: ['application/pdf', '.pdf'],
    render(el, ctx) {
      const { out, err } = status();
      const work = h('div');
      el.append(fileDrop(async ([file]) => {
        err.textContent = ''; out.textContent = ''; work.replaceChildren();
        try {
          const doc = await loadPdf(file, { updateMetadata: false });
          const fields = [['title', 'Title'], ['author', 'Author'], ['subject', 'Subject'], ['keywords', 'Keywords (comma-separated)'], ['creator', 'Creator'], ['producer', 'Producer']];
          const getters = { title: () => doc.getTitle(), author: () => doc.getAuthor(), subject: () => doc.getSubject(), keywords: () => doc.getKeywords(), creator: () => doc.getCreator(), producer: () => doc.getProducer() };
          const inputs = Object.fromEntries(fields.map(([k]) => [k, h('input', { type: 'text', name: k, value: getters[k]() ?? '', style: 'width:100%' })]));
          const fmtDate = d => d ? d.toLocaleString() : '—';
          const pages = doc.getPages();
          const save = btn('Save PDF', async () => {
            err.textContent = ''; out.textContent = '';
            try {
              const v = k => inputs[k].value.trim();
              doc.setTitle(v('title')); doc.setAuthor(v('author')); doc.setSubject(v('subject'));
              doc.setKeywords(v('keywords') ? v('keywords').split(/[,;]/).map(s => s.trim()).filter(Boolean) : []);
              doc.setCreator(v('creator')); doc.setProducer(v('producer')); doc.setModificationDate(new Date());
              const bytes = await doc.save();
              download(pdfBlob(bytes), file.name);
              out.textContent = `Saved ${file.name} (${formatBytes(bytes.length)})`;
            } catch (e) { err.textContent = e.message; }
          }, true);
          work.append(
            panel(h('div', { class: 'cols' }, fields.map(([k, l]) => field(l, inputs[k]))), row(save)),
            panel(kvTable([['File', `${file.name} (${formatBytes(file.size)})`], ['Pages', String(pages.length)],
              ['Created', fmtDate(doc.getCreationDate())], ['Modified', fmtDate(doc.getModificationDate())]])),
            panel(h('b', {}, 'Page sizes'), table([['Page', 'Size (pt)', 'Size (mm)', 'Rotation'], ...pages.map((p, i) => {
              const { width, height } = p.getSize();
              const mm = x => (x * 25.4 / 72).toFixed(1);
              return [String(i + 1), `${+width.toFixed(2)} × ${+height.toFixed(2)}`, `${mm(width)} × ${mm(height)}`, `${p.getRotation().angle}°`];
            })])));
        } catch (e) { err.textContent = e.message; }
      }, { accept: PDF_ACCEPT, ctx, label: 'Drop a PDF here or' }), work, err, out);
    },
  },
];

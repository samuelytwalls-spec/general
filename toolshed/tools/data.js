// Tools for the 'data' category.
import { h, textTool, optionControls, fileDrop, table, panel, row, btn, copyText } from '../js/ui.js';
import { parseCsv, detectDelimiter, profile, csvToJson, jsonToCsv, cleanRows, toCsv, toMarkdown, toHtmlTable } from './lib/csv.js';
import { parseJson, formatJson, pathToString, queryJson } from './lib/json.js';
import { toYaml, parseYaml } from './lib/yaml.js';

const mono = 'font-family:var(--mono);font-size:.88rem';
const ta = (label, value = '', extra = {}) => { const t = h('textarea', { spellcheck: false, 'aria-label': label, ...extra }); t.value = value; return t; };
const err = () => h('div', { class: 'err' });
const guard = (errEl, fn) => (...a) => { try { errEl.textContent = ''; fn(...a); } catch (e) { errEl.textContent = e.message || String(e); } };
// Fill a textarea from ctx (pasted text or a dropped file) and re-run.
const fromCtx = (ctx, input, run) => { if (ctx?.file && !ctx.text) ctx.file.text().then(t => { input.value = t; run(); }); };

const DELIMS = [['auto', 'Auto-detect'], [',', 'Comma'], [';', 'Semicolon'], ['\t', 'Tab'], ['|', 'Pipe']];
const DELIM_NAME = Object.fromEntries(DELIMS);
const OUT_DELIMS = DELIMS.slice(1);
const delimOpt = (id = 'delim', label = 'Delimiter') => ({ id, label, type: 'select', options: DELIMS });
const auto = d => d === 'auto' ? undefined : d;
const TYPE_COLOR = { string: '#16a34a', number: '#2563eb', boolean: '#9333ea', null: 'var(--muted)' };
const fmt = x => x === undefined ? '' : String(Math.round(x * 1e4) / 1e4);

export default [
  {
    id: 'json-format', name: 'JSON Formatter & Validator', desc: 'Pretty-print, minify or sort JSON and pinpoint syntax errors by line and column.',
    keywords: ['beautify', 'prettify', 'lint', 'validate', 'minify', 'pretty print'], accepts: ['text/json', '.json'],
    render: (el, ctx) => textTool(el, {
      ctx, placeholder: '{"paste": ["JSON", "here"]}', outputName: 'formatted.json',
      options: [
        { id: 'mode', label: 'Mode', type: 'select', options: [['pretty', 'Pretty'], ['min', 'Minify']] },
        { id: 'indent', label: 'Indent', type: 'select', options: [['2', '2 spaces'], ['4', '4 spaces'], ['tab', 'Tab']] },
        { id: 'sort', label: 'Sort keys', type: 'checkbox' },
      ],
      transform: (s, o) => s.trim() ? formatJson(s, { indent: o.indent, minify: o.mode === 'min', sort: o.sort }) : '',
    }),
  },
  {
    id: 'json-tree', name: 'JSON Viewer', desc: 'Explore JSON as a collapsible tree and copy the path of any value.',
    keywords: ['tree', 'explorer', 'inspect', 'path', 'navigate'], accepts: ['text/json', '.json'],
    render(el, ctx) {
      const input = ta('Input', ctx?.text ?? '{"name":"Toolshed","tags":["local","private"],"stats":{"tools":120,"online":false,"owner":null}}', { style: 'min-height:120px' });
      const tree = h('div', { 'aria-label': 'JSON tree', style: mono + ';overflow:auto;margin-top:10px' });
      const path = h('code', { 'aria-label': 'Selected path' }, '$'), e = err();
      const select = (parts, ev) => { ev.stopPropagation(); path.textContent = pathToString(parts); };
      const node = (v, parts, k, depth) => {
        const key = k === undefined ? '' : [h('span', { style: 'color:var(--accent)' }, String(k)), ': '];
        if (v && typeof v === 'object') {
          const entries = Array.isArray(v) ? v.map((x, i) => [i, x]) : Object.entries(v);
          return h('details', { open: depth < 3 },
            h('summary', { style: 'cursor:pointer', onclick: ev => select(parts, ev) }, key, h('span', { class: 'muted' }, Array.isArray(v) ? `[${entries.length}]` : `{${entries.length}}`)),
            h('div', { style: 'padding-left:16px;margin-left:5px;border-left:1px solid var(--border)' }, entries.map(([ck, cv]) => node(cv, [...parts, ck], ck, depth + 1))));
        }
        const type = v === null ? 'null' : typeof v;
        return h('div', { style: 'cursor:pointer;padding-left:14px', onclick: ev => select(parts, ev) }, key, h('span', { style: 'color:' + TYPE_COLOR[type] }, JSON.stringify(v)));
      };
      const run = guard(e, () => { tree.replaceChildren(); path.textContent = '$'; if (input.value.trim()) tree.append(node(parseJson(input.value), [], undefined, 0)); });
      const setAll = open => tree.querySelectorAll('details').forEach(d => { d.open = open; });
      input.addEventListener('input', run);
      fromCtx(ctx, input, run);
      el.append(input, e, panel(row(btn('Expand all', () => setAll(true)), btn('Collapse all', () => setAll(false)),
        h('span', {}, 'Path: ', path), btn('Copy path', () => copyText(path.textContent))), tree));
      run();
    },
  },
  {
    id: 'csv-view', name: 'CSV Viewer & Profiler', desc: 'Open a CSV or TSV file as a table and profile each column: type, blanks, distinct values, min, max and mean.',
    keywords: ['spreadsheet', 'tsv', 'table', 'statistics', 'columns'], accepts: ['.csv', '.tsv', 'text/csv'],
    render(el, ctx) {
      const input = ta('Input', ctx?.text ?? '', { placeholder: 'Paste CSV or TSV here, or choose a file above', style: 'min-height:110px' });
      const info = h('p', { class: 'muted', 'aria-label': 'Summary' }), prof = h('div', { 'aria-label': 'Profile' }), rows = h('div', { 'aria-label': 'Rows' }), e = err();
      const run = guard(e, () => {
        info.textContent = ''; prof.replaceChildren(); rows.replaceChildren();
        if (!input.value.trim()) return;
        const o = opts.values(), d = auto(o.delim) ?? detectDelimiter(input.value);
        const data = parseCsv(input.value, { delimiter: d }), p = profile(data, { header: o.header }), n = data.length - (o.header ? 1 : 0);
        info.textContent = `${n} rows × ${p.length} columns · delimiter: ${DELIM_NAME[d]}${n > 500 ? ' · showing the first 500 rows' : ''}`;
        prof.append(table([['Column', 'Type', 'Empty', 'Unique', 'Min', 'Max', 'Mean'], ...p.map(c => [c.name, c.type, c.empty, c.unique, fmt(c.min), fmt(c.max), fmt(c.mean)])]));
        rows.append(table(o.header ? data : [p.map(c => c.name), ...data], { max: 500 }));
      });
      const opts = optionControls([delimOpt(), { id: 'header', label: 'First row is a header', type: 'checkbox', value: true }], run);
      input.addEventListener('input', run);
      el.append(fileDrop(([f]) => f.text().then(t => { input.value = t; run(); }), { accept: '.csv,.tsv,.txt,text/csv', ctx }),
        panel(opts.el), input, e, info, h('h3', {}, 'Column profile'), prof, h('h3', {}, 'Rows'), rows);
      run();
    },
  },
  {
    id: 'csv-json', name: 'CSV ⇄ JSON', desc: 'Convert CSV to a JSON array of objects or arrays, and JSON back to CSV.',
    keywords: ['convert', 'csv to json', 'json to csv', 'export'], accepts: ['text/csv', '.csv', '.tsv', 'text/json', '.json'],
    render: (el, ctx) => textTool(el, {
      ctx, placeholder: 'id,name\n1,Ada', outputName: 'converted.txt',
      options: [
        { id: 'dir', label: 'Direction', type: 'select', value: ctx?.file?.name?.endsWith('.json') || /^\s*[[{]/.test(ctx?.text || '') ? 'j2c' : 'c2j', options: [['c2j', 'CSV → JSON'], ['j2c', 'JSON → CSV']] },
        { id: 'header', label: 'Header row', type: 'checkbox', value: true },
        { id: 'infer', label: 'Infer types (CSV → JSON)', type: 'checkbox', value: true },
        delimOpt('delim', 'CSV delimiter'),
      ],
      transform: (s, o) => !s.trim() ? '' : o.dir === 'c2j'
        ? JSON.stringify(csvToJson(s, { header: o.header, infer: o.infer, delimiter: auto(o.delim) }), null, 2)
        : jsonToCsv(parseJson(s), { delimiter: auto(o.delim) ?? ',', header: o.header }),
    }),
  },
  {
    id: 'json-yaml', name: 'JSON ⇄ YAML', desc: 'Convert JSON to YAML and YAML (common subset) to JSON.',
    keywords: ['yml', 'convert', 'config', 'kubernetes'], accepts: ['text/json', '.json', '.yaml', '.yml'],
    render: (el, ctx) => textTool(el, {
      ctx, placeholder: '{"name": "Toolshed"}', outputName: 'converted.txt',
      options: [{ id: 'dir', label: 'Direction', type: 'select', value: /\.ya?ml$/i.test(ctx?.file?.name || '') ? 'y2j' : 'j2y', options: [['j2y', 'JSON → YAML'], ['y2j', 'YAML → JSON']] }],
      transform: (s, o) => !s.trim() ? '' : o.dir === 'j2y' ? toYaml(parseJson(s)) : JSON.stringify(parseYaml(s), null, 2),
    }),
  },
  {
    id: 'csv-clean', name: 'CSV Cleaner', desc: 'Trim cells, drop empty and duplicate rows, remove columns and change the delimiter.',
    keywords: ['dedupe', 'duplicates', 'trim', 'columns', 'tidy'], accepts: ['.csv', '.tsv', 'text/csv'],
    render(el, ctx) {
      const cols = h('div', { class: 'row', 'aria-label': 'Remove columns' }), preview = h('div', { 'aria-label': 'Preview' });
      const removed = new Set();
      let head = null, tt;
      tt = textTool(el, {
        ctx, placeholder: 'Paste CSV…', outputName: 'cleaned.csv',
        options: [
          { id: 'trim', label: 'Trim cells', type: 'checkbox', value: true },
          { id: 'empty', label: 'Remove empty rows', type: 'checkbox', value: true },
          { id: 'dedupe', label: 'Remove duplicate rows', type: 'checkbox', value: true },
          delimOpt('inDelim', 'Input delimiter'),
          { id: 'outDelim', label: 'Output delimiter', type: 'select', options: OUT_DELIMS },
        ],
        transform(s, o) {
          const rows = parseCsv(s, { delimiter: auto(o.inDelim) }), sig = JSON.stringify(rows[0] || []);
          if (sig !== head) {
            head = sig; removed.clear();
            cols.replaceChildren(h('b', {}, 'Remove columns:'), ...(rows[0] || []).map((name, j) => {
              const c = h('input', { type: 'checkbox' });
              c.addEventListener('change', () => { c.checked ? removed.add(j) : removed.delete(j); tt.run(); });
              return h('label', { class: 'chk' }, c, name.trim() || `Column ${j + 1}`);
            }));
          }
          const out = cleanRows(rows, { trim: o.trim, removeEmpty: o.empty, dedupe: o.dedupe, drop: [...removed] });
          preview.replaceChildren(out.length ? table(out, { max: 100 }) : '');
          return toCsv(out, { delimiter: o.outDelim });
        },
      });
      el.append(panel(cols), h('h3', {}, 'Preview'), preview);
    },
  },
  {
    id: 'csv-markdown', name: 'Table to Markdown', desc: 'Turn CSV or TSV into a Markdown table or an HTML table.',
    keywords: ['markdown table', 'html table', 'gfm', 'readme'], accepts: ['.csv', '.tsv', 'text/csv'],
    render: (el, ctx) => textTool(el, {
      ctx, placeholder: 'name,qty\napples,3', outputName: 'table.txt',
      options: [
        { id: 'out', label: 'Output', type: 'select', options: [['md', 'Markdown'], ['html', 'HTML']] },
        { id: 'align', label: 'Alignment', type: 'select', options: [['auto', 'Numbers right'], ['none', 'Default'], ['left', 'Left'], ['center', 'Center'], ['right', 'Right']] },
        delimOpt(),
      ],
      transform: (s, o) => { const rows = parseCsv(s, { delimiter: auto(o.delim) }); return o.out === 'md' ? toMarkdown(rows, { align: o.align }) : toHtmlTable(rows); },
    }),
  },
  {
    id: 'json-path', name: 'JSON Query', desc: 'Pick values out of JSON with paths like a.b[0], ["key"], [*] and ..name.',
    keywords: ['jsonpath', 'jq', 'query', 'select', 'filter'], accepts: ['text/json', '.json'],
    render: (el, ctx) => textTool(el, {
      ctx, initial: '{"store":{"books":[{"title":"Dune","price":9.5},{"title":"Emma","price":4}],"name":"Corner shop"}}', outputName: 'matches.json',
      options: [
        { id: 'path', label: 'Path', type: 'text', value: 'store.books[*].title', width: '320px' },
        { id: 'paths', label: 'Show paths', type: 'checkbox' },
      ],
      transform(s, o) {
        if (!s.trim()) return '';
        const r = queryJson(parseJson(s), o.path);
        return JSON.stringify(o.paths ? r : r.map(x => x.value), null, 2);
      },
    }),
  },
];

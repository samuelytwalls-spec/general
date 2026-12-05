// Tools for the 'text' category.
import { h, textTool, optionControls, panel, row, btn, copyText, kvTable, download } from '../js/ui.js';
import { textStats, formatDuration, convertCase, CASES, lineOp, LINE_OPS, findReplace, escapeRegExp, slugify, extract, EXTRACT_TYPES, cleanWhitespace, reverseChars, reverseWords, reverseLines, repeatText, wrapText } from './lib/text-tools.js';
import { renderMarkdown, htmlDocument } from './lib/markdown.js';
import { lorem } from './lib/lorem.js';

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 'es'}`;
// Separators typed as \n or \t mean a newline or a tab.
const unescapeSep = s => s.replace(/\\([nt\\])/g, (m, c) => c === 'n' ? '\n' : c === 't' ? '\t' : '\\');

const MD_CSS = '.md-preview img{max-width:100%}.md-preview table{border-collapse:collapse}.md-preview th,.md-preview td{border:1px solid var(--border);padding:4px 8px}' +
  '.md-preview blockquote{margin:0 0 1em;padding-left:12px;border-left:3px solid var(--border);color:var(--muted)}.md-preview pre{background:var(--panel2);padding:10px;border-radius:8px;overflow:auto}' +
  '.md-preview li.task{list-style:none}.md-preview .md-blocked{color:var(--muted)}';
const MD_SAMPLE = '# Markdown preview\n\nType **Markdown** on the left. Raw <b>HTML</b> is shown as text.\n\n- [x] Lists and task lists\n- `inline code` and [links](https://example.com)\n\n| Left | Right |\n|:-----|------:|\n| a    |     1 |\n\n> Quotes work too.\n';

export default [
  {
    id: 'word-count', name: 'Word Counter', desc: 'Count words, characters, sentences and paragraphs, with reading time and the most used words.',
    keywords: ['character count', 'letters', 'reading time', 'statistics', 'essay'], accepts: ['text/*'],
    render(el, ctx) {
      const ta = h('textarea', { 'aria-label': 'Input', placeholder: 'Type or paste text…', spellcheck: false, style: 'min-height:220px' });
      ta.value = ctx?.text ?? '';
      const tiles = h('div', { class: 'stats', style: 'flex-wrap:wrap;gap:12px 28px;margin:0', 'aria-label': 'Statistics' });
      const top = h('div', { 'aria-label': 'Top words' });
      const update = () => {
        const s = textStats(ta.value);
        tiles.replaceChildren(...[['words', 'Words', s.words], ['characters', 'Characters', s.characters], ['no-spaces', 'Without spaces', s.charactersNoSpaces],
          ['sentences', 'Sentences', s.sentences], ['paragraphs', 'Paragraphs', s.paragraphs], ['lines', 'Lines', s.lines],
          ['reading', 'Reading time', formatDuration(s.readingSeconds)], ['speaking', 'Speaking time', formatDuration(s.speakingSeconds)]]
          .map(([k, label, v]) => h('div', { 'data-stat': k }, h('b', {}, String(v)), label)));
        top.replaceChildren(h('b', {}, 'Top words'), s.topWords.length ? kvTable(s.topWords.map(([w, n]) => [w, String(n)])) : h('p', {}, h('small', { class: 'muted' }, 'No words yet.')));
      };
      ta.addEventListener('input', update);
      if (ctx?.file && !ctx.text) ctx.file.text().then(t => { ta.value = t; update(); });
      el.append(panel(ta), panel(tiles), panel(top));
      update();
    },
  },
  {
    id: 'case-convert', name: 'Case Converter', desc: 'Change text to UPPER, lower, Title, Sentence, camelCase, snake_case, kebab-case and more.',
    keywords: ['uppercase', 'lowercase', 'title case', 'camelcase', 'snake case', 'kebab', 'capitalize'], accepts: ['text/*'],
    render: (el, ctx) => textTool(el, {
      ctx, placeholder: 'Type or paste text…',
      options: [{ id: 'mode', label: 'Convert to', type: 'select', options: CASES }],
      transform: (s, o) => convertCase(s, o.mode),
    }),
  },
  {
    id: 'line-tools', name: 'Line Tools', desc: 'Sort, deduplicate, reverse, shuffle, trim, number or prefix the lines of a text.',
    keywords: ['sort lines', 'unique', 'dedupe', 'remove duplicates', 'shuffle', 'number lines', 'remove empty lines'], accepts: ['text/*'],
    render: (el, ctx) => textTool(el, {
      ctx, placeholder: 'One item per line…',
      options: [
        { id: 'op', label: 'Operation', type: 'select', options: LINE_OPS },
        { id: 'cs', label: 'Case sensitive', type: 'checkbox', value: true },
        { id: 'prefix', label: 'Prefix', type: 'text', width: '110px' },
        { id: 'suffix', label: 'Suffix', type: 'text', width: '110px' },
      ],
      transform: (s, o) => lineOp(s, o.op, { caseSensitive: o.cs, prefix: o.prefix, suffix: o.suffix }),
    }),
  },
  {
    id: 'find-replace', name: 'Find & Replace', desc: 'Find and replace text, with plain or regular expression search, whole words and match count.',
    keywords: ['search', 'substitute', 'regex replace', 'sed'], accepts: ['text/*'],
    render(el, ctx) {
      const info = h('div', { 'aria-label': 'Match count', style: 'margin-top:8px' });
      textTool(el, {
        ctx, placeholder: 'Text to search…',
        options: [
          { id: 'find', label: 'Find', type: 'text', width: '200px' },
          { id: 'replace', label: 'Replace with', type: 'text', width: '200px' },
          { id: 'regex', label: 'Regular expression', type: 'checkbox' },
          { id: 'cs', label: 'Case sensitive', type: 'checkbox' },
          { id: 'word', label: 'Whole word', type: 'checkbox' },
          { id: 'all', label: 'Replace all', type: 'checkbox', value: true },
        ],
        async transform(s, o) {
          info.textContent = '';
          const args = [s, o.find, o.replace, { regex: o.regex, caseSensitive: o.cs, wholeWord: o.word, all: o.all }];
          // A user-written pattern can backtrack catastrophically, so regex mode runs in a worker that is
          // stopped after 2 seconds. Plain text is escaped and cannot, so it runs here.
          const r = o.regex && o.find ? await inWorker(args) : findReplace(...args);
          info.textContent = o.find ? plural(r.count, 'match') : '';
          return r.output;
        },
      });
      let worker = null, pending = null;
      const workerUrl = URL.createObjectURL(new Blob([
        `const escapeRegExp = ${escapeRegExp.toString()};\nconst findReplace = ${findReplace.toString()};\n` +
        'onmessage = e => { try { postMessage({ ok: true, r: findReplace(...e.data) }); } catch (x) { postMessage({ ok: false, error: x.message }); } };'],
        { type: 'text/javascript' }));
      function inWorker(args) {
        if (pending) { pending.reject(new Error('')); clearTimeout(pending.timer); worker.terminate(); worker = null; }
        if (!worker) worker = new Worker(workerUrl);
        return new Promise((resolve, reject) => {
          const p = pending = { reject, timer: setTimeout(() => {
            worker.terminate(); worker = null; pending = null;
            reject(new Error('Stopped after 2 seconds: the pattern is too slow on this text (catastrophic backtracking, e.g. nested quantifiers like (a+)+).'));
          }, 2000) };
          worker.onmessage = ({ data }) => {
            if (pending !== p) return;
            clearTimeout(p.timer); pending = null;
            data.ok ? resolve(data.r) : reject(new Error(data.error));
          };
          worker.postMessage(args);
        });
      }
      el.append(info);
    },
  },
  {
    id: 'markdown', name: 'Markdown Preview', desc: 'Write Markdown and see it rendered side by side, then copy or download the HTML.',
    keywords: ['md', 'readme', 'markdown to html', 'gfm', 'render'], accepts: ['text/*', '.md', '.markdown'],
    render(el, ctx) {
      const src = h('textarea', { 'aria-label': 'Markdown source', spellcheck: false, style: 'min-height:440px' });
      src.value = ctx?.text ?? MD_SAMPLE;
      // The renderer escapes all source HTML and filters URLs, so its output is safe to assign as HTML.
      const view = h('div', { class: 'md-preview', 'aria-label': 'Preview', style: 'border:1px solid var(--border);border-radius:8px;padding:2px 16px;overflow:auto;min-height:440px;max-height:75vh' });
      const e = h('div', { class: 'err' });
      let html = '';
      const run = () => {
        try { e.textContent = ''; html = renderMarkdown(src.value); view.innerHTML = html; } catch (x) { e.textContent = 'Could not render: ' + (x.message || x); }
      };
      const title = () => (/^ {0,3}#{1,6}[ \t]+(.+?)[ \t#]*$/m.exec(src.value)?.[1] || 'Document');
      let t = null; src.addEventListener('input', () => { clearTimeout(t); t = setTimeout(run, 120); });
      if (ctx?.file && !ctx.text) ctx.file.text().then(t => { src.value = t; run(); });
      el.append(h('style', {}, MD_CSS),
        panel(row(btn('Copy HTML', () => copyText(html)), btn('Download .html', () => download(htmlDocument(html, title()), 'document.html', 'text/html'), true))),
        h('div', { class: 'cols' }, src, view), e);
      run();
    },
  },
  {
    id: 'lorem', name: 'Lorem Ipsum Generator', desc: 'Generate placeholder text by paragraphs, sentences or words.',
    keywords: ['placeholder', 'dummy text', 'filler', 'lipsum'],
    render(el) {
      const out = h('textarea', { readOnly: true, spellcheck: false, 'aria-label': 'Output', style: 'min-height:320px' });
      const opts = optionControls([
        { id: 'count', label: 'Count', type: 'number', value: 3, min: 1, max: 1000, width: '90px' },
        { id: 'type', label: 'Of', type: 'select', options: [['paragraphs', 'Paragraphs'], ['sentences', 'Sentences'], ['words', 'Words']] },
        { id: 'start', label: 'Start with "Lorem ipsum…"', type: 'checkbox', value: true },
      ], () => gen());
      const gen = () => { const o = opts.values(); out.value = lorem({ type: o.type, count: o.count, startWithLorem: o.start }); };
      el.append(panel(opts.el, row(btn('Generate', gen, true), btn('Copy', () => copyText(out.value)), btn('Download', () => download(out.value, 'lorem.txt', 'text/plain')))), out);
      gen();
    },
  },
  {
    id: 'slugify', name: 'Slug Generator', desc: 'Turn titles into clean URL slugs: lowercase, accents removed, one per line.',
    keywords: ['slug', 'url', 'permalink', 'seo', 'kebab'], accepts: ['text/*'],
    render: (el, ctx) => textTool(el, {
      ctx, placeholder: 'Crème Brûlée: A Recipe!',
      options: [
        { id: 'sep', label: 'Separator', type: 'select', options: [['-', 'Hyphen -'], ['_', 'Underscore _'], ['.', 'Dot .'], ['', 'None']] },
        { id: 'max', label: 'Max length (0 = none)', type: 'number', value: 0, min: 0, width: '90px' },
      ],
      transform: (s, o) => s.split('\n').map(l => slugify(l, { sep: o.sep, maxLength: o.max || 0 })).join('\n'),
    }),
  },
  {
    id: 'extract', name: 'Extract Emails, URLs & More', desc: 'Pull URLs, email addresses, phone numbers, numbers, hashtags or @mentions out of any text.',
    keywords: ['email extractor', 'url extractor', 'link', 'phone', 'hashtag', 'mention', 'scrape'], accepts: ['text/*'],
    render: (el, ctx) => textTool(el, {
      ctx, placeholder: 'Paste text containing links, emails…',
      options: [
        { id: 'type', label: 'Extract', type: 'select', options: EXTRACT_TYPES },
        { id: 'unique', label: 'Unique only', type: 'checkbox', value: true },
      ],
      transform: (s, o) => extract(s, o.type, { unique: o.unique }).join('\n'),
    }),
  },
  {
    id: 'whitespace', name: 'Whitespace Cleaner', desc: 'Convert tabs, trim trailing spaces, collapse blank lines, straighten smart quotes and remove invisible characters.',
    keywords: ['tabs to spaces', 'trim', 'zero width', 'nbsp', 'smart quotes', 'clean text'], accepts: ['text/*'],
    render(el, ctx) {
      const info = h('div', { 'aria-label': 'Invisible count', style: 'margin-top:8px' });
      textTool(el, {
        ctx, placeholder: 'Paste text to clean…',
        options: [
          { id: 'tabs', label: 'Indentation', type: 'select', options: [['keep', 'Keep as is'], ['spaces', 'Tabs → spaces'], ['tabs', 'Leading spaces → tabs']] },
          { id: 'width', label: 'Tab width', type: 'number', value: 4, min: 1, max: 16, width: '70px' },
          { id: 'trimTrailing', label: 'Trim trailing spaces', type: 'checkbox', value: true },
          { id: 'collapseBlank', label: 'Collapse blank lines', type: 'checkbox', value: true },
          { id: 'collapseSpaces', label: 'Collapse runs of spaces', type: 'checkbox' },
          { id: 'ascii', label: 'Smart quotes & dashes → ASCII', type: 'checkbox' },
          { id: 'invisible', label: 'Remove zero-width & non-breaking spaces', type: 'checkbox', value: true },
        ],
        transform(s, o) {
          const r = cleanWhitespace(s, o);
          info.textContent = `Found ${r.invisible} zero-width or non-breaking character${r.invisible === 1 ? '' : 's'}`;
          return r.output;
        },
      });
      el.append(info);
    },
  },
  {
    id: 'text-transform', name: 'Reverse, Repeat & Wrap Text', desc: 'Reverse characters, words or lines, repeat text N times, or hard-wrap it at a column.',
    keywords: ['reverse text', 'backwards', 'repeat', 'word wrap', 'flip'], accepts: ['text/*'],
    render: (el, ctx) => textTool(el, {
      ctx, placeholder: 'Type or paste text…',
      options: [
        { id: 'mode', label: 'Transform', type: 'select', options: [['chars', 'Reverse characters'], ['words', 'Reverse words'], ['lines', 'Reverse line order'], ['repeat', 'Repeat'], ['wrap', 'Wrap at column']] },
        { id: 'n', label: 'Times', type: 'number', value: 3, min: 1, max: 10000, width: '80px' },
        { id: 'sep', label: 'Separator (\\n = newline)', type: 'text', value: '\\n', width: '90px' },
        { id: 'width', label: 'Column', type: 'number', value: 80, min: 1, width: '80px' },
      ],
      transform: (s, o) => o.mode === 'chars' ? reverseChars(s) : o.mode === 'words' ? reverseWords(s) : o.mode === 'lines' ? reverseLines(s)
        : o.mode === 'repeat' ? repeatText(s, o.n, unescapeSep(o.sep)) : wrapText(s, o.width),
    }),
  },
];

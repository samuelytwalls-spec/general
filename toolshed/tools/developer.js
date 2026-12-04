// Tools for the 'developer' category.
import { h, textTool, optionControls, panel, row, btn, field, kvTable, table, copyText } from '../js/ui.js';
import { utf8ToBase64, base64ToUtf8, urlEncode, urlDecode, parseUrl, encodeHtmlEntities, decodeHtmlEntities, escapeString, unescapeString, parseBigInt, formatBigInt, bytesToHex, bytesToBase64 } from './lib/encoding.js';
import { decodeJwt, verifyJwt } from './lib/dev-jwt.js';
import { digest, HASH_ALGORITHMS } from './lib/dev-hash.js';
import { uuids, formatUuid, inspectUuid, nanoid, NANOID_ALPHABET } from './lib/dev-ids.js';
import { parseTimestamp, describeTime } from './lib/dev-time.js';
import { runRegex } from './lib/dev-regex.js';
import { diffLines, diffWords, unifiedDiff, sideBySide } from './lib/diff.js';
import { formatSql, minifySql } from './lib/sql.js';
import { explainCron, nextRuns } from './lib/dev-cron.js';

const mono = 'font-family:var(--mono);font-size:.88rem';
const ta = (label, value = '', extra = {}) => { const t = h('textarea', { spellcheck: false, 'aria-label': label, ...extra }); t.value = value; return t; };
const input = (label, value = '', extra = {}) => h('input', { type: 'text', value, 'aria-label': label, spellcheck: false, ...extra });
const err = () => h('div', { class: 'err' });
// Run fn, showing a thrown error in errEl instead of propagating it.
const guard = (errEl, fn) => async (...a) => { try { errEl.textContent = ''; await fn(...a); } catch (e) { errEl.textContent = e.message || String(e); } };

const DIFF_COLORS = { del: 'background:color-mix(in srgb,#e5484d 22%,transparent)', add: 'background:color-mix(in srgb,#30a46c 24%,transparent)' };

export default [
  {
    id: 'base64', name: 'Base64 Encode / Decode', desc: 'Convert text to and from Base64, including URL-safe Base64.',
    keywords: ['b64', 'encode', 'decode', 'atob', 'btoa'], accepts: ['text/*'],
    render: (el, ctx) => textTool(el, {
      ctx, placeholder: 'Type or paste text…',
      options: [
        { id: 'mode', label: 'Mode', type: 'select', options: [['enc', 'Encode'], ['dec', 'Decode']] },
        { id: 'url', label: 'URL-safe', type: 'checkbox' },
      ],
      transform: (s, o) => o.mode === 'enc' ? utf8ToBase64(s, { urlSafe: o.url }) : base64ToUtf8(s),
    }),
  },
  {
    id: 'url-encode', name: 'URL Encode / Decode & Parser', desc: 'Percent-encode or decode text and split a URL into its parts and query parameters.',
    keywords: ['percent', 'encodeURIComponent', 'query string', 'uri'], accepts: ['text/url'],
    render(el, ctx) {
      textTool(el, {
        ctx, placeholder: 'Text or URL…',
        options: [
          { id: 'mode', label: 'Mode', type: 'select', options: [['comp', 'Encode component'], ['full', 'Encode full URL'], ['dec', 'Decode']] },
          { id: 'plus', label: 'Decode + as space', type: 'checkbox' },
        ],
        transform: (s, o) => o.mode === 'dec' ? urlDecode(s, { plusAsSpace: o.plus }) : urlEncode(s, { full: o.mode === 'full' }),
      });
      const u = input('URL to parse', /^https?:\/\//.test(ctx?.text?.trim() || '') ? ctx.text.trim() : 'https://example.com:8080/path/page?q=hello%20world&lang=en#top', { style: 'width:100%' });
      const out = h('div'), e = err();
      const run = guard(e, () => {
        out.replaceChildren();
        const p = parseUrl(u.value);
        out.append(kvTable([['Protocol', p.protocol], ['Host', p.hostname], ['Port', p.port || '(default)'], ['Path', p.pathname], ['Query', p.search], ['Fragment', p.hash], ['Origin', p.origin],
          ...(p.username ? [['User', p.username]] : [])]),
        p.params.length ? h('div', { style: 'margin-top:10px' }, table([['Parameter', 'Value'], ...p.params])) : '');
      });
      u.addEventListener('input', run);
      el.append(panel(h('b', {}, 'URL parser'), field('URL', u), e, out));
      run();
    },
  },
  {
    id: 'html-entities', name: 'HTML Entity Encode / Decode', desc: 'Escape text for HTML or decode named and numeric entities.',
    keywords: ['escape', 'unescape', '&amp;', 'html'], accepts: ['text/*'],
    render: (el, ctx) => textTool(el, {
      ctx, placeholder: '<p>Café & “quotes”</p>',
      options: [
        { id: 'mode', label: 'Mode', type: 'select', options: [['enc', 'Encode'], ['dec', 'Decode']] },
        { id: 'na', label: 'Non-ASCII characters', type: 'select', options: [['keep', 'Keep as is'], ['named', 'Named entities'], ['numeric', 'Numeric entities']] },
      ],
      transform: (s, o) => o.mode === 'enc' ? encodeHtmlEntities(s, { nonAscii: o.na }) : decodeHtmlEntities(s),
    }),
  },
  {
    id: 'jwt', name: 'JWT Decoder', desc: 'Decode a JSON Web Token, check its dates and verify HS256/384/512 signatures.',
    keywords: ['json web token', 'bearer', 'claims', 'hs256'], accepts: ['text/jwt'],
    render(el, ctx) {
      const tok = ta('Input', ctx?.text?.trim() || '', { placeholder: 'eyJhbGciOi…', style: 'min-height:110px' });
      const hdr = h('pre', { class: 'out', 'aria-label': 'Header' }), pay = h('pre', { class: 'out', 'aria-label': 'Payload' });
      const info = h('div'), e = err();
      const secret = input('Secret', '', { placeholder: 'Secret for HS256/384/512' });
      const b64 = h('input', { type: 'checkbox' });
      const verdict = h('div', { 'aria-label': 'Signature status', style: 'font-weight:600;margin-top:8px' });
      const run = guard(e, () => {
        hdr.textContent = pay.textContent = ''; info.replaceChildren(); verdict.textContent = '';
        if (!tok.value.trim()) return;
        const d = decodeJwt(tok.value);
        hdr.textContent = JSON.stringify(d.header, null, 2); pay.textContent = JSON.stringify(d.payload, null, 2);
        const names = { exp: 'Expires (exp)', iat: 'Issued at (iat)', nbf: 'Not before (nbf)' };
        info.append(kvTable([['Algorithm', d.header.alg ?? '—'],
          ...Object.entries(d.times).map(([k, t]) => [names[k], `${t.toISOString()} (${t.toLocaleString()})`]),
          ['Status', d.expired ? 'Expired' : d.notYetValid ? 'Not yet valid' : d.times.exp ? 'Valid (not expired)' : 'No expiry']]));
      });
      const verify = guard(e, async () => {
        verdict.textContent = '';
        if (!secret.value) return;
        verdict.textContent = await verifyJwt(tok.value, secret.value, { secretIsBase64: b64.checked }) ? '✓ Signature verified' : '✗ Invalid signature';
      });
      tok.addEventListener('input', () => { run(); verify(); });
      secret.addEventListener('input', verify); b64.addEventListener('change', verify);
      el.append(panel(h('b', {}, 'Token'), tok), e, h('div', { class: 'cols' }, h('div', {}, h('b', {}, 'Header'), hdr), h('div', {}, h('b', {}, 'Payload'), pay)),
        panel(info), panel(row(field('Secret', secret), h('label', { class: 'chk' }, b64, 'Secret is Base64')), verdict),
        h('p', { class: 'muted' }, 'Decoding does not verify the token. Everything happens in this browser.'));
      run();
    },
  },
  {
    id: 'hash', name: 'Hash Generator', desc: 'MD5, SHA-1, SHA-256, SHA-384 and SHA-512 of text, with optional HMAC key.',
    keywords: ['md5', 'sha256', 'sha1', 'checksum', 'hmac', 'digest'], accepts: ['text/*'],
    render(el, ctx) {
      const src = ta('Input', ctx?.text ?? '', { placeholder: 'Text to hash…' });
      const opts = optionControls([
        { id: 'key', label: 'HMAC key (optional)', type: 'text' },
        { id: 'enc', label: 'Output', type: 'select', options: [['hex', 'Hex'], ['b64', 'Base64']] },
      ], () => run());
      const out = h('div', { 'aria-label': 'Hashes' }), e = err();
      let seq = 0;
      const run = guard(e, async () => {
        const my = ++seq, o = opts.values(), te = new TextEncoder();
        const key = o.key ? te.encode(o.key) : undefined;
        const res = [];
        for (const alg of HASH_ALGORITHMS) {
          const d = await digest(alg, te.encode(src.value), key);
          res.push([(key ? 'HMAC-' : '') + alg, o.enc === 'hex' ? bytesToHex(d) : bytesToBase64(d)]);
        }
        if (my === seq) out.replaceChildren(kvTable(res.map(([k, v]) => [k, h('span', { style: mono + ';word-break:break-all' }, v, ' ', btn('Copy', () => copyText(v)))])));
      });
      src.addEventListener('input', run);
      el.append(panel(opts.el), src, e, panel(out));
      run();
    },
  },
  {
    id: 'uuid', name: 'UUID Generator', desc: 'Generate UUID v4 or time-ordered v7 in bulk, and inspect any UUID.',
    keywords: ['guid', 'v4', 'v7', 'unique id', 'random id'],
    render(el) {
      const opts = optionControls([
        { id: 'v', label: 'Version', type: 'select', options: [['4', 'v4 (random)'], ['7', 'v7 (time-ordered)']] },
        { id: 'n', label: 'Count (1–1000)', type: 'number', value: 5, min: 1, max: 1000 },
        { id: 'upper', label: 'Uppercase', type: 'checkbox' },
        { id: 'nodash', label: 'No dashes', type: 'checkbox' },
      ], () => gen());
      const out = ta('Output', '', { readOnly: true }), e = err();
      const gen = guard(e, () => {
        const o = opts.values(), n = Math.round(o.n);
        if (!(n >= 1 && n <= 1000)) throw new Error('Count must be between 1 and 1000');
        out.value = uuids(Number(o.v), n).map(u => formatUuid(u, { upper: o.upper, dashes: !o.nodash })).join('\n');
      });
      const q = input('UUID to inspect', '', { placeholder: 'Paste a UUID', style: 'width:100%' });
      const info = h('div'), e2 = err();
      const inspect = guard(e2, () => {
        info.replaceChildren();
        if (!q.value.trim()) return;
        const r = inspectUuid(q.value);
        info.append(kvTable([['Canonical', r.canonical], ['Version', r.version ?? '—'], ['Variant', r.variant], ...(r.timestamp ? [['Timestamp', `${r.timestamp.toISOString()} (${r.timestamp.toLocaleString()})`]] : [])]));
      });
      q.addEventListener('input', inspect);
      el.append(panel(opts.el, row(btn('Generate', gen, true), btn('Copy', () => copyText(out.value)))), out, e,
        panel(h('b', {}, 'Inspect a UUID'), q, e2, info));
      gen();
    },
  },
  {
    id: 'timestamp', name: 'Timestamp Converter', desc: 'Convert Unix seconds or milliseconds to dates and back, with a live clock.',
    keywords: ['unix', 'epoch', 'date', 'iso 8601', 'time'],
    render(el, ctx) {
      const now = h('div', { class: 'out', 'aria-label': 'Now' });
      const tick = () => { const t = Date.now(); now.textContent = `${Math.floor(t / 1000)}  ·  ${t} ms  ·  ${new Date(t).toISOString()}`; };
      const timer = setInterval(() => { if (!now.isConnected) clearInterval(timer); else tick(); }, 1000);
      tick();
      const q = input('Timestamp or date', ctx?.text?.trim() || String(Math.floor(Date.now() / 1000)), { style: 'min-width:280px' });
      const unit = h('select', { 'aria-label': 'Unit' }, [['auto', 'Auto-detect'], ['s', 'Seconds'], ['ms', 'Milliseconds'], ['us', 'Microseconds'], ['ns', 'Nanoseconds']].map(([v, l]) => h('option', { value: v }, l)));
      const out = h('div'), e = err();
      const run = guard(e, () => {
        out.replaceChildren();
        const { date, unit: u } = parseTimestamp(q.value, unit.value);
        const d = describeTime(date);
        out.append(kvTable([['Read as', { s: 'Unix seconds', ms: 'Unix milliseconds', us: 'Unix microseconds', ns: 'Unix nanoseconds', date: 'Date string' }[u]],
          ['Unix seconds', d.unixSeconds], ['Unix milliseconds', d.unixMs], ['ISO 8601 (UTC)', d.iso], ['UTC', d.utc],
          ['Local', date.toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'long' })], ['Relative', d.relative]]));
      });
      q.addEventListener('input', run); unit.addEventListener('change', run);
      el.append(panel(h('b', {}, 'Now'), now, row(btn('Use now', () => { q.value = String(Math.floor(Date.now() / 1000)); run(); }))),
        panel(row(field('Timestamp or date', q), field('Unit', unit))), e, panel(out));
      run();
    },
  },
  {
    id: 'regex', name: 'Regex Tester', desc: 'Test JavaScript regular expressions with highlighted matches, groups and replace preview.',
    keywords: ['regular expression', 'regexp', 'pattern', 'match'], accepts: ['text/*'],
    render(el, ctx) {
      const pat = input('Pattern', '(\\w+)@(\\w+)\\.com', { style: 'flex:1;min-width:240px;' + mono });
      const flags = input('Flags', 'g', { style: 'width:80px;' + mono });
      const text = ta('Test text', ctx?.text ?? 'alice@example.com, bob@test.com', { style: 'min-height:140px' });
      const rep = input('Replacement', '', { placeholder: 'e.g. $2: $1', style: 'width:100%;' + mono });
      const hl = h('div', { class: 'out', 'aria-label': 'Highlighted matches' }), status = h('div', { class: 'muted', 'aria-label': 'Match count' });
      const groups = h('div'), replaced = ta('Replace preview', '', { readOnly: true, style: 'min-height:100px' }), e = err();
      // Matching runs in a worker built from runRegex's source so a catastrophic pattern can be terminated.
      const src = `const runRegex = ${runRegex.toString()};\nonmessage = e => { try { postMessage({ ok: true, r: runRegex(e.data) }); } catch (x) { postMessage({ ok: false, error: x.message }); } };`;
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      let worker = null, timer = null, seq = 0;
      const run = () => {
        const my = ++seq;
        clearTimeout(timer);
        if (!worker) worker = new Worker(url);
        worker.onmessage = ({ data }) => {
          if (my !== seq) return;
          clearTimeout(timer);
          if (!data.ok) { e.textContent = data.error; status.textContent = ''; hl.replaceChildren(); groups.replaceChildren(); replaced.value = ''; return; }
          e.textContent = ''; show(data.r);
        };
        timer = setTimeout(() => {
          worker.terminate(); worker = null;
          e.textContent = 'Stopped after 2 seconds: the pattern is too slow on this text (catastrophic backtracking, e.g. nested quantifiers like (a+)+).';
        }, 2000);
        worker.postMessage({ pattern: pat.value, flags: flags.value, text: text.value, replacement: rep.value === '' ? null : rep.value });
      };
      function show(r) {
        status.textContent = `${r.matches.length}${r.truncated ? '+' : ''} match${r.matches.length === 1 ? '' : 'es'}`;
        const parts = []; let pos = 0;
        for (const m of r.matches) {
          parts.push(text.value.slice(pos, m.index), h('mark', {}, text.value.slice(m.index, m.end) || '∅'));
          pos = Math.max(pos, m.end);
        }
        parts.push(text.value.slice(pos));
        hl.replaceChildren(...parts);
        const nG = Math.max(0, ...r.matches.map(m => m.groups.length));
        groups.replaceChildren(r.matches.length ? table([['#', 'Index', 'Match', ...Array.from({ length: nG }, (_, i) => `Group ${i + 1}`), ...(r.matches[0].named ? ['Named'] : [])],
          ...r.matches.slice(0, 500).map((m, i) => [i + 1, m.index, m.text, ...Array.from({ length: nG }, (_, j) => m.groups[j] ?? ''), ...(m.named ? [JSON.stringify(m.named)] : [])])]) : '');
        replaced.value = r.replaced ?? '';
      }
      for (const x of [pat, flags, text, rep]) x.addEventListener('input', run);
      el.append(panel(row(field('Pattern', pat), field('Flags', flags))), text, e, status, hl,
        panel(h('b', {}, 'Matches'), groups), panel(field('Replacement ($1, $<name>, $&)', rep), replaced));
      run();
    },
  },
  {
    id: 'diff', name: 'Diff Checker', desc: 'Compare two texts line by line or word by word, side by side or unified.',
    keywords: ['compare', 'difference', 'changes', 'patch'], accepts: ['text/*'],
    render(el, ctx) {
      const a = ta('Original', ctx?.text ?? ''), b = ta('Changed');
      const opts = optionControls([
        { id: 'view', label: 'View', type: 'select', options: [['side', 'Side by side'], ['unified', 'Unified']] },
        { id: 'words', label: 'Highlight changed words', type: 'checkbox', value: true },
        { id: 'ws', label: 'Ignore whitespace', type: 'checkbox' },
        { id: 'case', label: 'Ignore case', type: 'checkbox' },
      ], () => run());
      const out = h('div', { 'aria-label': 'Diff' }), stats = h('div', { class: 'muted', 'aria-label': 'Diff summary' }), e = err();
      let unifiedText = '';
      const run = guard(e, () => {
        const o = opts.values(), d = diffLines(a.value, b.value, { ignoreWhitespace: o.ws, ignoreCase: o.case });
        const add = d.ops.filter(x => x.op === '+').length, del = d.ops.filter(x => x.op === '-').length;
        stats.textContent = add || del ? `${add} line${add === 1 ? '' : 's'} added, ${del} removed` : 'No differences';
        unifiedText = unifiedDiff(d);
        if (o.view === 'unified') {
          out.replaceChildren(h('pre', { class: 'out' }, unifiedText.split('\n').map(l => h('div', { style: l.startsWith('+') && !l.startsWith('+++') ? DIFF_COLORS.add : l.startsWith('-') && !l.startsWith('---') ? DIFF_COLORS.del : '' }, l || ' '))));
          return;
        }
        const words = (l, r, side) => diffWords(l, r, { ignoreWhitespace: o.ws, ignoreCase: o.case }).filter(p => p.op === '=' || p.op === side)
          .map(p => p.op === '=' ? p.text : h('span', { style: (side === '+' ? DIFF_COLORS.add : DIFF_COLORS.del).replace(/\d+%/, '55%') }, p.text));
        const rows = sideBySide(d).map(r => {
          const mk = (s, isLeft) => {
            if (!s) return [h('td', { class: 'muted' }), h('td', { style: 'background:var(--panel2)' })];
            const bg = r.type === 'same' ? '' : isLeft ? DIFF_COLORS.del : DIFF_COLORS.add;
            const content = r.type === 'change' && o.words ? words(r.left.text, r.right.text, isLeft ? '-' : '+') : s.text;
            return [h('td', { class: 'muted', style: 'text-align:right' }, s.n), h('td', { style: `white-space:pre-wrap;${mono};${bg}` }, content)];
          };
          return h('tr', {}, mk(r.left, true), mk(r.right, false));
        });
        out.replaceChildren(h('div', { class: 'tablewrap', style: 'max-height:none' }, h('table', {}, h('tbody', {}, rows))));
      });
      a.addEventListener('input', run); b.addEventListener('input', run);
      el.append(panel(opts.el), h('div', { class: 'cols' }, h('div', {}, h('b', {}, 'Original'), a), h('div', {}, h('b', {}, 'Changed'), b)),
        e, row(stats, btn('Copy unified diff', () => copyText(unifiedText))), out);
      run();
    },
  },
  {
    id: 'sql-format', name: 'SQL Formatter', desc: 'Pretty-print or minify SQL queries with uppercase keywords and indented subqueries.',
    keywords: ['sql', 'beautify', 'query', 'minify', 'pretty print'], accepts: ['text/*'],
    render: (el, ctx) => textTool(el, {
      ctx, placeholder: 'select id, name from users where active = 1 order by name', outputName: 'query.sql',
      options: [
        { id: 'mode', label: 'Mode', type: 'select', options: [['fmt', 'Format'], ['min', 'Minify']] },
        { id: 'indent', label: 'Indent', type: 'select', options: [['2', '2 spaces'], ['4', '4 spaces'], ['tab', 'Tab']] },
        { id: 'upper', label: 'Uppercase keywords', type: 'checkbox', value: true },
      ],
      transform: (s, o) => o.mode === 'min' ? minifySql(s) : formatSql(s, { indent: o.indent === 'tab' ? '\t' : ' '.repeat(Number(o.indent)), upper: o.upper }),
    }),
  },
  {
    id: 'number-base', name: 'Number Base Converter', desc: 'Convert integers of any size between binary, octal, decimal, hex and any base 2–36.',
    keywords: ['binary', 'hex', 'octal', 'decimal', 'radix', 'bigint'],
    render(el) {
      const q = input('Number', '255', { style: 'min-width:280px;' + mono });
      const opts = optionControls([
        { id: 'from', label: 'Input base (2–36)', type: 'number', value: 10, min: 2, max: 36 },
        { id: 'to', label: 'Custom output base', type: 'number', value: 36, min: 2, max: 36 },
      ], () => run());
      const out = h('div', { 'aria-label': 'Conversions' }), e = err();
      const run = guard(e, () => {
        out.replaceChildren();
        const o = opts.values(), n = parseBigInt(q.value, o.from);
        out.append(kvTable([['Binary (2)', formatBigInt(n, 2)], ['Octal (8)', formatBigInt(n, 8)], ['Decimal (10)', formatBigInt(n, 10)], ['Hexadecimal (16)', formatBigInt(n, 16)],
          [`Base ${o.to}`, formatBigInt(n, o.to)]].map(([k, v]) => [k, h('span', { style: mono + ';word-break:break-all' }, v)])));
      });
      q.addEventListener('input', run);
      el.append(panel(row(field('Number', q)), opts.el), e, panel(out));
      run();
    },
  },
  {
    id: 'json-escape', name: 'String Escape / Unescape', desc: 'Escape or unescape text for JSON strings, JavaScript string literals and CSV fields.',
    keywords: ['escape', 'unescape', 'json string', 'backslash', 'quote'], accepts: ['text/*'],
    render: (el, ctx) => textTool(el, {
      ctx, placeholder: 'Line one\nSays "hi"',
      options: [
        { id: 'kind', label: 'Format', type: 'select', options: [['json', 'JSON'], ['js', 'JavaScript'], ['csv', 'CSV field']] },
        { id: 'mode', label: 'Mode', type: 'select', options: [['esc', 'Escape'], ['unesc', 'Unescape']] },
      ],
      transform: (s, o) => o.mode === 'esc' ? escapeString(s, o.kind) : unescapeString(s, o.kind),
    }),
  },
  {
    id: 'nanoid', name: 'NanoID Generator', desc: 'Generate compact random IDs with a custom alphabet and length.',
    keywords: ['nanoid', 'random id', 'short id', 'token'],
    render(el) {
      const presets = { url: NANOID_ALPHABET, alnum: '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz', lower: '0123456789abcdefghijklmnopqrstuvwxyz', hex: '0123456789abcdef', num: '0123456789' };
      const opts = optionControls([
        { id: 'preset', label: 'Alphabet', type: 'select', options: [['url', 'URL-safe (A-Za-z0-9_-)'], ['alnum', 'Alphanumeric'], ['lower', 'Lowercase + digits'], ['hex', 'Hex'], ['num', 'Digits'], ['custom', 'Custom']] },
        { id: 'custom', label: 'Custom alphabet', type: 'text', value: 'abcdef123456' },
        { id: 'size', label: 'Length', type: 'number', value: 21, min: 1, max: 1024 },
        { id: 'n', label: 'Count', type: 'number', value: 5, min: 1, max: 1000 },
      ], () => gen());
      const out = ta('Output', '', { readOnly: true }), e = err();
      const gen = guard(e, () => {
        const o = opts.values(), n = Math.round(o.n);
        if (!(n >= 1 && n <= 1000)) throw new Error('Count must be between 1 and 1000');
        const alphabet = o.preset === 'custom' ? o.custom : presets[o.preset];
        out.value = Array.from({ length: n }, () => nanoid(Math.round(o.size), alphabet)).join('\n');
      });
      el.append(panel(opts.el, row(btn('Generate', gen, true), btn('Copy', () => copyText(out.value)))), out, e);
      gen();
    },
  },
  {
    id: 'cron', name: 'Cron Explainer', desc: 'Explain a 5-field cron expression in plain English and list its next run times.',
    keywords: ['crontab', 'schedule', 'cron expression'],
    render(el, ctx) {
      const q = input('Cron expression', ctx?.text?.trim() || '30 9 * * 1-5', { style: 'min-width:280px;' + mono });
      const utc = h('input', { type: 'checkbox' });
      const text = h('p', { 'aria-label': 'Explanation', style: 'font-size:1.15rem;font-weight:600' }), runs = h('ol', { 'aria-label': 'Next runs' }), e = err();
      const run = guard(e, () => {
        text.textContent = ''; runs.replaceChildren();
        text.textContent = explainCron(q.value);
        const next = nextRuns(q.value, new Date(), 5, { utc: utc.checked });
        runs.replaceChildren(...next.map(d => h('li', { style: mono }, utc.checked ? d.toISOString().replace('T', ' ').slice(0, 16) + ' UTC' : d.toLocaleString(undefined, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }))));
        if (!next.length) runs.append(h('li', { class: 'muted' }, 'No run in the next 5 years'));
      });
      q.addEventListener('input', run); utc.addEventListener('change', run);
      el.append(panel(row(field('Expression (minute hour day month weekday)', q), h('label', { class: 'chk' }, utc, 'Show UTC'))), e, panel(text, h('b', {}, 'Next runs'), runs),
        h('p', { class: 'muted' }, 'Supports *, lists, ranges, steps, month and weekday names, and @hourly/@daily/@weekly/@monthly/@yearly.'));
      run();
    },
  },
];

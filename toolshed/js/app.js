import { categories, tools, toolById, accepts } from './registry.js';
import { h, toast, btn, panel, formatBytes } from './ui.js';
import * as store from './store.js';

const view = document.getElementById('view');
let pendingCtx = null; // file/text handed from the home drop zone to the next tool opened

// ---------- theme ----------
function applyTheme() {
  const t = store.get('theme', 'auto');
  if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
}
applyTheme();
document.getElementById('theme-btn').onclick = () => {
  const dark = document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
  store.set('theme', dark ? 'light' : 'dark'); applyTheme();
};
document.getElementById('menu-btn').onclick = () => document.getElementById('sidebar').classList.toggle('open');

// ---------- sidebar ----------
document.getElementById('nav-cats').append(...categories.map(c =>
  h('a', { href: `#/c/${c.id}`, 'data-nav': 'c/' + c.id }, c.name, h('span', { class: 'count' }, c.tools.length))));

// ---------- cards ----------
function starBtn(tool) {
  const b = h('button', { class: 'star', type: 'button', title: 'Favorite', 'aria-label': 'Favorite ' + tool.name });
  const sync = () => { const on = store.isFav(tool.id); b.textContent = on ? '★' : '☆'; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); };
  b.onclick = e => { e.preventDefault(); e.stopPropagation(); store.toggleFav(tool.id); sync(); };
  sync(); return b;
}
const card = t => h('a', { class: 'card', href: `#/t/${t.id}` }, starBtn(t), h('b', {}, t.name), h('span', {}, t.desc));
const grid = list => list.length ? h('div', { class: 'grid' }, list.map(card)) : h('p', { class: 'muted' }, 'Nothing here yet.');

// ---------- views ----------
function homeView() {
  const results = h('div');
  const zone = h('div', { class: 'drop', tabindex: 0 },
    h('h1', {}, 'Private tools that run in your browser'),
    h('p', {}, 'Drop a file or paste text anywhere on this page to find a tool for it. Nothing is uploaded.'),
    h('p', {}, btn('Choose a file', () => { const i = h('input', { type: 'file' }); i.onchange = () => i.files[0] && suggest({ file: i.files[0] }); i.click(); }, true)),
    h('div', { class: 'stats', style: 'justify-content:center' },
      h('div', {}, h('b', {}, tools.length), 'tools'), h('div', {}, h('b', {}, categories.length), 'categories'), h('div', {}, h('b', {}, '0'), 'uploads')));
  function suggest(ctx) {
    let list, what;
    if (ctx.file) {
      list = tools.filter(t => accepts(t, ctx.file));
      what = `${ctx.file.name} (${ctx.file.type || 'unknown type'}, ${formatBytes(ctx.file.size)})`;
    } else {
      const s = ctx.text.trim();
      const kind = /^[\[{]/.test(s) ? 'json' : /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/.test(s) ? 'jwt' : /^https?:\/\//.test(s) ? 'url' : s.includes(',') && s.includes('\n') ? 'csv' : 'text';
      list = tools.filter(t => t.accepts?.includes('text/' + kind) || t.accepts?.includes('text/*'));
      what = `pasted ${kind === 'text' ? 'text' : kind.toUpperCase()} (${ctx.text.length} characters)`;
    }
    results.replaceChildren(h('h2', {}, `Tools for ${what}`), list.length ? h('div', { class: 'grid' }, list.map(t => {
      const c = card(t); c.addEventListener('click', () => { pendingCtx = ctx; }); return c;
    })) : h('p', { class: 'muted' }, 'No tool matches this file type yet.'));
    results.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  homeDrop = suggest;
  const favs = store.favs().map(id => toolById.get(id)).filter(Boolean);
  const popular = ['image-convert', 'image-resize', 'pdf-merge', 'json-format', 'password', 'qr-code', 'word-count', 'diff', 'regex', 'uuid', 'base64', 'zip-create'].map(id => toolById.get(id)).filter(Boolean);
  view.replaceChildren(...[zone, results,
    favs.length ? [h('h2', {}, 'Your favorites'), grid(favs)] : [],
    popular.length ? [h('h2', {}, 'Popular'), grid(popular)] : [],
    categories.filter(c => c.tools.length).map(c => [
      h('h2', {}, h('a', { href: `#/c/${c.id}`, style: 'color:inherit' }, c.name), ' ', h('small', { class: 'muted' }, c.tools.length)),
      grid(c.tools.slice(0, 4).map(t => toolById.get(t.id))),
      c.tools.length > 4 ? h('p', {}, h('a', { href: `#/c/${c.id}` }, `All ${c.tools.length} ${c.name.toLowerCase()} tools →`)) : []]),
  ].flat(Infinity));
}
let homeDrop = null;

function categoryView(id) {
  const c = categories.find(c => c.id === id);
  if (!c) return notFound();
  view.replaceChildren(h('h1', {}, c.name), h('p', { class: 'lead' }, c.desc), grid(c.tools.map(t => toolById.get(t.id))));
}

function toolView(id) {
  const t = toolById.get(id);
  if (!t) return notFound();
  const ctx = pendingCtx || {}; pendingCtx = null;
  store.addRecent(t.id);
  const body = h('div', { class: 'tool-body' });
  const head = h('div', { class: 'tool-head' },
    h('div', {}, h('div', { class: 'crumbs' }, h('a', { href: `#/c/${t.category}` }, t.categoryName)), h('h1', {}, t.name), h('p', { class: 'lead' }, t.desc)),
    (() => { const s = starBtn(t); s.style.position = 'static'; s.style.fontSize = '1.4rem'; return s; })());
  view.replaceChildren(head, body);
  document.title = `${t.name} — Toolshed`;
  try { const r = t.render(body, ctx); if (r?.catch) r.catch(showErr); } catch (e) { showErr(e); }
  function showErr(e) { console.error(e); body.append(h('p', { class: 'err' }, 'This tool failed to start: ' + e.message)); }
}

function listView(title, ids, empty) {
  const list = ids.map(id => toolById.get(id)).filter(Boolean);
  view.replaceChildren(h('h1', {}, title), list.length ? grid(list) : h('p', { class: 'muted' }, empty));
}

function settingsView() {
  const theme = h('select', { onchange: e => { store.set('theme', e.target.value); applyTheme(); } },
    [['auto', 'Match system'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => h('option', { value: v }, l)));
  theme.value = store.get('theme', 'auto');
  const caps = [
    ['Web Workers', typeof Worker !== 'undefined'], ['OffscreenCanvas', typeof OffscreenCanvas !== 'undefined'],
    ['Web Crypto', !!globalThis.crypto?.subtle], ['Compression streams (ZIP)', typeof CompressionStream !== 'undefined'],
    ['Service worker (offline)', 'serviceWorker' in navigator], ['WebP encoding', webpSupported()],
  ];
  view.replaceChildren(h('h1', {}, 'Settings'),
    panel(h('label', { class: 'f' }, 'Theme', theme)),
    panel(h('b', {}, 'Local data'), h('p', { class: 'muted' }, 'Favorites, recent tools and preferences are kept in this browser only.'),
      btn('Erase local data', () => { if (confirm('Erase favorites, recents and settings?')) { store.clear(); applyTheme(); toast('Local data erased'); } })),
    panel(h('b', {}, 'Browser support'), h('ul', {}, caps.map(([n, ok]) => h('li', {}, (ok ? '✓ ' : '✗ ') + n)))));
}
function webpSupported() { try { return document.createElement('canvas').toDataURL('image/webp').startsWith('data:image/webp'); } catch { return false; } }

function aboutView() {
  view.replaceChildren(h('h1', {}, 'About & privacy'),
    panel(h('p', {}, 'Toolshed is a free, open-source collection of everyday tools. Every tool runs entirely in your browser using JavaScript, Canvas, Web Crypto and compression streams. Files you open are read on your device and never uploaded. There are no accounts, cookies, analytics or third-party requests: the Content-Security-Policy only allows this site’s own files.'),
      h('p', {}, 'After the first visit the app is cached by a service worker, so it keeps working offline.'),
      h('p', {}, 'Favorites, recent tools and your theme are stored in localStorage. You can erase them in Settings.'),
      h('p', {}, 'Licensed under the Apache License 2.0.')));
}
function notFound() { view.replaceChildren(h('h1', {}, 'Not found'), h('p', {}, h('a', { href: '#/' }, 'Go home'))); }

// ---------- router ----------
function route() {
  const path = location.hash.replace(/^#\/?/, '');
  const [kind, id] = path.split('/');
  homeDrop = null; document.title = 'Toolshed — private browser tools';
  document.getElementById('sidebar').classList.remove('open');
  if (!kind) homeView();
  else if (kind === 'c') categoryView(id);
  else if (kind === 't') toolView(id);
  else if (kind === 'recent') listView('Recent', store.recents(), 'Tools you open appear here.');
  else if (kind === 'favorites') listView('Favorites', store.favs(), 'Star a tool to pin it here.');
  else if (kind === 'settings') settingsView();
  else if (kind === 'about') aboutView();
  else notFound();
  const navKey = kind === 't' ? 'c/' + toolById.get(id)?.category : kind === 'c' ? 'c/' + id : kind || 'home';
  document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === navKey));
  view.focus({ preventScroll: true }); scrollTo(0, 0);
}
addEventListener('hashchange', route);
route();

// ---------- global drop / paste on home ----------
addEventListener('dragover', e => { if (homeDrop) { e.preventDefault(); view.querySelector('.drop')?.classList.add('over'); } });
addEventListener('dragleave', e => { if (!e.relatedTarget) view.querySelector('.drop')?.classList.remove('over'); });
addEventListener('drop', e => {
  if (!homeDrop) return; e.preventDefault(); view.querySelector('.drop')?.classList.remove('over');
  const f = e.dataTransfer.files[0]; if (f) homeDrop({ file: f });
});
addEventListener('paste', e => {
  if (!homeDrop || e.target.closest?.('input,textarea')) return;
  const f = e.clipboardData.files[0];
  if (f) homeDrop({ file: f });
  else { const t = e.clipboardData.getData('text'); if (t) homeDrop({ text: t }); }
});

// ---------- command palette ----------
const pal = document.getElementById('palette'), pin = document.getElementById('palette-input'), plist = document.getElementById('palette-list');
let matches = [], sel = 0;
export function search(q) {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return tools.slice(0, 30);
  return tools.map(t => {
    const name = t.name.toLowerCase(), hay = [name, t.desc, t.categoryName, ...(t.keywords || [])].join(' ').toLowerCase();
    if (!terms.every(w => hay.includes(w))) return null;
    return { t, score: terms.reduce((s, w) => s + (name.startsWith(w) ? 3 : name.includes(w) ? 2 : 1), 0) };
  }).filter(Boolean).sort((a, b) => b.score - a.score).map(x => x.t).slice(0, 30);
}
function renderPalette() {
  matches = search(pin.value); sel = Math.min(sel, Math.max(0, matches.length - 1));
  plist.replaceChildren(...matches.map((t, i) => h('li', { role: 'option', 'aria-selected': i === sel, onclick: () => go(t), onmousemove: () => { if (sel !== i) { sel = i; renderPalette(); } } }, t.name, h('small', {}, t.categoryName))));
  if (!matches.length) plist.append(h('li', {}, 'No tools found'));
  plist.children[sel]?.scrollIntoView({ block: 'nearest' });
}
function go(t) { pal.close(); location.hash = `#/t/${t.id}`; }
function openPalette() { pin.value = ''; sel = 0; renderPalette(); pal.showModal(); pin.focus(); }
pin.addEventListener('input', () => { sel = 0; renderPalette(); });
pin.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, matches.length - 1); renderPalette(); e.preventDefault(); }
  else if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); renderPalette(); e.preventDefault(); }
  else if (e.key === 'Enter' && matches[sel]) go(matches[sel]);
});
pal.addEventListener('click', e => { if (e.target === pal) pal.close(); });
document.getElementById('search-trigger').onclick = openPalette;
addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); }
  else if (e.key === '/' && !e.target.closest?.('input,textarea,select,[contenteditable]')) { e.preventDefault(); openPalette(); }
});

// ---------- offline ----------
if ('serviceWorker' in navigator && location.protocol !== 'file:' && !navigator.webdriver) navigator.serviceWorker.register('sw.js').catch(() => {});

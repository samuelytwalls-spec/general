// Runs unit tests (tests/unit/*.test.mjs) and browser smoke tests on every tool, with progress bars.
// Usage: node scripts/test.mjs [--unit] [--smoke] [--only=<tool-id-or-category>]
import { readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { progress } from './progress.mjs';
import { serve } from './serve.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const only = args.find(a => a.startsWith('--only='))?.slice(7);
const runUnit = !args.includes('--smoke') || args.includes('--unit');
const runSmoke = !args.includes('--unit') || args.includes('--smoke');
let failures = 0;

if (runUnit) {
  const files = (await readdir(join(root, 'tests/unit'))).filter(f => f.endsWith('.test.mjs')).sort();
  const bar = progress(files.length, 'unit ');
  const errs = [];
  for (const f of files) {
    const r = spawnSync(process.execPath, ['--test', join(root, 'tests/unit', f)], { encoding: 'utf8' });
    if (r.status !== 0) errs.push(`${f}\n${r.stdout}${r.stderr}`);
    bar.tick(f);
  }
  bar.done();
  errs.forEach(e => console.log('FAIL ' + e));
  console.log(`unit: ${files.length - errs.length}/${files.length} files passed`);
  failures += errs.length;
}

if (runSmoke) {
  // Use the project's playwright if installed, otherwise a global one.
  const { chromium } = await import('playwright').catch(() => createRequire(import.meta.url)('playwright'));
  const server = await serve(0);
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(base);
  await page.waitForSelector('.drop');
  const ids = await page.evaluate(async () => (await import('./js/registry.js')).tools.map(t => [t.id, t.category]));
  // Functional checks contributed per category: tests/smoke/<category>.mjs exports { [toolId]: async (page, ctx) => {} }
  const checks = {};
  for (const f of (await readdir(join(root, 'tests/smoke'))).filter(f => f.endsWith('.mjs')))
    Object.assign(checks, (await import(pathToFileURL(join(root, 'tests/smoke', f)))).default);
  const dupes = ids.map(x => x[0]).filter((id, i, a) => a.indexOf(id) !== i);
  if (dupes.length) { console.log('FAIL duplicate tool ids: ' + dupes.join(', ')); failures++; }
  // App shell checks: search palette, favorites, paste suggestions.
  if (!only) {
    const appChecks = {
      async palette() {
        await page.goto(base + '#/'); await page.keyboard.press('Control+k');
        await page.fill('#palette-input', 'b64');
        if (!(await page.locator('#palette-list li').first().innerText()).includes('Base64')) throw new Error('search for "b64" did not list Base64 first');
        await page.keyboard.press('Enter'); await page.waitForFunction(() => location.hash === '#/t/base64');
      },
      async favorites() {
        await page.goto(base + '#/t/base64'); await page.click('.tool-head .star');
        await page.goto(base + '#/favorites'); await page.waitForSelector('.card');
        if (!(await page.locator('.card').first().innerText()).includes('Base64')) throw new Error('favorite not listed');
        await page.click('.card .star'); await page.evaluate(() => localStorage.clear());
      },
      async pasteSuggests() {
        await page.goto(base + '#/'); await page.waitForSelector('.drop');
        await page.evaluate(() => { const d = new DataTransfer(); d.setData('text/plain', 'hello world'); window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d })); });
        await page.waitForSelector('h2:has-text("Tools for pasted text")');
      },
    };
    const bar = progress(Object.keys(appChecks).length, 'app  ');
    for (const [name, fn] of Object.entries(appChecks)) {
      errors.length = 0;
      try { await fn(); if (errors.length) throw new Error(errors.join('\n')); } catch (e) { console.log(`\nFAIL app ${name}: ${e.message}`); failures++; }
      bar.tick(name);
    }
    bar.done();
  }
  const list = ids.filter(([id, cat]) => !only || id === only || cat === only);
  const bar = progress(list.length, 'smoke');
  const fails = [];
  const ctx = { base, fixtures: join(root, 'tests/fixtures') };
  for (const [id] of list) {
    errors.length = 0;
    try {
      await page.goto(base + '#/t/' + id);
      await page.waitForFunction(id => location.hash === '#/t/' + id && document.querySelector('.tool-body')?.children.length > 0, id, { timeout: 5000 });
      const failed = await page.locator('.tool-body .err', { hasText: 'failed to start' }).count();
      if (failed) throw new Error(await page.locator('.tool-body .err').first().innerText());
      if (checks[id]) await checks[id](page, ctx);
      await page.waitForTimeout(50);
      if (errors.length) throw new Error(errors.join('\n'));
    } catch (e) { fails.push(`${id}: ${e.message.split('\n').slice(0, 6).join('\n  ')}`); }
    bar.tick(id);
  }
  bar.done();
  fails.forEach(f => console.log('FAIL ' + f));
  const missing = list.filter(([id]) => !checks[id]).map(([id]) => id);
  console.log(`smoke: ${list.length - fails.length}/${list.length} tools passed, ${list.length - missing.length} with functional checks`);
  if (missing.length && only) console.log('no functional check: ' + missing.join(', '));
  failures += fails.length + dupes.length;
  await browser.close(); server.close();
}
process.exit(failures ? 1 : 0);

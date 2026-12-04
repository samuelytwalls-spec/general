// Screenshot a route: node scripts/shot.mjs <hash-route> <out.png> [dark]
import { createRequire } from 'node:module';
import { serve } from './serve.mjs';
const { chromium } = await import('playwright').catch(() => createRequire(import.meta.url)('playwright'));
const [route = '', out = 'shot.png', scheme = 'light'] = process.argv.slice(2);
const s = await serve(0); const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1280, height: 860 }, colorScheme: scheme, deviceScaleFactor: 1 });
const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
await p.goto(`http://127.0.0.1:${s.address().port}/#/${route}`); await p.waitForTimeout(400);
await p.screenshot({ path: out }); console.log(errs.length ? 'errors:\n' + errs.join('\n') : 'no console errors');
await b.close(); s.close();

// Prints the Markdown tool list for README.md from the live registry: node scripts/tool-list.mjs
import { createRequire } from 'node:module';
import { serve } from './serve.mjs';
const { chromium } = await import('playwright').catch(() => createRequire(import.meta.url)('playwright'));
const s = await serve(0); const b = await chromium.launch(); const p = await b.newPage();
await p.goto(`http://127.0.0.1:${s.address().port}/`);
const cats = await p.evaluate(async () => (await import('./js/registry.js')).categories.map(c => ({ name: c.name, tools: c.tools.map(t => [t.name, t.desc]) })));
console.log(cats.map(c => `### ${c.name} (${c.tools.length})\n\n` + c.tools.map(([n, d]) => `- **${n}**: ${d}`).join('\n')).join('\n\n'));
await b.close(); s.close();

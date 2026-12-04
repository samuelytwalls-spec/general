// Regenerates the PDF fixtures: node tests/fixtures/pdf-make-fixtures.mjs
// Each page's width is 300 + 10 * (page number - 1) points so tests can tell pages apart by size.
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts } from '../../vendor/pdf-lib/pdf-lib.esm.min.js';

const dir = dirname(fileURLToPath(import.meta.url));
async function make(name, pages, title) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= pages; i++) doc.addPage([300 + 10 * (i - 1), 400]).drawText(`${title}, page ${i}`, { x: 30, y: 350, size: 16, font });
  doc.setTitle(title); doc.setAuthor('Toolshed tests'); doc.setCreator('pdf-make-fixtures.mjs');
  const fixed = new Date(Date.UTC(2024, 0, 1)); doc.setCreationDate(fixed); doc.setModificationDate(fixed);
  writeFileSync(join(dir, name), await doc.save());
}
await make('pdf-three-pages.pdf', 3, 'Three pages');
await make('pdf-two-pages.pdf', 2, 'Two pages');

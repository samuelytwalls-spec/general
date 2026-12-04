// Page-range parsing for the PDF tools (pure, no DOM). Pages are 1-based.
// Syntax: comma-separated items, each a page ("5"), a range ("1-3", descending "5-3" allowed),
// an open range to the last page ("7-") or from the first page ("-3").

/** Parse `spec` into groups (one per comma-separated item) of 1-based page numbers. */
export function parseRangeGroups(spec, pageCount) {
  if (!Number.isInteger(pageCount) || pageCount < 1) throw new Error('The document has no pages');
  const items = String(spec ?? '').split(',').map(s => s.trim()).filter(Boolean);
  if (!items.length) throw new Error('Enter at least one page or range, for example 1-3,5');
  return items.map(item => {
    const m = /^(\d*)\s*(-)?\s*(\d*)$/.exec(item);
    if (!m || (!m[1] && !m[3]) || (!m[2] && !m[1])) throw new Error(`Not a page or range: "${item}"`);
    const from = m[1] ? Number(m[1]) : 1;
    const to = m[2] ? (m[3] ? Number(m[3]) : pageCount) : from;
    for (const p of [from, to]) {
      if (p < 1 || p > pageCount) throw new Error(`Page ${p} is out of range: the document has ${pageCount} page${pageCount === 1 ? '' : 's'}`);
    }
    const step = to >= from ? 1 : -1, out = [];
    for (let p = from; p !== to + step; p += step) out.push(p);
    return out;
  });
}

/** Parse `spec` into a flat list of 1-based page numbers, in the order written. */
export const parsePageList = (spec, pageCount) => parseRangeGroups(spec, pageCount).flat();

/** Pages 1..pageCount that are not in `spec`. Throws if that would leave no pages. */
export function remainingPages(spec, pageCount) {
  const drop = new Set(parsePageList(spec, pageCount));
  const keep = [];
  for (let p = 1; p <= pageCount; p++) if (!drop.has(p)) keep.push(p);
  if (!keep.length) throw new Error('That would delete every page');
  return keep;
}

/** Parse a new page order: every page 1..pageCount must appear exactly once. */
export function parsePageOrder(spec, pageCount) {
  const list = parsePageList(spec, pageCount);
  const seen = new Set();
  for (const p of list) { if (seen.has(p)) throw new Error(`Page ${p} appears more than once`); seen.add(p); }
  const missing = [];
  for (let p = 1; p <= pageCount; p++) if (!seen.has(p)) missing.push(p);
  if (missing.length) throw new Error(`Missing page${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}`);
  return list;
}

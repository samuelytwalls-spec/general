// Regex matching for the Regex Tester. runRegex must stay self-contained (no imports, no outer references):
// the tool runs its source text inside a Web Worker so a catastrophic pattern can be stopped with a timeout.

/**
 * Run pattern/flags over text. Returns { matches: [{ index, end, text, groups: [..], named: {..} }], truncated, replaced }.
 * At most `limit` matches are collected; `replaced` is the text with `replacement` applied (null if none given).
 */
export function runRegex({ pattern, flags = '', text = '', replacement = null, limit = 5000 }) {
  let re;
  try { re = new RegExp(pattern, flags.includes('g') ? flags : flags + 'g'); }
  catch (e) { throw new Error(e.message.replace(/^Invalid regular expression: /, '')); }
  const matches = [];
  let truncated = false;
  if (pattern !== '') {
    if (!flags.includes('g')) {
      re.lastIndex = 0;
      const m = re.exec(text);
      if (m) matches.push({ index: m.index, end: m.index + m[0].length, text: m[0], groups: m.slice(1), named: m.groups ? { ...m.groups } : null });
    } else {
      let m;
      while ((m = re.exec(text))) {
        if (matches.length >= limit) { truncated = true; break; }
        matches.push({ index: m.index, end: m.index + m[0].length, text: m[0], groups: m.slice(1), named: m.groups ? { ...m.groups } : null });
        if (m[0] === '') re.lastIndex += flags.includes('u') || flags.includes('v') ? (text.codePointAt(re.lastIndex) > 0xffff ? 2 : 1) : 1;
      }
    }
  }
  let replaced = null;
  if (replacement !== null && pattern !== '') replaced = text.replace(new RegExp(pattern, flags), replacement);
  return { matches, truncated, replaced };
}

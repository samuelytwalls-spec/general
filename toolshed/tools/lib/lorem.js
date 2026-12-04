// Lorem ipsum generator. rand() defaults to Math.random; pass a seeded one for repeatable output.

const WORDS = ('lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis ' +
  'nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum fugiat nulla pariatur ' +
  'excepteur sint occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est laborum praesent elementum facilisis leo vel fringilla ' +
  'tellus mauris pharetra nunc mattis rhoncus urna neque viverra justo nec ultrices dui sapien eget mi proin gravida hendrerit lectus turpis egestas maecenas ' +
  'volutpat blandit aliquam etiam erat pellentesque habitant morbi tristique senectus netus malesuada fames ac porta nibh venenatis cras').split(' ');
const OPENING = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit.';

const between = (rand, a, b) => a + Math.floor(rand() * (b - a + 1));
const pick = rand => WORDS[Math.floor(rand() * WORDS.length)];

function sentence(rand) {
  const n = between(rand, 6, 14);
  const w = Array.from({ length: n }, () => pick(rand));
  if (n > 8 && rand() < 0.5) w[between(rand, 2, n - 4)] += ',';
  w[0] = w[0][0].toUpperCase() + w[0].slice(1);
  return w.join(' ') + '.';
}

/** type: 'paragraphs' | 'sentences' | 'words'. Paragraphs are separated by a blank line. */
export function lorem({ type = 'paragraphs', count = 3, startWithLorem = true } = {}, rand = Math.random) {
  count = Math.max(0, Math.min(1000, Math.floor(count) || 0));
  if (!count) return '';
  if (type === 'words') {
    const w = Array.from({ length: count }, () => pick(rand));
    if (startWithLorem) OPENING.replace(/[,.]/g, '').toLowerCase().split(' ').slice(0, count).forEach((x, i) => { w[i] = x; });
    w[0] = w[0][0].toUpperCase() + w[0].slice(1);
    return w.join(' ');
  }
  const sentences = n => Array.from({ length: n }, () => sentence(rand));
  if (type === 'sentences') {
    const s = sentences(count);
    if (startWithLorem) s[0] = OPENING;
    return s.join(' ');
  }
  const p = Array.from({ length: count }, () => sentences(between(rand, 4, 8)));
  if (startWithLorem) p[0][0] = OPENING;
  return p.map(x => x.join(' ')).join('\n\n');
}

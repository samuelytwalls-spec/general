import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderMarkdown as md, safeHref, safeSrc, htmlDocument } from '../../tools/lib/markdown.js';

// Remove every tag the renderer may legitimately produce (with only known attributes and quoted,
// escaped values). Anything left that looks like markup or a stray quote means something was injected.
const TAG = /<\/?(?:p|h[1-6]|em|strong|del|code|pre|a|img|small|br|hr|ul|ol|li|input|blockquote|table|thead|tbody|tr|th|td)(?:\s+(?:href|src|alt|title|class|start|type|style|disabled|checked)(?:="[^"<>]*")?)*\s*>/g;
function assertSafe(html) {
  assert.doesNotMatch(html.replace(TAG, ''), /[<>"]/, 'unexpected markup in ' + html);
  assert.doesNotMatch(html, /\b(?:href|src)="\s*(?:javascript|vbscript|data:text)/i, 'unsafe URL in ' + html);
  assert.doesNotMatch(html.replace(/"[^"]*"/g, '""'), /<[^>]*\son[a-z]+=/i, 'event handler attribute in ' + html);
}

test('XSS: raw HTML, script URLs and attribute breakouts render inert', () => {
  const cases = {
    '<img src=x onerror=alert(1)>': '<p>&lt;img src=x onerror=alert(1)&gt;</p>',
    '<script>alert(1)</script>': '<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>',
    '[x](javascript:alert(1))': '<p>x</p>',
    '[x](JaVaScRiPt:alert(1))': '<p>x</p>',
    '![x](javascript:alert(1))': '<p>x <small class="md-blocked">(remote image blocked)</small></p>',
    '[x](" onmouseover="alert(1))': '<p>[x](&quot; onmouseover=&quot;alert(1))</p>',
    '`<b>`': '<p><code>&lt;b&gt;</code></p>',
  };
  for (const [src, want] of Object.entries(cases)) {
    const out = md(src);
    assertSafe(out);
    assert.equal(out, want, src);
  }
  for (const src of ['[x](<javascript:alert(1)>)', '[x](java\\script:x)', '[x](javascript\\:alert(1))', '<javascript:alert(1)>', '[x]( javascript:alert(1) "t")',
    '[x](https://a.com "a\\" onclick=\\"x")', '![a" onerror="x](data:image/png;base64,AA)', '[x](vbscript:msgbox)', '[x](data:text/html,<script>)',
    '| a |\n|---|\n| <b onclick=x> |', '```"><script>\nx\n```', '***<i>***', 'https://x.com/"onmouseover="alert(1)', '[x](&#106;avascript:alert(1))'])
    assertSafe(md(src));
  assert.equal(safeHref(' java\tscript:alert(1)'), null);
  assert.equal(safeHref('\u0001javascript:alert(1)'), null);
  assert.equal(safeHref('mailto:a@b.c'), 'mailto:a@b.c');
  assert.equal(safeHref('../page#x'), '../page#x');
  assert.equal(safeSrc('https://x/y.png'), null);
  assert.equal(safeSrc('blob:http://h/1'), 'blob:http://h/1');
});

test('headings, paragraphs and inline formatting', () => {
  assert.equal(md('# One #\n## Two\nSetext\n===\nSub\n---'), '<h1>One</h1>\n<h2>Two</h2>\n<h1>Setext</h1>\n<h2>Sub</h2>');
  assert.equal(md('*em* **strong** ***both*** ~~gone~~ _u_ foo_bar_baz'), '<p><em>em</em> <strong>strong</strong> <em><strong>both</strong></em> <del>gone</del> <em>u</em> foo_bar_baz</p>');
  assert.equal(md('a  \nb\\\nc\nd'), '<p>a<br>\nb<br>\nc\nd</p>');
  assert.equal(md('\\*not em\\* `` a`b ``'), '<p>*not em* <code>a`b</code></p>');
  assert.equal(md('***'), '<hr>');
});

test('links, images and autolinks', () => {
  assert.equal(md('[a *b*](https://x.org/a_(b) "T") <https://y.org> <me@z.org> see https://w.org/p.'),
    '<p><a href="https://x.org/a_(b)" title="T">a <em>b</em></a> <a href="https://y.org">https://y.org</a> <a href="mailto:me@z.org">me@z.org</a> see <a href="https://w.org/p">https://w.org/p</a>.</p>');
  assert.equal(md('[top](#top) [rel](docs/a.md)'), '<p><a href="#top">top</a> <a href="docs/a.md">rel</a></p>');
  assert.equal(md('![pic](data:image/png;base64,AAAA)'), '<p><img src="data:image/png;base64,AAAA" alt="pic"></p>');
  assert.equal(md('![pic](https://x.org/a.png)'), '<p><a href="https://x.org/a.png">pic</a> <small class="md-blocked">(remote image blocked)</small></p>');
});

test('lists: nested, ordered, loose and task lists', () => {
  assert.equal(md('- a\n  - b\n- [x] done\n- [ ] todo'),
    '<ul>\n<li>a\n<ul>\n<li>b</li>\n</ul></li>\n<li class="task"><input type="checkbox" disabled checked> done</li>\n<li class="task"><input type="checkbox" disabled> todo</li>\n</ul>');
  assert.equal(md('3. x\n4. y'), '<ol start="3">\n<li>x</li>\n<li>y</li>\n</ol>');
  assert.equal(md('* a\n\n* b'), '<ul>\n<li><p>a</p></li>\n<li><p>b</p></li>\n</ul>');
  assert.equal(md('1. a\n   1. b'), '<ol>\n<li>a\n<ol>\n<li>b</li>\n</ol></li>\n</ol>');
});

test('blockquotes, code blocks, tables', () => {
  assert.equal(md('> a\n> > b\nlazy'), '<blockquote>\n<p>a</p>\n<blockquote>\n<p>b\nlazy</p>\n</blockquote>\n</blockquote>');
  assert.equal(md('    x < y\n\n    z'), '<pre><code>x &lt; y\n\nz</code></pre>');
  assert.equal(md('```js\n*no* <b>\n```'), '<pre><code class="language-js">*no* &lt;b&gt;</code></pre>');
  assert.equal(md('~~~\n```\n~~~'), '<pre><code>```</code></pre>');
  assert.equal(md('| a | b |\n|:--|--:|\n| `1` | 2 \\| 3 |'),
    '<table>\n<thead>\n<tr><th style="text-align:left">a</th><th style="text-align:right">b</th></tr>\n</thead>\n<tbody>\n<tr><td style="text-align:left"><code>1</code></td><td style="text-align:right">2 | 3</td></tr>\n</tbody>\n</table>');
});

test('standalone document escapes the title', () => {
  const d = htmlDocument('<p>x</p>', '<t>');
  assert.match(d, /^<!DOCTYPE html>/);
  assert.match(d, /<title>&lt;t&gt;<\/title>/);
});

test('hostile inline input renders in linear time', () => {
  // These took 1-90 s each when brackets and code spans were rescanned from every opening character.
  for (const src of ['['.repeat(64000), '[`'.repeat(20000), '[x [y] `z`](u) '.repeat(16000)]) {
    const t = performance.now();
    md(src);
    assert.ok(performance.now() - t < 1500, `took ${Math.round(performance.now() - t)} ms`);
  }
});

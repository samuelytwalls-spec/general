// Functional browser checks for text tools. Each receives a Playwright page already on the tool.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const IN = 'textarea[aria-label=Input]', OUT = 'textarea[aria-label=Output]';
const label = (page, name) => page.getByLabel(name, { exact: true });
const out = page => page.inputValue(OUT);
// A select's accessible name includes its selected option, so find it by its wrapping label instead.
const select = (page, name) => page.locator('label.f', { hasText: name }).locator('select');

export default {
  async 'word-count'(page) {
    await page.fill(IN, "Hello world. The world isn't flat!\n\nSecond paragraph here.");
    const stat = k => page.locator(`[data-stat=${k}] b`).innerText();
    assert.equal(await stat('words'), '9');
    assert.equal(await stat('sentences'), '3');
    assert.equal(await stat('paragraphs'), '2');
    assert.equal(await stat('characters'), '58');
    assert.equal(await stat('reading'), '2 sec');
    assert.match(await page.locator('[aria-label="Top words"] tr').first().innerText(), /world\s+2/);
  },
  async 'case-convert'(page) {
    await page.fill(IN, 'parseHTTPResponse now');
    assert.equal(await out(page), 'PARSEHTTPRESPONSE NOW');
    await select(page, 'Convert to').selectOption('snake');
    assert.equal(await out(page), 'parse_http_response_now');
    await select(page, 'Convert to').selectOption('title');
    assert.equal(await out(page), 'Parsehttpresponse Now');
  },
  async 'line-tools'(page) {
    await page.fill(IN, 'b\na\nb\nC');
    assert.equal(await out(page), 'a\nb\nb\nC');
    await select(page, 'Operation').selectOption('unique');
    assert.equal(await out(page), 'b\na\nC');
    await select(page, 'Operation').selectOption('number');
    assert.equal(await out(page), '1. b\n2. a\n3. b\n4. C');
  },
  async 'find-replace'(page) {
    await page.fill(IN, 'cat Cat concat');
    await label(page, 'Find').fill('cat');
    await label(page, 'Replace with').fill('dog');
    assert.equal(await out(page), 'dog dog condog');
    assert.equal(await page.locator('[aria-label="Match count"]').innerText(), '3 matches');
    await label(page, 'Whole word').check();
    await label(page, 'Case sensitive').check();
    assert.equal(await out(page), 'dog Cat concat');
    assert.equal(await page.locator('[aria-label="Match count"]').innerText(), '1 match');
    await label(page, 'Regular expression').check();
    await label(page, 'Find').fill('(');
    await page.waitForFunction(() => /Invalid regular expression/.test(document.querySelector('.tool-body .err').textContent));
    // Regex mode runs in a worker: capture groups work, and a catastrophic pattern is stopped instead of freezing the page.
    await label(page, 'Whole word').uncheck();
    await page.fill(IN, 'john smith');
    await label(page, 'Find').fill('(\\w+) (\\w+)');
    await label(page, 'Replace with').fill('$2, $1');
    await page.waitForFunction(OUT => document.querySelector(OUT).value === 'smith, john', OUT);
    await page.fill(IN, 'a'.repeat(32) + '!');
    await label(page, 'Find').fill('^(a+)+$');
    await page.waitForFunction(() => /Stopped after 2 seconds/.test(document.querySelector('.tool-body .err').textContent), null, { timeout: 5000 });
    assert.equal(await page.evaluate(() => 1 + 1), 2); // the page is still responsive
  },
  async markdown(page) {
    const src = page.locator('textarea[aria-label="Markdown source"]'), view = page.locator('[aria-label=Preview]');
    await src.fill('# Hi\n\n<img src=x onerror="document.title=1">\n\n**bold** [ok](https://example.com) [bad](javascript:alert(1))\n\n- [x] done');
    // The preview re-renders 120 ms after typing stops.
    await page.waitForFunction(() => document.querySelector('[aria-label=Preview] h1')?.textContent === 'Hi');
    assert.equal(await view.locator('strong').innerText(), 'bold');
    assert.equal(await view.locator('img').count(), 0);
    assert.match(await view.innerText(), /<img src=x onerror=/);
    assert.deepEqual(await view.locator('a').evaluateAll(as => as.map(a => a.getAttribute('href'))), ['https://example.com']);
    assert.equal(await view.locator('input[type=checkbox]:checked').count(), 1);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download .html', exact: true }).click()]);
    assert.equal(dl.suggestedFilename(), 'document.html');
    const html = await readFile(await dl.path(), 'utf8');
    assert.match(html, /<title>Hi<\/title>/);
    assert.match(html, /<h1>Hi<\/h1>/);
    assert.match(html, /&lt;img src=x/);
  },
  async lorem(page) {
    assert.equal((await out(page)).split('\n\n').length, 3);
    await select(page, 'Of').selectOption('words');
    await label(page, 'Count').fill('5');
    assert.equal(await out(page), 'Lorem ipsum dolor sit amet');
    await select(page, 'Of').selectOption('sentences');
    await label(page, 'Start with "Lorem ipsum…"').uncheck();
    const s = await out(page);
    assert.equal(s.match(/\./g).length, 5);
    assert.doesNotMatch(s, /^Lorem ipsum dolor sit amet,/);
  },
  async slugify(page) {
    await page.fill(IN, 'Crème Brûlée: A Recipe!\nSecond Title');
    assert.equal(await out(page), 'creme-brulee-a-recipe\nsecond-title');
    await select(page, 'Separator').selectOption('_');
    await label(page, 'Max length (0 = none)').fill('12');
    assert.equal(await out(page), 'creme_brulee\nsecond_title');
  },
  async extract(page) {
    await page.fill(IN, 'Mail a@b.com or c@d.org, see https://x.org/p. and a@b.com again @bob #tag');
    await select(page, 'Extract').selectOption('emails');
    assert.equal(await out(page), 'a@b.com\nc@d.org');
    await label(page, 'Unique only').uncheck();
    assert.equal(await out(page), 'a@b.com\nc@d.org\na@b.com');
    await select(page, 'Extract').selectOption('urls');
    assert.equal(await out(page), 'https://x.org/p');
  },
  async whitespace(page) {
    await page.fill(IN, 'a b​c   \n\n\n\n“d” — e');
    assert.equal(await out(page), 'a bc\n\n“d” — e');
    assert.equal(await page.locator('[aria-label="Invisible count"]').innerText(), 'Found 2 zero-width or non-breaking characters');
    await label(page, 'Smart quotes & dashes → ASCII').check();
    assert.equal(await out(page), 'a bc\n\n"d" -- e');
  },
  async 'text-transform'(page) {
    await page.fill(IN, 'ab👍🏽c');
    assert.equal(await out(page), 'c👍🏽ba');
    await select(page, 'Transform').selectOption('repeat');
    await label(page, 'Times').fill('2');
    assert.equal(await out(page), 'ab👍🏽c\nab👍🏽c');
    await page.fill(IN, 'the quick brown fox jumps');
    await select(page, 'Transform').selectOption('wrap');
    await label(page, 'Column').fill('10');
    assert.equal(await out(page), 'the quick\nbrown fox\njumps');
  },
};

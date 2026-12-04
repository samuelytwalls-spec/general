// Functional browser checks for developer tools. Each receives a Playwright page already on the tool.
import assert from 'node:assert/strict';
const IN = 'textarea[aria-label=Input]', OUT = 'textarea[aria-label=Output]';
const JWT = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
const text = (page, sel) => page.locator(sel).innerText();

export default {
  async base64(page) {
    await page.fill(IN, 'hello');
    assert.equal(await page.inputValue(OUT), 'aGVsbG8=');
  },
  async 'url-encode'(page) {
    await page.fill(IN, 'a b&c');
    assert.equal(await page.inputValue(OUT), 'a%20b%26c');
    await page.fill('input[aria-label="URL to parse"]', 'https://x.org/p?q=1&r=two');
    const t = await page.locator('.tool-body').innerText();
    assert.match(t, /x\.org/); assert.match(t, /two/);
  },
  async 'html-entities'(page) {
    await page.fill(IN, '<a href="x">&</a>');
    assert.equal(await page.inputValue(OUT), '&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;');
  },
  async jwt(page) {
    await page.fill(IN, JWT);
    assert.match(await text(page, '[aria-label=Payload]'), /"name": "John Doe"/);
    await page.fill('input[aria-label=Secret]', 'your-256-bit-secret');
    await page.waitForFunction(() => /verified/.test(document.querySelector('[aria-label="Signature status"]').textContent));
    await page.fill('input[aria-label=Secret]', 'wrong');
    await page.waitForFunction(() => /Invalid/.test(document.querySelector('[aria-label="Signature status"]').textContent));
  },
  async hash(page) {
    await page.fill(IN, 'abc');
    await page.waitForFunction(() => document.querySelector('[aria-label=Hashes]').textContent.includes('900150983cd24fb0d6963f7d28e17f72'));
    assert.match(await text(page, '[aria-label=Hashes]'), /ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad/);
  },
  async uuid(page) {
    await page.selectOption('select', '7');
    const ids = (await page.inputValue(OUT)).split('\n');
    assert.equal(ids.length, 5);
    ids.forEach(u => assert.match(u, /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/));
    assert.deepEqual([...ids].sort(), ids);
    await page.fill('input[aria-label="UUID to inspect"]', ids[0]);
    assert.match(await page.locator('.tool-body').innerText(), /Timestamp/);
  },
  async timestamp(page) {
    await page.fill('input[aria-label="Timestamp or date"]', '1700000000');
    assert.match(await page.locator('.tool-body').innerText(), /2023-11-14T22:13:20\.000Z/);
    await page.fill('input[aria-label="Timestamp or date"]', '2024-01-01T00:00:00Z');
    assert.match(await page.locator('.tool-body').innerText(), /1704067200000/);
  },
  async regex(page) {
    await page.fill('input[aria-label=Pattern]', '(\\d+)');
    await page.fill('textarea[aria-label="Test text"]', 'a1 b22 c333');
    await page.waitForFunction(() => document.querySelector('[aria-label="Match count"]').textContent === '3 matches');
    assert.deepEqual(await page.locator('[aria-label="Highlighted matches"] mark').allInnerTexts(), ['1', '22', '333']);
    await page.fill('input[aria-label=Replacement]', '<$1>');
    await page.waitForFunction(() => document.querySelector('textarea[aria-label="Replace preview"]').value === 'a<1> b<22> c<333>');
    // A catastrophic pattern is stopped by the worker timeout instead of hanging the page.
    await page.fill('input[aria-label=Pattern]', '^(a+)+$');
    await page.fill('textarea[aria-label="Test text"]', 'a'.repeat(40) + 'b');
    await page.waitForFunction(() => /Stopped after/.test(document.querySelector('.tool-body .err').textContent), null, { timeout: 5000 });
  },
  async diff(page) {
    await page.fill('textarea[aria-label=Original]', 'one\ntwo\nthree');
    await page.fill('textarea[aria-label=Changed]', 'one\n2\nthree\nfour');
    assert.equal(await text(page, '[aria-label="Diff summary"]'), '2 lines added, 1 removed');
    await page.selectOption('select', 'unified');
    assert.match(await text(page, '[aria-label=Diff]'), /-two\n\+2/);
  },
  async 'sql-format'(page) {
    await page.fill(IN, 'select a, b from t where x = 1 and y in (select id from u)');
    assert.equal(await page.inputValue(OUT), 'SELECT\n  a,\n  b\nFROM\n  t\nWHERE\n  x = 1\n  AND y IN (\n    SELECT\n      id\n    FROM\n      u\n  )');
  },
  async 'number-base'(page) {
    await page.fill('input[aria-label=Number]', '255');
    const t = await text(page, '[aria-label=Conversions]');
    assert.match(t, /11111111/); assert.match(t, /\bff\b/); assert.match(t, /\b377\b/);
  },
  async 'json-escape'(page) {
    await page.fill(IN, 'say "hi"\n');
    assert.equal(await page.inputValue(OUT), 'say \\"hi\\"\\n');
  },
  async nanoid(page) {
    const ids = (await page.inputValue(OUT)).split('\n');
    assert.equal(ids.length, 5);
    ids.forEach(id => assert.match(id, /^[A-Za-z0-9_-]{21}$/));
  },
  async cron(page) {
    await page.fill('input[aria-label="Cron expression"]', '30 9 * * 1-5');
    assert.equal(await text(page, '[aria-label=Explanation]'), 'At 09:30, Monday through Friday');
    assert.equal(await page.locator('[aria-label="Next runs"] li').count(), 5);
  },
};

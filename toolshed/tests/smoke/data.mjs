// Functional browser checks for data tools. Each receives a Playwright page already on the tool.
import assert from 'node:assert/strict';
const IN = 'textarea[aria-label=Input]', OUT = 'textarea[aria-label=Output]';
const out = page => page.inputValue(OUT);
const errText = page => page.locator('.tool-body .err').first().innerText();
const text = (page, label) => page.locator(`[aria-label="${label}"]`).innerText();
// Option selects are wrapped in a <label> whose text also contains the option names, so match its start.
const select = (page, label, value) => page.locator('label.f', { hasText: new RegExp('^' + label) }).locator('select').selectOption(value);

export default {
  async 'json-format'(page) {
    await page.fill(IN, '{"b":1,"a":[1,2]}');
    assert.equal(await out(page), '{\n  "b": 1,\n  "a": [\n    1,\n    2\n  ]\n}');
    await page.getByLabel('Sort keys').check();
    await select(page, 'Mode', 'min');
    assert.equal(await out(page), '{"a":[1,2],"b":1}');
    await page.fill(IN, '{\n  "a": }');
    assert.match(await errText(page), /Line 2, column 8/);
    assert.equal(await out(page), '');
  },
  async 'json-tree'(page) {
    await page.fill(IN, '{"a":{"b":[10,20],"c":"x"},"d":null}');
    const tree = page.locator('[aria-label="JSON tree"]');
    await tree.getByText('20', { exact: true }).click();
    assert.equal(await text(page, 'Selected path'), '$.a.b[1]');
    assert.equal(await tree.locator('details[open]').count(), 3);
    await page.getByRole('button', { name: 'Collapse all', exact: true }).click();
    assert.equal(await tree.locator('details[open]').count(), 0);
    await page.getByRole('button', { name: 'Expand all', exact: true }).click();
    await tree.getByText('"x"', { exact: true }).click();
    assert.equal(await text(page, 'Selected path'), '$.a.c');
    await page.fill(IN, '{"a":}');
    assert.match(await errText(page), /Line 1, column 6/);
  },
  async 'csv-view'(page) {
    const csv = '﻿name;score;joined;ok\r\n"Smith; J";10;2024-01-05;true\r\nLee;;2024-02-10;false\r\n"O""Brien";25.5;2024-03-01;TRUE\r\n';
    const fc = page.waitForEvent('filechooser');
    await page.click('.tool-body .drop button');
    await (await fc).setFiles({ name: 'a.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await page.waitForFunction(() => document.querySelector('[aria-label=Summary]').textContent.includes('rows'));
    assert.match(await text(page, 'Summary'), /3 rows × 4 columns · delimiter: Semicolon/);
    const prof = await text(page, 'Profile');
    assert.match(prof, /score\s+number\s+1\s+2\s+10\s+25\.5\s+17\.75/);
    assert.match(prof, /joined\s+date\s+0\s+3/);
    assert.match(prof, /ok\s+boolean\s+0\s+3/);
    assert.match(prof, /name\s+text\s+0\s+3/);
    const rows = await text(page, 'Rows');
    assert.match(rows, /Smith; J/); assert.match(rows, /O"Brien/);
  },
  async 'csv-json'(page) {
    await page.fill(IN, 'id,name,ok\n1,"A, B",true\n2,C,');
    assert.deepEqual(JSON.parse(await out(page)), [{ id: 1, name: 'A, B', ok: true }, { id: 2, name: 'C', ok: null }]);
    await select(page, 'Direction', 'j2c');
    await page.fill(IN, '[{"a":1,"b":"x,y"},{"c":"q\\"z","a":[1]}]');
    assert.equal(await out(page), 'a,b,c\n1,"x,y",\n[1],,"q""z"');
    await page.fill(IN, '[[1,2],[3,"a b"]]');
    assert.equal(await out(page), '1,2\n3,a b');
  },
  async 'json-yaml'(page) {
    await page.fill(IN, '{"name":"x","list":[1,{"a":true,"n":"42"}],"text":"l1\\nl2"}');
    assert.equal(await out(page), 'name: x\nlist:\n  - 1\n  - a: true\n    "n": "42"\ntext: |-\n  l1\n  l2\n');
    await select(page, 'Direction', 'y2j');
    await page.fill(IN, '# config\na:\n  - b\n  - {c: 1, d: [x, "y"]}\ne: |\n  t1\n  t2\nf: >-\n  one\n  two\n');
    assert.deepEqual(JSON.parse(await out(page)), { a: ['b', { c: 1, d: ['x', 'y'] }], e: 't1\nt2\n', f: 'one two' });
    await page.fill(IN, 'x: &a 1\ny: *a');
    assert.match(await errText(page), /Line 1: Anchors/);
  },
  async 'csv-clean'(page) {
    await page.fill(IN, ' a , b ,c\n1, 2 ,3\n\n1,2,3\n4,5,6\n');
    assert.equal(await out(page), 'a,b,c\n1,2,3\n4,5,6');
    await page.getByRole('checkbox', { name: 'b', exact: true }).check();
    assert.equal(await out(page), 'a,c\n1,3\n4,6');
    await select(page, 'Output delimiter', ';');
    assert.equal(await out(page), 'a;c\n1;3\n4;6');
    assert.match(await text(page, 'Preview'), /4\s+6/);
    const dl = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download', exact: true }).click();
    assert.equal((await dl).suggestedFilename(), 'cleaned.csv');
  },
  async 'csv-markdown'(page) {
    await page.fill(IN, 'name,qty\n"a|b",3\nc,10');
    assert.equal(await out(page), '| name | qty |\n| --- | ---: |\n| a\\|b | 3 |\n| c | 10 |');
    await select(page, 'Output', 'html');
    await page.fill(IN, 'h\n<x>&');
    assert.match(await out(page), /<th>h<\/th>[^]*<td>&lt;x&gt;&amp;<\/td>/);
  },
  async 'json-path'(page) {
    assert.deepEqual(JSON.parse(await out(page)), ['Dune', 'Emma']);
    await page.fill(IN, '{"a":{"name":"x","b":[{"name":"y"}]},"key with space":{"c":[5,6]}}');
    const path = page.getByLabel('Path', { exact: true });
    await path.fill('..name');
    assert.deepEqual(JSON.parse(await out(page)), ['x', 'y']);
    await path.fill('["key with space"].c[1]');
    assert.deepEqual(JSON.parse(await out(page)), [6]);
    await page.getByLabel('Show paths').check();
    await path.fill('a.b[*]');
    assert.deepEqual(JSON.parse(await out(page)), [{ path: '$.a.b[0]', value: { name: 'y' } }]);
    await path.fill('a[x]');
    assert.match(await errText(page), /Path error/);
  },
};

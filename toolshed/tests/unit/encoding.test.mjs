import { test } from 'node:test';
import assert from 'node:assert/strict';
import { utf8ToBase64, base64ToUtf8, urlEncode, urlDecode, parseUrl, encodeHtmlEntities, decodeHtmlEntities, escapeString, unescapeString, parseBigInt, formatBigInt } from '../../tools/lib/encoding.js';

test('base64 round-trips unicode', () => {
  assert.equal(utf8ToBase64('héllo ✓'), 'aMOpbGxvIOKckw==');
  assert.equal(base64ToUtf8('aMOpbGxvIOKckw=='), 'héllo ✓');
});
test('url-safe base64 has no padding or +/', () => {
  assert.equal(utf8ToBase64('??>>', { urlSafe: true }), 'Pz8-Pg');
  assert.equal(base64ToUtf8('Pz8-Pg'), '??>>');
});
test('rejects non-base64 input', () => assert.throws(() => base64ToUtf8('ab$c'), /not Base64/));

test('url encode/decode and parse', () => {
  assert.equal(urlEncode('a b/c?é'), 'a%20b%2Fc%3F%C3%A9');
  assert.equal(urlEncode('https://x.org/a b?q=é', { full: true }), 'https://x.org/a%20b?q=%C3%A9');
  assert.equal(urlDecode('a+b%20c', { plusAsSpace: true }), 'a b c');
  assert.throws(() => urlDecode('%E0%A4'), /Malformed/);
  const p = parseUrl('https://u:p@ex.com:8080/a/b?x=1&y=two%20words#frag');
  assert.equal(p.hostname, 'ex.com'); assert.equal(p.port, '8080'); assert.equal(p.pathname, '/a/b'); assert.equal(p.hash, '#frag');
  assert.deepEqual(p.params, [['x', '1'], ['y', 'two words']]);
  assert.throws(() => parseUrl('not a url'), /absolute URL/);
});

test('html entities encode and decode', () => {
  assert.equal(encodeHtmlEntities(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  assert.equal(encodeHtmlEntities('café €😀', { nonAscii: 'named' }), 'caf&eacute; &euro;&#x1F600;');
  assert.equal(encodeHtmlEntities('é', { nonAscii: 'numeric' }), '&#xE9;');
  assert.equal(decodeHtmlEntities('&lt;b&gt; &amp;amp; &eacute;&#233;&#xE9; &hellip; &bogus; &#0;'), '<b> &amp; ééé … &bogus; �');
});

test('string escapes round-trip', () => {
  const s = 'line1\nsays "hi" \'there\' `x` \\ \t\u0001 ';
  for (const k of ['json', 'js', 'csv']) assert.equal(unescapeString(escapeString(s, k), k), s, k);
  assert.equal(escapeString('a"b\n', 'json'), 'a\\"b\\n');
  assert.equal(escapeString('\0' + '1', 'js'), '\\x001');
  assert.equal(escapeString('a,b "c"', 'csv'), '"a,b ""c"""');
  assert.equal(unescapeString('\\u{1F600}\\x41\\u0042', 'js'), '😀AB');
  assert.throws(() => unescapeString('bad \\x', 'json'), /JSON string/);
});

test('number base conversion with BigInt', () => {
  assert.equal(parseBigInt('ff', 16), 255n);
  assert.equal(parseBigInt('0b1010_1010', 2), 170n);
  assert.equal(parseBigInt('-z', 36), -35n);
  assert.equal(formatBigInt(parseBigInt('18446744073709551616', 10), 16), '10000000000000000');
  assert.throws(() => parseBigInt('12', 2), /not a valid digit/);
  assert.throws(() => formatBigInt(1n, 37), /between 2 and 36/);
});

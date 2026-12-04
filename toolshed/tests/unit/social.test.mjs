import { test } from 'node:test';
import assert from 'node:assert/strict';
import { xLength, mastodonLength, graphemeCount, findUrls, checkPost, smsInfo, toHashtags, extractHashtags, removeHashtags, cleanCaption } from '../../tools/lib/social.js';

test('X counts links as 23, emoji and CJK as 2', () => {
  assert.equal(xLength('hello'), 5);
  assert.equal(xLength('see https://example.com/a/very/long/path?x=1 now'), 4 + 23 + 4);
  assert.equal(xLength('go to example.com.'), 6 + 23 + 1);
  assert.equal(xLength('👍'), 2);
  assert.equal(xLength('👨‍👩‍👧‍👦'), 2); // one grapheme made of 7 code points
  assert.equal(xLength('🇫🇷'), 2);
  assert.equal(xLength('日本'), 4);
  assert.equal(xLength('é'), 1);
  assert.equal(xLength('é'), 1); // normalized to é
});
test('grapheme counting', () => {
  assert.equal(graphemeCount('👨‍👩‍👧‍👦 hi'), 4);
  assert.equal(graphemeCount('é'), 1);
});
test('Mastodon counts links as 23 and other text by code point', () => {
  assert.equal(mastodonLength('a https://example.org/' + 'x'.repeat(50)), 2 + 23);
});
test('finds links but not emails', () => {
  assert.deepEqual(findUrls('mail me@example.com or visit www.example.org/x, ok').map(u => u.url), ['www.example.org/x']);
  assert.deepEqual(findUrls('(https://a.io/b)').map(u => u.url), ['https://a.io/b']);
});
test('checkPost reports every platform', () => {
  const r = checkPost('x'.repeat(290));
  const by = Object.fromEntries(r.map(p => [p.id, p]));
  assert.equal(r.length, 9);
  assert.equal(by.x.ok, false); assert.equal(by.x.remaining, -10);
  assert.equal(by.bluesky.ok, true); assert.equal(by.bluesky.remaining, 10);
  assert.equal(by['yt-title'].limit, 100);
});
test('SMS segments', () => {
  assert.deepEqual(smsInfo(''), { encoding: 'GSM-7', units: 0, segments: 0, perSegment: 160, remaining: 160 });
  assert.deepEqual(smsInfo('a'.repeat(160)), { encoding: 'GSM-7', units: 160, segments: 1, perSegment: 160, remaining: 0 });
  assert.equal(smsInfo('a'.repeat(161)).segments, 2);
  assert.equal(smsInfo('a'.repeat(306)).segments, 2);
  assert.equal(smsInfo('a'.repeat(307)).segments, 3);
  assert.equal(smsInfo('€').units, 2); // extension table
  assert.equal(smsInfo('{}').units, 4);
  const u = smsInfo('héllo ✓');
  assert.equal(u.encoding, 'UCS-2'); assert.equal(u.units, 7);
  assert.equal(smsInfo('👍'.repeat(35)).segments, 1); // 70 UTF-16 units
  assert.equal(smsInfo('👍'.repeat(36)).segments, 2);
});
test('words to hashtags', () => {
  assert.deepEqual(toHashtags('summer, beach   sun #beach Sunset! 2024'), ['#summer', '#beach', '#sun', '#Sunset']);
  assert.deepEqual(toHashtags('a A', { dedupe: false }), ['#a', '#A']);
  assert.deepEqual(toHashtags('Café Olé', { lowercase: true }), ['#café', '#olé']);
});
test('lines to CamelCase hashtags', () => {
  assert.deepEqual(toHashtags('travel photography\nsummer in paris\ntravel Photography', { mode: 'lines' }), ['#travelPhotography', '#summerInParis']);
});
test('extract and remove hashtags', () => {
  assert.deepEqual(extractHashtags('Hi #one and #two_2, not a#b or #123 or &#39;'), ['#one', '#two_2']);
  assert.equal(removeHashtags('Great day #sun #fun\n\n#beach'), 'Great day');
  assert.equal(removeHashtags('Great #sun day', { keepWords: true }), 'Great sun day');
});
test('caption cleanup keeps line breaks', () => {
  assert.equal(cleanCaption('  Line one   \r\nline  two\n\n\n\nlast  '), 'Line one\nline two\n\nlast');
  assert.equal(cleanCaption('a\n\nb', { blankLine: '⠀' }), 'a\n⠀\nb');
});

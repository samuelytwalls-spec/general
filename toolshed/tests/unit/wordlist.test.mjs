import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WORDS } from '../../tools/lib/wordlist.js';

test('word list has at least 2048 unique lowercase words', () => {
  assert.ok(WORDS.length >= 2048, String(WORDS.length));
  assert.equal(new Set(WORDS).size, WORDS.length);
  for (const w of WORDS) assert.match(w, /^[a-z]+$/);
});

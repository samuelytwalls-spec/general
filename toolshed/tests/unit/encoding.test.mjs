import { test } from 'node:test';
import assert from 'node:assert/strict';
import { utf8ToBase64, base64ToUtf8 } from '../../tools/lib/encoding.js';

test('base64 round-trips unicode', () => {
  assert.equal(utf8ToBase64('héllo ✓'), 'aMOpbGxvIOKckw==');
  assert.equal(base64ToUtf8('aMOpbGxvIOKckw=='), 'héllo ✓');
});
test('url-safe base64 has no padding or +/', () => {
  assert.equal(utf8ToBase64('??>>', { urlSafe: true }), 'Pz8-Pg');
  assert.equal(base64ToUtf8('Pz8-Pg'), '??>>');
});
test('rejects non-base64 input', () => assert.throws(() => base64ToUtf8('ab$c'), /not Base64/));

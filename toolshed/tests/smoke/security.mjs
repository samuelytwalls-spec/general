// Functional browser checks for security tools. Each receives a Playwright page already on the tool.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const listValues = (page, id) => page.locator(`[data-testid=${id}-list] .out`).allInnerTexts();
const noError = async page => { for (const t of await page.locator('.tool-body .err').allInnerTexts()) assert.equal(t, ''); };

export default {
  async password(page) {
    await page.getByLabel('Length').fill('20');
    await page.getByLabel('How many').fill('7');
    await page.getByLabel('Symbols').uncheck();
    await page.getByLabel('Exclude ambiguous (Il1O0)').check();
    const pws = await listValues(page, 'pw');
    assert.equal(pws.length, 7);
    for (const p of pws) {
      assert.match(p, /^[A-Za-z0-9]{20}$/);
      assert.doesNotMatch(p, /[Il1O0]/);
      assert.ok(/[A-Z]/.test(p) && /[a-z]/.test(p) && /\d/.test(p), p);
    }
    assert.match(await page.getByTestId('pw-info').innerText(), /^\d+\.\d bits of entropy each · (Strong|Very strong)/);
    await page.getByLabel('Length').fill('3');
    assert.match(await page.locator('.tool-body .err').innerText(), /from 4 to 128/);
  },
  async passphrase(page) {
    const words = new Set(await page.evaluate(async () => (await import('./tools/lib/wordlist.js')).WORDS));
    await page.getByLabel('Words', { exact: true }).fill('5');
    await page.getByLabel('Separator').fill('.');
    await page.getByLabel('Capitalize').check();
    await page.getByLabel('Append a number').check();
    const phrases = await listValues(page, 'pp');
    assert.equal(phrases.length, 5);
    for (const p of phrases) {
      const parts = p.split('.');
      assert.equal(parts.length, 6, p);
      assert.match(parts.pop(), /^\d{1,2}$/);
      for (const w of parts) { assert.match(w, /^[A-Z][a-z]*$/); assert.ok(words.has(w.toLowerCase()), w); }
    }
    assert.match(await page.getByTestId('pp-info').innerText(), /bits of entropy/);
    await noError(page);
  },
  async 'password-strength'(page) {
    const input = page.getByLabel('Password', { exact: true });
    assert.equal(await input.getAttribute('type'), 'password');
    await input.fill('password');
    const res = page.getByTestId('strength-result');
    assert.match(await res.innerText(), /Very weak[\s\S]*instantly[\s\S]*very common password/);
    await input.fill('Xk9#mP2$vL7qW4!z');
    assert.match(await res.innerText(), /Very strong[\s\S]*centuries/);
    await page.getByLabel('Show password').check();
    assert.equal(await input.getAttribute('type'), 'text');
    assert.equal(await page.evaluate(() => JSON.stringify(localStorage).includes('Xk9#')), false);
  },
  async 'random-string'(page) {
    await page.getByRole('combobox', { name: /^Characters/ }).selectOption('hex');
    await page.getByLabel('Length').fill('40');
    await page.getByLabel('How many').fill('4');
    const hex = await listValues(page, 'rs');
    assert.equal(hex.length, 4);
    for (const s of hex) assert.match(s, /^[0-9a-f]{40}$/);
    assert.equal(new Set(hex).size, 4);
    await page.getByRole('combobox', { name: /^Characters/ }).selectOption('custom');
    await page.getByLabel('Custom characters').fill('xy');
    for (const s of await listValues(page, 'rs')) assert.match(s, /^[xy]{40}$/);
    await noError(page);
  },
  async 'secret-key'(page) {
    await page.getByLabel('Key size').selectOption('256');
    await page.getByLabel('Format').selectOption('hex');
    assert.match((await listValues(page, 'sk'))[0], /^[0-9a-f]{64}$/);
    await page.getByLabel('Format').selectOption('base64url');
    assert.match((await listValues(page, 'sk'))[0], /^[A-Za-z0-9_-]{43}$/);
    await page.getByLabel('Key size').selectOption('512');
    await page.getByLabel('Format').selectOption('base64');
    assert.match((await listValues(page, 'sk'))[0], /^[A-Za-z0-9+/]{86}==$/);
    // ECDSA key pair: both PEMs import back into Web Crypto and sign/verify.
    await page.getByRole('button', { name: 'Generate key pair' }).click();
    await page.waitForFunction(() => document.querySelector('textarea[aria-label="Private key (PEM)"]').value.includes('END PRIVATE KEY'));
    const pub = await page.inputValue('textarea[aria-label="Public key (PEM)"]');
    const priv = await page.inputValue('textarea[aria-label="Private key (PEM)"]');
    assert.match(pub, /^-----BEGIN PUBLIC KEY-----\n[\s\S]+\n-----END PUBLIC KEY-----\n$/);
    const ok = await page.evaluate(async ([pub, priv]) => {
      const der = pem => Uint8Array.from(atob(pem.replace(/-----[^-]+-----|\s/g, '')), c => c.charCodeAt(0));
      const alg = { name: 'ECDSA', namedCurve: 'P-256' }, sig = { name: 'ECDSA', hash: 'SHA-256' }, msg = new Uint8Array([1, 2, 3]);
      const k1 = await crypto.subtle.importKey('pkcs8', der(priv), alg, false, ['sign']);
      const k2 = await crypto.subtle.importKey('spki', der(pub), alg, false, ['verify']);
      return crypto.subtle.verify(sig, k2, await crypto.subtle.sign(sig, k1, msg), msg);
    }, [pub, priv]);
    assert.equal(ok, true);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download' }).nth(1).click()]);
    assert.equal(dl.suggestedFilename(), 'ecdsa-p256-private.pem');
    assert.equal(await readFile(await dl.path(), 'utf8'), priv);
    // RSA key pair.
    await page.getByLabel('Algorithm').selectOption('rsa');
    await page.getByRole('button', { name: 'Generate key pair' }).click();
    await page.waitForFunction(() => document.querySelector('textarea[aria-label="Public key (PEM)"]').value.length > 380, null, { timeout: 15000 });
    await noError(page);
  },
  async redact(page) {
    await page.getByLabel('Mask style').selectOption('type');
    await page.fill('textarea[aria-label=Input]', 'Contact jane.doe@example.com, card 4111 1111 1111 1111, ref 4111 1111 1111 1112, ip 10.0.0.7. Project Bluebird.');
    await page.getByLabel('Custom terms', { exact: true }).fill('bluebird');
    const out = await page.inputValue('textarea[aria-label=Output]');
    assert.equal(out, 'Contact [EMAIL], card [CARD], ref 4111 1111 1111 1112, ip [IPV4]. Project [CUSTOM].');
    assert.match(await page.getByTestId('redact-counts').innerText(), /Emails: 1.*Credit cards: 1.*IPv4 addresses: 1.*Custom terms: 1/);
    await page.getByLabel('Emails').uncheck();
    await page.getByLabel('Mask style').selectOption('last4');
    const out2 = await page.inputValue('textarea[aria-label=Output]');
    assert.ok(out2.includes('jane.doe@example.com') && out2.includes('**** **** **** 1111'), out2);
    await noError(page);
  },
  async totp(page) {
    const expected = secret => page.evaluate(async secret => {
      const { totp, base32Decode } = await import('./tools/lib/otp.js');
      const now = Date.now() / 1000, key = base32Decode(secret);
      return Promise.all([now - 30, now, now + 30].map(async t => (await totp(key, { time: t })).code));
    }, secret);
    await page.getByLabel('Secret (Base32) or otpauth:// URI').fill('jbsw y3dp ehpk 3pxp');
    await page.waitForFunction(() => /^\d{6}$/.test(document.querySelector('[data-testid=totp-code]').textContent));
    const code = await page.getByTestId('totp-code').innerText();
    assert.ok((await expected('JBSWY3DPEHPK3PXP')).includes(code), code);
    assert.match(await page.getByTestId('totp-remaining').innerText(), /^Refreshes in ([1-9]|[12]\d|30) s$/);
    // otpauth URI with 8 digits and SHA-256 sets the options.
    await page.getByLabel('Secret (Base32) or otpauth:// URI').fill('otpauth://totp/ACME:jo?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=ACME&digits=8&algorithm=SHA256');
    await page.waitForFunction(() => /^\d{8}$/.test(document.querySelector('[data-testid=totp-code]').textContent));
    assert.equal(await page.getByLabel('Algorithm').inputValue(), 'SHA256');
    await page.getByLabel('Secret (Base32) or otpauth:// URI').fill('not base32!');
    assert.match(await page.locator('.tool-body .err').innerText(), /Invalid Base32/);
  },
};

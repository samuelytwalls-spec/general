// Tools for the 'security' category. All randomness comes from crypto.getRandomValues / Web Crypto.
import { h, btn, panel, row, field, copyText, download, optionControls, textTool, kvTable } from '../js/ui.js';
import { generatePassword, chosenSets, entropyBits, strengthLabel, randomInt, randomString, randomBytes, ALPHABETS, toHex, toBase64, toPem } from './lib/password.js';
import { analyzePassword, formatDuration } from './lib/password-strength.js';
import { WORDS } from './lib/wordlist.js';
import { DETECTORS, redact } from './lib/redact.js';
import { base32Decode, totp, parseOtpauth } from './lib/otp.js';

/** Integer option within [min, max] or a thrown, user-readable error. */
function intIn(v, min, max, name) {
  if (!Number.isInteger(v) || v < min || v > max) throw new Error(`${name} must be a whole number from ${min} to ${max}`);
  return v;
}

/** One monospace line per value, each with its own copy button. */
function valueList(list, values) {
  list.replaceChildren(...values.map(v => row(h('div', { class: 'out', style: 'flex:1' }, v), btn('Copy', () => copyText(v)))));
}

/** Common generator layout: options, Generate / Copy all, info line, results, error. */
function generatorTool(el, specs, make, testid) {
  const info = h('div', { 'data-testid': testid + '-info', style: 'margin-top:10px' });
  const list = h('div', { 'data-testid': testid + '-list', style: 'display:grid;gap:8px' });
  const err = h('div', { class: 'err' });
  let values = [];
  const gen = () => {
    try { const r = make(opts.values()); values = r.values; info.textContent = r.info || ''; valueList(list, values); err.textContent = ''; }
    catch (e) { values = []; list.replaceChildren(); info.textContent = ''; err.textContent = e.message; }
  };
  const opts = optionControls(specs, gen);
  el.append(panel(opts.el, row(btn('Generate', gen, true), btn('Copy all', () => copyText(values.join('\n')))), info), list, err);
  gen();
  return opts;
}

const bitsInfo = (bits, what = 'each') => `${bits.toFixed(1)} bits of entropy ${what} · ${strengthLabel(bits)}`;

export default [
  {
    id: 'password', name: 'Password Generator', desc: 'Generate strong random passwords with the character sets you choose.',
    keywords: ['random', 'generate', 'secure', 'credentials'],
    render: el => generatorTool(el, [
      { id: 'length', label: 'Length', type: 'number', value: 16, min: 4, max: 128, width: '6em' },
      { id: 'count', label: 'How many', type: 'number', value: 5, min: 1, max: 50, width: '5em' },
      { id: 'upper', label: 'Uppercase', type: 'checkbox', value: true },
      { id: 'lower', label: 'Lowercase', type: 'checkbox', value: true },
      { id: 'digits', label: 'Digits', type: 'checkbox', value: true },
      { id: 'symbols', label: 'Symbols', type: 'checkbox', value: true },
      { id: 'excludeAmbiguous', label: 'Exclude ambiguous (Il1O0)', type: 'checkbox' },
      { id: 'requireEach', label: 'At least one of each', type: 'checkbox', value: true },
    ], o => {
      intIn(o.length, 4, 128, 'Length'); intIn(o.count, 1, 50, 'How many');
      if (o.requireEach && chosenSets(o).length > o.length) throw new Error('Length is shorter than the number of required character sets');
      const values = Array.from({ length: o.count }, () => generatePassword(o));
      return { values, info: bitsInfo(entropyBits(chosenSets(o).join('').length, o.length)) };
    }, 'pw'),
  },
  {
    id: 'passphrase', name: 'Passphrase Generator', desc: 'Generate memorable passphrases from a list of common English words.',
    keywords: ['diceware', 'words', 'memorable', 'password'],
    render: el => generatorTool(el, [
      { id: 'words', label: 'Words', type: 'number', value: 6, min: 3, max: 20, width: '5em' },
      { id: 'sep', label: 'Separator', type: 'text', value: '-', width: '4em' },
      { id: 'count', label: 'How many', type: 'number', value: 5, min: 1, max: 50, width: '5em' },
      { id: 'cap', label: 'Capitalize', type: 'checkbox' },
      { id: 'num', label: 'Append a number', type: 'checkbox' },
    ], o => {
      intIn(o.words, 3, 20, 'Words'); intIn(o.count, 1, 50, 'How many');
      const one = () => {
        const w = Array.from({ length: o.words }, () => WORDS[randomInt(WORDS.length)]).map(x => o.cap ? x[0].toUpperCase() + x.slice(1) : x);
        return w.join(o.sep) + (o.num ? o.sep + randomInt(100) : '');
      };
      const bits = o.words * Math.log2(WORDS.length) + (o.num ? Math.log2(100) : 0);
      return { values: Array.from({ length: o.count }, one), info: bitsInfo(bits) + ` (${WORDS.length.toLocaleString('en')}-word list)` };
    }, 'pp'),
  },
  {
    id: 'password-strength', name: 'Password Strength Checker', desc: 'Estimate how hard a password is to guess. Nothing is stored or sent.',
    keywords: ['entropy', 'crack', 'check', 'audit'],
    render(el) {
      const input = h('input', { type: 'password', autocomplete: 'off', spellcheck: false, style: 'width:100%' });
      const show = h('input', { type: 'checkbox', onchange: () => { input.type = show.checked ? 'text' : 'password'; } });
      const out = h('div', { 'data-testid': 'strength-result' });
      const update = () => {
        if (!input.value) return out.replaceChildren(h('p', {}, 'Type a password to check it.'));
        const r = analyzePassword(input.value);
        out.replaceChildren(kvTable([
          ['Strength', r.label], ['Estimated entropy', `${r.bits.toFixed(1)} bits (${r.rawBits.toFixed(1)} before penalties)`],
          ['Online attack (10,000 guesses/s)', formatDuration(r.online)], ['Offline attack (10 billion guesses/s)', formatDuration(r.offline)],
          ['Weaknesses', r.penalties.length ? r.penalties.join('; ') : 'none found'],
        ]));
      };
      input.addEventListener('input', update);
      el.append(panel(field('Password', input), h('label', { class: 'chk' }, show, 'Show password')), out);
      update();
    },
  },
  {
    id: 'random-string', name: 'Random String / Token', desc: 'Generate random tokens in hex, Base64url, alphanumeric, numeric or your own characters.',
    keywords: ['token', 'api key', 'nonce', 'hex', 'id'],
    render: el => generatorTool(el, [
      { id: 'charset', label: 'Characters', type: 'select', options: [['hex', 'Hex'], ['base64url', 'Base64url'], ['alphanumeric', 'Alphanumeric'], ['numeric', 'Numeric'], ['custom', 'Custom']], value: 'alphanumeric' },
      { id: 'custom', label: 'Custom characters', type: 'text', placeholder: 'e.g. ABC123', width: '12em' },
      { id: 'length', label: 'Length', type: 'number', value: 32, min: 1, max: 4096, width: '6em' },
      { id: 'count', label: 'How many', type: 'number', value: 5, min: 1, max: 50, width: '5em' },
    ], o => {
      intIn(o.length, 1, 4096, 'Length'); intIn(o.count, 1, 50, 'How many');
      const alphabet = o.charset === 'custom' ? o.custom : ALPHABETS[o.charset];
      const values = Array.from({ length: o.count }, () => randomString(alphabet, o.length));
      return { values, info: bitsInfo(entropyBits(new Set(alphabet).size, o.length)) };
    }, 'rs'),
  },
  {
    id: 'secret-key', name: 'Secret Key Generator', desc: 'Generate random symmetric keys, or an ECDSA / RSA key pair as PEM.',
    keywords: ['hmac', 'jwt secret', 'aes', 'rsa', 'ecdsa', 'pem', 'keypair'],
    render(el) {
      generatorTool(el, [
        { id: 'bits', label: 'Key size', type: 'select', options: [['128', '128-bit'], ['256', '256-bit'], ['512', '512-bit']], value: '256' },
        { id: 'format', label: 'Format', type: 'select', options: [['hex', 'Hex'], ['base64', 'Base64'], ['base64url', 'Base64url']] },
      ], o => {
        const b = randomBytes(Number(o.bits) / 8);
        return { values: [o.format === 'hex' ? toHex(b) : toBase64(b, o.format === 'base64url')], info: `${o.bits} random bits` };
      }, 'sk');
      const algo = h('select', {}, h('option', { value: 'ec' }, 'ECDSA P-256'), h('option', { value: 'rsa' }, 'RSA 2048 (RS256)'));
      const pub = h('textarea', { readOnly: true, rows: 6, 'aria-label': 'Public key (PEM)' });
      const priv = h('textarea', { readOnly: true, rows: 10, 'aria-label': 'Private key (PEM)' });
      const err = h('div', { class: 'err' });
      const gen = async () => {
        try {
          pub.value = priv.value = ''; err.textContent = 'Generating…';
          const params = algo.value === 'ec' ? { name: 'ECDSA', namedCurve: 'P-256' }
            : { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };
          const kp = await crypto.subtle.generateKey(params, true, ['sign', 'verify']);
          pub.value = toPem(await crypto.subtle.exportKey('spki', kp.publicKey), 'PUBLIC KEY');
          priv.value = toPem(await crypto.subtle.exportKey('pkcs8', kp.privateKey), 'PRIVATE KEY');
          err.textContent = '';
        } catch (e) { err.textContent = 'Key generation failed: ' + (e.message || e); }
      };
      const name = () => algo.value === 'ec' ? 'ecdsa-p256' : 'rsa-2048';
      el.append(panel(h('h3', {}, 'Key pair'), row(field('Algorithm', algo), btn('Generate key pair', gen, true)),
        h('div', { class: 'cols', style: 'margin-top:10px' },
          h('div', {}, row(h('b', {}, 'Public key (SPKI)'), btn('Copy', () => copyText(pub.value)), btn('Download', () => download(pub.value, name() + '-public.pem', 'application/x-pem-file'))), pub),
          h('div', {}, row(h('b', {}, 'Private key (PKCS #8)'), btn('Copy', () => copyText(priv.value)), btn('Download', () => download(priv.value, name() + '-private.pem', 'application/x-pem-file'))), priv)),
        err));
    },
  },
  {
    id: 'redact', name: 'Text Redactor', desc: 'Mask emails, phone numbers, cards, IPs, IBANs, SSNs, URLs and your own terms.',
    keywords: ['pii', 'anonymize', 'mask', 'privacy', 'gdpr', 'scrub'], accepts: ['text/*'],
    render(el, ctx) {
      const terms = h('textarea', { rows: 3, placeholder: 'One term per line', 'aria-label': 'Custom terms', style: 'min-height:0' });
      const counts = h('div', { 'data-testid': 'redact-counts' });
      const labels = Object.fromEntries([...DETECTORS.map(d => [d.type, d.label]), ['custom', 'Custom terms']]);
      const tool = textTool(el, {
        ctx, placeholder: 'Paste text to redact…', outputName: 'redacted.txt',
        options: [
          { id: 'style', label: 'Mask style', type: 'select', options: [['block', '█ blocks'], ['redacted', '[REDACTED]'], ['type', '[TYPE]'], ['last4', 'Keep last 4']] },
          ...DETECTORS.map(d => ({ id: d.type, label: d.label, type: 'checkbox', value: true })),
        ],
        transform(text, o) {
          const r = redact(text, { style: o.style, enabled: DETECTORS.filter(d => o[d.type]).map(d => d.type), custom: terms.value.split('\n') });
          const entries = Object.entries(r.counts);
          counts.textContent = entries.length ? 'Found: ' + entries.map(([t, n]) => `${labels[t]}: ${n}`).join(', ') : 'Nothing found.';
          return r.text;
        },
      });
      terms.addEventListener('input', tool.run);
      el.firstChild.after(panel(field('Custom terms to redact', terms), counts));
    },
  },
  {
    id: 'totp', name: 'TOTP Generator', desc: 'Show the current one-time code for a 2FA secret or otpauth:// URI.',
    keywords: ['2fa', 'otp', 'authenticator', 'mfa', 'one-time password', 'google authenticator'],
    render(el) {
      const err = h('div', { class: 'err' });
      const code = h('div', { 'data-testid': 'totp-code', style: 'font:600 2.4rem var(--mono);letter-spacing:.12em' });
      const remaining = h('div', { 'data-testid': 'totp-remaining' });
      const meta = h('div', {});
      const opts = optionControls([
        { id: 'secret', label: 'Secret (Base32) or otpauth:// URI', type: 'text', width: '28em', placeholder: 'JBSW Y3DP EHPK 3PXP' },
        { id: 'digits', label: 'Digits', type: 'select', options: ['6', '8'] },
        { id: 'algorithm', label: 'Algorithm', type: 'select', options: [['SHA1', 'SHA-1'], ['SHA256', 'SHA-256'], ['SHA512', 'SHA-512']] },
        { id: 'period', label: 'Period', type: 'select', options: [['30', '30 s'], ['60', '60 s']] },
      ], () => update());
      let seq = 0;
      async function update() {
        const my = ++seq, o = opts.values();
        try {
          let secret = o.secret.trim();
          meta.textContent = '';
          if (/^otpauth:/i.test(secret)) {
            const p = parseOtpauth(secret);
            secret = p.secret;
            if (![6, 8].includes(p.digits)) throw new Error('Only 6 or 8 digits are supported');
            if (![30, 60].includes(p.period)) throw new Error('Only 30 or 60 second periods are supported');
            if (!['SHA1', 'SHA256', 'SHA512'].includes(p.algorithm)) throw new Error('Unsupported algorithm ' + p.algorithm);
            Object.assign(o, { digits: String(p.digits), period: String(p.period), algorithm: p.algorithm });
            for (const k of ['digits', 'period', 'algorithm']) opts.inputs[k].value = o[k];
            meta.textContent = [p.issuer, p.label].filter(Boolean).join(' · ');
          }
          if (!secret) { code.textContent = ''; remaining.textContent = 'Enter a secret to see the code.'; err.textContent = ''; return; }
          const r = await totp(base32Decode(secret), { digits: Number(o.digits), period: Number(o.period), algorithm: o.algorithm });
          if (my !== seq) return;
          code.textContent = r.code; remaining.textContent = `Refreshes in ${r.remaining} s`; err.textContent = '';
        } catch (e) { if (my === seq) { code.textContent = ''; remaining.textContent = ''; err.textContent = e.message; } }
      }
      const timer = setInterval(() => code.isConnected ? update() : clearInterval(timer), 1000);
      el.append(panel(opts.el), panel(meta, row(code, btn('Copy', () => copyText(code.textContent))), remaining), err);
      update();
    },
  },
];

// Password strength estimate: character-pool entropy with penalties for predictable patterns.
// A heuristic, not a guarantee: it catches the common weaknesses attackers try first.
import { strengthLabel } from './password.js';

export const COMMON_PASSWORDS = (
  '123456 password 123456789 12345678 12345 qwerty 1234567 111111 1234567890 123123 abc123 1234 password1 ' +
  'iloveyou 1q2w3e4r 000000 qwerty123 zaq12wsx dragon sunshine princess letmein 654321 monkey 1qaz2wsx 123321 ' +
  'qwertyuiop superman asdfghjkl 666666 987654321 121212 football baseball welcome admin login master hello ' +
  'freedom whatever trustno1 starwars shadow michael jennifer jordan hunter ranger buster soccer harley hockey ' +
  'killer george charlie andrew thomas daniel robert summer winter spring autumn flower cookie cheese banana ' +
  'orange purple yellow silver golden diamond secret access passw0rd p@ssword p@ssw0rd changeme default guest ' +
  'test test123 testing root toor administrator 123qwe qwe123 1q2w3e 1qazxsw2 zxcvbnm asdf asdfgh qazwsx ' +
  'qwerty1 123abc abcdef abcd1234 a123456 123456a 1234qwer qwer1234 password123 password12 pass pass123 ' +
  'pass1234 love lovely loveme iloveu angel angels baby babygirl princess1 sunshine1 computer internet ' +
  'samsung apple google facebook pokemon naruto batman spiderman pepper ginger maggie buddy tigger lucky ' +
  'chocolate butterfly flowers friends family forever blessed jesus matrix mustang ferrari corvette ' +
  'liverpool chelsea arsenal barcelona yankees cowboys eagles lakers 11111111 22222222 88888888 99999999 ' +
  '00000000 12341234 112233 123654 159753 147258 147258369 789456 456789 987654 7777777 555555 222222 ' +
  '333333 444444 777777 888888 999999 101010 131313 696969 112211 abcabc aaaaaa qqqqqq zzzzzz ' +
  'monday friday london paris berlin newyork america canada mexico china india japan brazil ' +
  'nicole jessica ashley amanda hannah sophie emily olivia chloe jasmine michelle daniel1 michael1 ' +
  'hello123 welcome1 welcome123 admin123 admin1 letmein1 monkey1 dragon1 master1 qwerty12 ' +
  'starwars1 football1 baseball1 superman1 iloveyou1 password! qwerty! trustme mypass mypassword ' +
  'nothing unknown sample example temp temp123 hotmail gmail yahoo').split(' ');

const KEYBOARD_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', '1234567890', 'qazwsxedcrfvtgbyhnujmikolp'];

function poolSize(pw) {
  let n = 0;
  if (/[a-z]/.test(pw)) n += 26;
  if (/[A-Z]/.test(pw)) n += 26;
  if (/[0-9]/.test(pw)) n += 10;
  if (/[\x20-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e]/.test(pw)) n += 33;
  if (/[^\x20-\x7e]/.test(pw)) n += 100;
  return n;
}

/** Find predictable segments: { start, len, bits, kind }. Earlier kinds claim characters first. */
function findPatterns(pw, bitsPerChar) {
  const lower = pw.toLowerCase(), chars = [...lower], found = [];
  // Common passwords (longest first) as whole or part of the password.
  const commons = COMMON_PASSWORDS.filter(c => c.length >= 4 && lower.includes(c)).sort((a, b) => b.length - a.length);
  for (const c of commons) found.push({ start: lower.indexOf(c), len: c.length, bits: Math.log2(COMMON_PASSWORDS.length) + 1, kind: 'common password' });
  for (const m of lower.matchAll(/(?:19|20)\d\d/g)) found.push({ start: m.index, len: 4, bits: Math.log2(200), kind: 'year' });
  // Keyboard rows, forwards or backwards, 3+ characters.
  for (const r of KEYBOARD_ROWS) for (const row of [r, [...r].reverse().join('')]) {
    for (let i = 0; i < chars.length - 2; i++) {
      let len = 0; while (i + len < chars.length && row.includes(chars.slice(i, i + len + 1).join(''))) len++;
      if (len >= 3) { found.push({ start: i, len, bits: bitsPerChar + Math.log2(len) + 1, kind: 'keyboard pattern' }); i += len - 1; }
    }
  }
  // Alphabetic or numeric sequences (abc, 987), step +1 or -1.
  for (let i = 0; i < chars.length - 2; i++) {
    const d = chars[i + 1].charCodeAt(0) - chars[i].charCodeAt(0);
    if (Math.abs(d) !== 1 || !/[a-z0-9]/.test(chars[i])) continue;
    let len = 2; while (i + len < chars.length && chars[i + len].charCodeAt(0) - chars[i + len - 1].charCodeAt(0) === d) len++;
    if (len >= 3) { found.push({ start: i, len, bits: bitsPerChar + Math.log2(len) + 1, kind: 'sequence' }); i += len - 1; }
  }
  // Repeats: runs of one character (aaa) or a repeated chunk (abcabc).
  for (const m of lower.matchAll(/(.+?)\1+/g)) {
    const unit = m[1].length;
    if (m[0].length < 3) continue;
    found.push({ start: m.index, len: m[0].length, bits: unit * bitsPerChar + Math.log2(m[0].length / unit) + 1, kind: 'repeat' });
  }
  return found;
}

/**
 * Analyse a password. Returns { bits, rawBits, label, penalties: string[], online, offline }
 * where online/offline are expected crack times in seconds at 1e4 and 1e10 guesses per second.
 */
export function analyzePassword(pw) {
  const chars = [...pw];
  const pool = poolSize(pw);
  const per = pool > 1 ? Math.log2(pool) : 0;
  const rawBits = chars.length * per;
  const claimed = new Array(chars.length).fill(false);
  const penalties = new Set();
  let bits = 0;
  if (COMMON_PASSWORDS.includes(pw.toLowerCase())) {
    bits = Math.log2(COMMON_PASSWORDS.indexOf(pw.toLowerCase()) + 2);
    penalties.add('is a very common password');
    claimed.fill(true);
  }
  for (const seg of findPatterns(pw, per)) {
    if (claimed.slice(seg.start, seg.start + seg.len).some(Boolean)) continue;
    claimed.fill(true, seg.start, seg.start + seg.len);
    bits += Math.min(seg.bits, seg.len * per);
    penalties.add(`contains a ${seg.kind}`);
  }
  bits += claimed.filter(c => !c).length * per;
  if (chars.length && chars.length < 8) penalties.add('is shorter than 8 characters');
  const guesses = 2 ** Math.max(bits - 1, 0);
  return { bits, rawBits, label: strengthLabel(bits), penalties: [...penalties], online: guesses / 1e4, offline: guesses / 1e10 };
}

/** Human-readable duration for a number of seconds. */
export function formatDuration(s) {
  if (!(s >= 1)) return 'instantly';
  const units = [['century', 3155695200], ['year', 31556952], ['month', 2629746], ['day', 86400], ['hour', 3600], ['minute', 60], ['second', 1]];
  for (const [name, size] of units) {
    if (s >= size) {
      const n = Math.floor(s / size);
      if (name === 'century' && n >= 1e6) return 'more than a million centuries';
      return `${n.toLocaleString('en')} ${n === 1 ? name : name === 'century' ? 'centuries' : name + 's'}`;
    }
  }
}

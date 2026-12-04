// Scientific calculator: tokenizer and recursive-descent parser. Never uses eval.
// Precedence, low to high: + -  |  * / mod and implicit multiplication  |  unary -  |  ^ (right-assoc)  |  postfix ! %
// Note: "2e3" is scientific notation (2000); write "2*e*3" or "2 e 3" for the constant.

const RAD = Math.PI / 180;
const exactDeg = (x, table, f) => { const r = ((x % 360) + 360) % 360; return r % 90 === 0 ? table[r / 90] : f(r * RAD); };
const trig = (f, table) => (x, deg) => deg ? exactDeg(x, table, f) : f(x);
const inv = f => (x, deg) => deg ? f(x) / RAD : f(x);

export const FUNCTIONS = {
  sin: trig(Math.sin, [0, 1, 0, -1]), cos: trig(Math.cos, [1, 0, -1, 0]), tan: trig(Math.tan, [0, NaN, 0, NaN]),
  asin: inv(Math.asin), acos: inv(Math.acos), atan: inv(Math.atan),
  sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, sqrt: Math.sqrt, cbrt: Math.cbrt,
  ln: Math.log, log: Math.log10, log2: Math.log2, exp: Math.exp, abs: Math.abs,
  round: Math.round, floor: Math.floor, ceil: Math.ceil,
};
const CONSTANTS = { pi: Math.PI, e: Math.E };
// Longest first so "sinh" wins over "sin"; "log2" only when no digit follows ("log25" is log(25)).
const WORDS = [...Object.keys(FUNCTIONS), ...Object.keys(CONSTANTS), 'ans', 'mod'].sort((a, b) => b.length - a.length);
const ALIASES = { '×': '*', '÷': '/', '−': '-', '·': '*', '**': '^', 'π': 'pi', '√': 'sqrt' };

export function tokenize(src) {
  const out = [];
  let i = 0;
  const s = src.toLowerCase();
  while (i < s.length) {
    const c = s[i];
    if (c === ' ' || c === '\t') { i++; continue; }
    const num = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/.exec(s.slice(i));
    if (num) { out.push({ t: 'num', v: parseFloat(num[0]) }); i += num[0].length; continue; }
    const alias = Object.keys(ALIASES).find(a => s.startsWith(a, i));
    if (alias) {
      const v = ALIASES[alias];
      out.push(/^[a-z]/.test(v) ? { t: 'id', v } : { t: 'op', v });
      i += alias.length; continue;
    }
    if ('+-*/^()!%,'.includes(c)) { out.push({ t: 'op', v: c }); i++; continue; }
    const w = WORDS.find(w => s.startsWith(w, i) && !(/\d$/.test(w) && /\d/.test(s[i + w.length] || '')));
    if (w) { out.push({ t: 'id', v: w }); i += w.length; continue; }
    const bad = /^[a-z]+/.exec(s.slice(i))?.[0] || c;
    throw new Error(`Unknown ${bad.length > 1 ? 'name' : 'character'} "${bad}"`);
  }
  return out;
}

function factorial(n) {
  if (!Number.isInteger(n) || n < 0) throw new Error('Factorial needs a non-negative integer');
  let r = 1;
  for (let k = 2; k <= n && r < Infinity; k++) r *= k;
  return r;
}

/** Evaluate an expression. opts: { deg: boolean (angle mode), ans: number (value of `ans`) }. Throws on error. */
export function evaluate(src, { deg = false, ans = 0 } = {}) {
  const toks = tokenize(src);
  if (!toks.length) throw new Error('Enter an expression');
  let p = 0;
  const isOp = v => toks[p]?.t === 'op' && toks[p].v === v;
  const isId = v => toks[p]?.t === 'id' && toks[p].v === v;
  const startsOperand = () => { const t = toks[p]; return t && (t.t === 'num' || (t.t === 'id' && t.v !== 'mod') || (t.t === 'op' && t.v === '(')); };
  const describe = t => t ? `"${t.v}"` : 'end of expression';

  function add() {
    let a = mul();
    while (isOp('+') || isOp('-')) { const o = toks[p++].v; const b = mul(); a = o === '+' ? a + b : a - b; }
    return a;
  }
  function mul() {
    let a = unary();
    for (;;) {
      if (isOp('*')) { p++; a *= unary(); }
      else if (isOp('/')) { p++; a /= unary(); }
      else if (isId('mod')) { p++; const b = unary(); a = a - b * Math.floor(a / b); }
      else if (startsOperand()) a *= pow(); // implicit multiplication: 2pi, 3(4), (1)(2)
      else return a;
    }
  }
  function unary() {
    if (isOp('-')) { p++; return -unary(); }
    if (isOp('+')) { p++; return unary(); }
    return pow();
  }
  function pow() {
    const base = postfix();
    if (isOp('^')) { p++; return base ** unary(); }
    return base;
  }
  function postfix() {
    let v = primary();
    for (;;) {
      if (isOp('!')) { p++; v = factorial(v); }
      else if (isOp('%')) { p++; v /= 100; }
      else return v;
    }
  }
  function paren() {
    p++;
    const v = add();
    if (!isOp(')')) throw new Error(`Expected ")" but found ${describe(toks[p])}`);
    p++;
    return v;
  }
  function primary() {
    const t = toks[p];
    if (!t) throw new Error('Unexpected end of expression');
    if (t.t === 'num') { p++; return t.v; }
    if (isOp('(')) return paren();
    if (t.t === 'id' && t.v !== 'mod') {
      p++;
      if (t.v === 'ans') return ans;
      if (t.v in CONSTANTS) return CONSTANTS[t.v];
      if (!startsOperand() && !isOp('-') && !isOp('+')) throw new Error(`${t.v} needs an argument`);
      const arg = isOp('(') ? paren() : unary();
      return FUNCTIONS[t.v](arg, deg);
    }
    throw new Error(`Unexpected ${describe(t)}`);
  }

  const v = add();
  if (p < toks.length) throw new Error(`Unexpected ${describe(toks[p])}`);
  if (Number.isNaN(v)) throw new Error('Result is undefined');
  return v;
}

/** Display form: 12 significant digits, so 0.1+0.2 shows 0.3. */
export const formatResult = v => Number.isFinite(v) ? String(Number(v.toPrecision(12))) : v > 0 ? 'Infinity' : '-Infinity';

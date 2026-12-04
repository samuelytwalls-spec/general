import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, formatResult, tokenize } from '../../tools/lib/calc.js';

const ev = (s, o) => formatResult(evaluate(s, o));

test('precedence and associativity', () => {
  assert.equal(ev('2^3^2'), '512');
  assert.equal(ev('-2^2'), '-4');
  assert.equal(ev('2^-1'), '0.5');
  assert.equal(ev('1+2*3'), '7');
  assert.equal(ev('(1+2)*3'), '9');
  assert.equal(ev('10-4-3'), '3');
  assert.equal(ev('100/10/5'), '2');
  assert.equal(ev('0.1+0.2'), '0.3');
});
test('implicit multiplication, constants and ans', () => {
  assert.equal(ev('2pi'), formatResult(2 * Math.PI));
  assert.equal(ev('3(4)'), '12');
  assert.equal(ev('(1+1)(2+2)'), '8');
  assert.equal(ev('2 sqrt(9)'), '6');
  assert.equal(ev('e'), formatResult(Math.E));
  assert.equal(ev('ans*2', { ans: 21 }), '42');
  assert.equal(ev('2e3'), '2000');
});
test('postfix, mod and unicode operators', () => {
  assert.equal(ev('5!'), '120');
  assert.equal(ev('0!'), '1');
  assert.equal(ev('sqrt(9)!'), '6');
  assert.equal(ev('50%'), '0.5');
  assert.equal(ev('200*15%'), '30');
  assert.equal(ev('7 mod 3'), '1');
  assert.equal(ev('-7 mod 3'), '2');
  assert.equal(ev('6×7÷2−1'), '20');
  assert.equal(ev('√16+π'), formatResult(4 + Math.PI));
  assert.throws(() => evaluate('2.5!'), /non-negative integer/);
});
test('functions in radians and degrees', () => {
  assert.equal(ev('sin(90)', { deg: true }), '1');
  assert.equal(ev('sin(180)', { deg: true }), '0');
  assert.equal(ev('cos(60)', { deg: true }), '0.5');
  assert.equal(ev('tan(45)', { deg: true }), '1');
  assert.equal(ev('asin(1)', { deg: true }), '90');
  assert.equal(ev('sin(pi/2)'), '1');
  assert.equal(ev('atan(1)*4'), formatResult(Math.PI));
  assert.equal(ev('ln(e^2)'), '2');
  assert.equal(ev('log(1000)'), '3');
  assert.equal(ev('log2(8)'), '3');
  assert.equal(ev('log25'), formatResult(Math.log10(25)));
  assert.equal(ev('cbrt(27)+abs(-2)+round(2.5)+floor(-1.5)+ceil(1.2)'), '8');
  assert.equal(ev('sinh(0)+cosh(0)+tanh(0)+exp(0)'), '2');
  assert.equal(ev('sqrt 16'), '4');
});
test('errors', () => {
  assert.throws(() => evaluate(''), /Enter an expression/);
  assert.throws(() => evaluate('2+'), /end of expression/);
  assert.throws(() => evaluate('(2'), /Expected "\)"/);
  assert.throws(() => evaluate('2)'), /Unexpected "\)"/);
  assert.throws(() => evaluate('foo(2)'), /Unknown name "foo"/);
  assert.throws(() => evaluate('2 $ 3'), /Unknown character/);
  assert.throws(() => evaluate('sqrt(-1)'), /undefined/);
  assert.throws(() => evaluate('tan(90)', { deg: true }), /undefined/);
  assert.throws(() => evaluate('sin'), /needs an argument/);
  assert.equal(ev('1/0'), 'Infinity');
  assert.deepEqual(tokenize('sinh2').map(t => t.v), ['sinh', 2]);
});

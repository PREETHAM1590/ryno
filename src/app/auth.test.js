import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCode, checkCode, resendIn, codeMessage, initials, MAX_TRIES, CODE_TTL_MS } from './auth.js';

const seq = (...values) => {
  let i = 0;
  return () => values[i++ % values.length];
};

test('a code is four digits and runs out after five minutes', () => {
  const p = createCode('9876543210', seq(0.41, 0.82, 0.05, 0.99), 1000);
  assert.equal(p.code, '4809');
  assert.equal(p.expires, 1000 + CODE_TTL_MS);
  assert.equal(p.tries, 0);
});

test('the right code signs in and clears the pending code', () => {
  const p = createCode('9876543210', seq(0.1), 0);
  assert.deepEqual(checkCode(p, '1111', 10), { result: 'ok', pending: null });
  assert.equal(checkCode(p, ' 1111 ', 10).result, 'ok');
});

test('wrong codes count down to a lock', () => {
  let p = createCode('9876543210', seq(0.1), 0);
  for (let i = 1; i < MAX_TRIES; i++) {
    const r = checkCode(p, '0000', 10);
    assert.equal(r.result, 'wrong');
    p = r.pending;
  }
  const last = checkCode(p, '0000', 10);
  assert.equal(last.result, 'locked');
  assert.equal(checkCode(last.pending, '1111', 10).result, 'locked');
});

test('an old code or no code is expired', () => {
  const p = createCode('9876543210', seq(0.1), 0);
  assert.equal(checkCode(p, '1111', CODE_TTL_MS + 1).result, 'expired');
  assert.equal(checkCode(null, '1111').result, 'expired');
});

test('a new code can be sent after thirty seconds', () => {
  const p = createCode('9876543210', seq(0.1), 0);
  assert.equal(resendIn(p, 0), 30);
  assert.equal(resendIn(p, 29_100), 1);
  assert.equal(resendIn(p, 30_000), 0);
  assert.equal(resendIn(null), 0);
});

test('messages say how many tries are left', () => {
  assert.equal(codeMessage('wrong', 1), 'That code is not right. 1 try left.');
  assert.equal(codeMessage('wrong', 3), 'That code is not right. 3 tries left.');
  assert.equal(codeMessage('ok'), '');
});

test('initials come from the name, or the number when there is none', () => {
  assert.equal(initials('asha rao'), 'AR');
  assert.equal(initials('  Ravi  '), 'R');
  assert.equal(initials('', '9876543210'), '10');
  assert.equal(initials(''), '?');
});

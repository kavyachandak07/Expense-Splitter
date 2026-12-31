import test from 'node:test';
import assert from 'node:assert/strict';
import { preparePayment } from '../client/upi.js';

test('a UPI request contains only the chosen ID, recipient, amount and currency', () => {
  const { url } = preparePayment('  A & B + अमित  ', '  friend.21@bank  ', '000400.5');
  assert.match(url, /^upi:\/\/pay\?/);
  assert.match(url, /pn=A%20%26%20B%20%2B%20/);
  assert.deepEqual([...new URL(url).searchParams], [
    ['pa', 'friend.21@bank'], ['pn', 'A & B + अमित'], ['am', '400.50'], ['cu', 'INR'],
  ]);
});

test('preserves paise without rounding or truncating input', () => {
  for (const [input, expected] of [['0.01', '0.01'], ['1', '1.00'], [' 1.1 ', '1.10'], ['999999999.99', '999999999.99']]) {
    assert.equal(preparePayment('Test', 'friend@bank', input).amount, expected);
  }
  for (const input of ['', '0', '00.00', '-1', '0.009', '1.', '10.2.3', '10.999', '1,000', '5e3', 'Infinity', '1234567890', '99&am=500']) {
    const result = preparePayment('Test', 'friend@bank', input);
    assert.ok(result.errors.amount, input);
    assert.equal(result.url, undefined);
  }
});

test('does not create links for malformed addresses or missing names', () => {
  for (const address of ['', '@bank', 'a@', 'a@b@bank', 'a b@bank', 'a@b..c', 'a@bank&am=1', 'a@bank#test', 'upi://pay?pa=a@bank']) {
    const result = preparePayment('Test', address, '10');
    assert.ok(result.errors.upiId, address);
    assert.equal(result.url, undefined);
  }
  for (const name of [' ', 'A\nB', 'A\u202eB', 'x'.repeat(61)]) {
    assert.equal(preparePayment(name, 'friend@bank', '99').url, undefined);
  }
});

import test from 'node:test'
import assert from 'node:assert/strict'
import { settle } from '../src/settle.js'

function check(values, count) {
  const input = new Map(values.map((value, i) => [String(i), BigInt(value)]))
  const remaining = new Map(input)
  const result = settle(input)
  assert.deepEqual(input, remaining)
  assert.deepEqual(settle(new Map([...input].reverse())), result)
  if (count !== undefined) assert.equal(result.payments.length, count)
  for (const { from, to, amount } of result.payments) {
    assert.ok(amount > 0n && input.get(from) < 0n && input.get(to) > 0n)
    remaining.set(from, remaining.get(from) + amount)
    remaining.set(to, remaining.get(to) - amount)
  }
  assert.ok([...remaining.values()].every(v => v === 0n))
  return result
}

test('handles empty, settled, two-person and large integer balances', () => {
  check([], 0)
  check([0, 0], 0)
  check([-15000, 15000], 1)
  check([-9007199254740993n, 9007199254740992n, 1n], 2)
  assert.throws(() => check([20, -19]), /sum to zero/)
})

test('finds independent groups even when largest-first matching is suboptimal', () => {
  check([-8, -7, -5, 12, 8], 3)
  check([-6, -4, -4, -3, 7, 10], 4)
  check([-101, 50, 51, 0], 2)
})

test('uses exact plans through 16 active members and settles larger groups', () => {
  const pairs = Array(8).fill([-100, 100]).flat()
  assert.equal(check([...pairs, 0], 8).exact, true)
  assert.equal(check([...pairs, -200, 50, 150]).exact, false)
})

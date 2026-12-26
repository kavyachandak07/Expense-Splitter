const test = require('node:test');
const assert = require('node:assert/strict');
const { computeSplits } = require('./splits');

test('EQUAL split distributes remainder paise deterministically', () => {
  const res = computeSplits({
    splitType: 'EQUAL',
    amountPaise: 10000,
    memberIds: [1, 2, 3],
  });
  assert.deepEqual(res, [
    { userId: 1, sharePaise: 3334 },
    { userId: 2, sharePaise: 3333 },
    { userId: 3, sharePaise: 3333 },
  ]);
});

test('EQUAL split normalizes string member IDs', () => {
  const res = computeSplits({
    splitType: 'EQUAL',
    amountPaise: 500,
    memberIds: ['1', '2'],
  });
  assert.deepEqual(res, [
    { userId: 1, sharePaise: 250 },
    { userId: 2, sharePaise: 250 },
  ]);
});

test('EXACT split accepts valid shares summing to total', () => {
  const res = computeSplits({
    splitType: 'EXACT',
    amountPaise: 45000,
    memberIds: [1, 2, 3],
    shares: { 1: 20000, 2: 15000, 3: 10000 },
  });
  assert.deepEqual(res, [
    { userId: 1, sharePaise: 20000 },
    { userId: 2, sharePaise: 15000 },
    { userId: 3, sharePaise: 10000 },
  ]);
});

test('EXACT split rejects mismatch and negative shares', () => {
  assert.throws(() =>
    computeSplits({
      splitType: 'EXACT',
      amountPaise: 1000,
      memberIds: [1, 2],
      shares: { 1: 400, 2: 500 },
    })
  );
  assert.throws(() =>
    computeSplits({
      splitType: 'EXACT',
      amountPaise: 1000,
      memberIds: [1, 2],
      shares: { 1: 1200, 2: -200 },
    })
  );
  assert.throws(() =>
    computeSplits({
      splitType: 'EXACT',
      amountPaise: 1000,
      memberIds: [1, 2],
      shares: { 1: 500.5, 2: 499.5 },
    })
  );
});

test('PERCENTAGE split uses largest-remainder rounding to preserve exact total', () => {
  const res = computeSplits({
    splitType: 'PERCENTAGE',
    amountPaise: 1000,
    memberIds: [1, 2, 3],
    shares: { 1: 33.33, 2: 33.33, 3: 33.34 },
  });
  assert.equal(res.reduce((sum, r) => sum + r.sharePaise, 0), 1000);
  assert.deepEqual(res, [
    { userId: 1, sharePaise: 333 },
    { userId: 2, sharePaise: 333 },
    { userId: 3, sharePaise: 334 },
  ]);
});

test('PERCENTAGE split avoids floating-point drift on exact values', () => {
  const res = computeSplits({
    splitType: 'PERCENTAGE',
    amountPaise: 10000,
    memberIds: [1, 2],
    shares: { 1: 19.99, 2: 80.01 },
  });
  assert.deepEqual(res, [
    { userId: 1, sharePaise: 1999 },
    { userId: 2, sharePaise: 8001 },
  ]);
});

test('PERCENTAGE split rejects negative or non-100 totals', () => {
  assert.throws(() =>
    computeSplits({
      splitType: 'PERCENTAGE',
      amountPaise: 1000,
      memberIds: [1, 2],
      shares: { 1: 150, 2: -50 },
    })
  );
  assert.throws(() =>
    computeSplits({
      splitType: 'PERCENTAGE',
      amountPaise: 1000,
      memberIds: [1, 2],
      shares: { 1: 40, 2: 50 },
    })
  );
});

test('rejects duplicate member IDs and invalid amounts/types', () => {
  assert.throws(() =>
    computeSplits({
      splitType: 'EQUAL',
      amountPaise: 1000,
      memberIds: [1, 1],
    })
  );
  assert.throws(() =>
    computeSplits({
      splitType: 'EQUAL',
      amountPaise: 0,
      memberIds: [1],
    })
  );
  assert.throws(() =>
    computeSplits({
      splitType: 'EQUAL',
      amountPaise: 100.5,
      memberIds: [1],
    })
  );
  assert.throws(() =>
    computeSplits({
      splitType: 'RATIO',
      amountPaise: 1000,
      memberIds: [1],
    })
  );
});

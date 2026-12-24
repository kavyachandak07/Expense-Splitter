const test = require('node:test');
const assert = require('node:assert/strict');
const {
  SplitValidationError,
  rupeesToPaise,
  computeSplits,
} = require('../utils/splitCalculator');

test('rupeesToPaise converts valid rupee inputs without float drift', () => {
  assert.equal(rupeesToPaise('100'), 10000);
  assert.equal(rupeesToPaise('19.99'), 1999);
  assert.equal(rupeesToPaise(0.1), 10);
  assert.throws(() => rupeesToPaise('0'), SplitValidationError);
  assert.throws(() => rupeesToPaise('12.345'), SplitValidationError);
  assert.throws(() => rupeesToPaise('-5'), SplitValidationError);
});

test('EQUAL split distributes remainder paise deterministically by ascending userId', () => {
  const splits = computeSplits({
    totalPaise: 10000,
    splitType: 'EQUAL',
    participants: [30, 10, 20],
  });

  assert.deepEqual(splits, [
    { userId: 10, amountPaise: 3334, percentage: null },
    { userId: 20, amountPaise: 3333, percentage: null },
    { userId: 30, amountPaise: 3333, percentage: null },
  ]);
  const sum = splits.reduce((acc, s) => acc + s.amountPaise, 0);
  assert.equal(sum, 10000);
});

test('EXACT split validates sum equals totalPaise', () => {
  const splits = computeSplits({
    totalPaise: 5000,
    splitType: 'EXACT',
    exactShares: [
      { userId: 2, amountPaise: 1500 },
      { userId: 1, amountPaise: 3500 },
    ],
  });

  assert.deepEqual(splits, [
    { userId: 1, amountPaise: 3500, percentage: null },
    { userId: 2, amountPaise: 1500, percentage: null },
  ]);

  assert.throws(
    () =>
      computeSplits({
        totalPaise: 5000,
        splitType: 'EXACT',
        exactShares: [
          { userId: 1, amountPaise: 3000 },
          { userId: 2, amountPaise: 1500 },
        ],
      }),
    SplitValidationError
  );
});

test('PERCENTAGE split distributes remainder paise and requires 100% total', () => {
  const splits = computeSplits({
    totalPaise: 101,
    splitType: 'PERCENTAGE',
    percentages: [
      { userId: 1, percentage: 33.33 },
      { userId: 2, percentage: 33.33 },
      { userId: 3, percentage: 33.34 },
    ],
  });

  const sum = splits.reduce((acc, s) => acc + s.amountPaise, 0);
  assert.equal(sum, 101);
  assert.deepEqual(splits, [
    { userId: 1, amountPaise: 34, percentage: 33.33 },
    { userId: 2, amountPaise: 33, percentage: 33.33 },
    { userId: 3, amountPaise: 34, percentage: 33.34 },
  ]);

  assert.throws(
    () =>
      computeSplits({
        totalPaise: 1000,
        splitType: 'PERCENTAGE',
        percentages: [
          { userId: 1, percentage: 50 },
          { userId: 2, percentage: 40 },
        ],
      }),
    SplitValidationError
  );
});

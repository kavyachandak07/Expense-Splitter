import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  splitEqual,
  splitExact,
  splitPercentage,
  calculateSplits,
} from '../utils/splits.js';

describe('splitEqual', () => {
  it('splits evenly when divisible', () => {
    const result = splitEqual(1000, ['u1', 'u2']);
    assert.deepEqual(result, [
      { user_id: 'u1', owed_paise: 500 },
      { user_id: 'u2', owed_paise: 500 },
    ]);
  });

  it('distributes remainder paise one by one (₹100 among 3)', () => {
    const result = splitEqual(10000, ['u1', 'u2', 'u3']);
    assert.deepEqual(result, [
      { user_id: 'u1', owed_paise: 3334 },
      { user_id: 'u2', owed_paise: 3333 },
      { user_id: 'u3', owed_paise: 3333 },
    ]);
    const sum = result.reduce((acc, r) => acc + r.owed_paise, 0);
    assert.equal(sum, 10000);
  });

  it('rejects non-positive amount or duplicate users', () => {
    assert.throws(() => splitEqual(0, ['u1']));
    assert.throws(() => splitEqual(100.5, ['u1', 'u2']));
    assert.throws(() => splitEqual(100, []));
    assert.throws(() => splitEqual(100, ['u1', 'u1']));
  });
});

describe('splitExact', () => {
  it('accepts valid exact splits summing to total', () => {
    const result = splitExact(5000, [
      { user_id: 'u1', owed_paise: 3500 },
      { user_id: 'u2', owed_paise: 1500 },
      { user_id: 'u3', owed_paise: 0 },
    ]);
    assert.equal(result.reduce((acc, r) => acc + r.owed_paise, 0), 5000);
  });

  it('rejects mismatched sum or negative/float amounts', () => {
    assert.throws(() =>
      splitExact(5000, [
        { user_id: 'u1', owed_paise: 3000 },
        { user_id: 'u2', owed_paise: 1500 },
      ])
    );
    assert.throws(() =>
      splitExact(5000, [
        { user_id: 'u1', owed_paise: -100 },
        { user_id: 'u2', owed_paise: 5100 },
      ])
    );
  });
});

describe('splitPercentage', () => {
  it('splits 50/50 on odd paise and preserves total', () => {
    const result = splitPercentage(101, [
      { user_id: 'u1', percentage: 50 },
      { user_id: 'u2', percentage: 50 },
    ]);
    assert.deepEqual(result, [
      { user_id: 'u1', owed_paise: 51 },
      { user_id: 'u2', owed_paise: 50 },
    ]);
  });

  it('handles 33.33 / 33.33 / 33.34 without losing paise', () => {
    const result = splitPercentage(10000, [
      { user_id: 'u1', percentage: 33.33 },
      { user_id: 'u2', percentage: 33.33 },
      { user_id: 'u3', percentage: 33.34 },
    ]);
    const sum = result.reduce((acc, r) => acc + r.owed_paise, 0);
    assert.equal(sum, 10000);
  });

  it('does not give remainder paise to a 0% participant', () => {
    const result = splitPercentage(101, [
      { user_id: 'u1', percentage: 0 },
      { user_id: 'u2', percentage: 50 },
      { user_id: 'u3', percentage: 50 },
    ]);
    assert.equal(result[0].owed_paise, 0);
    assert.equal(result[1].owed_paise + result[2].owed_paise, 101);
  });

  it('rejects percentages that do not sum to 100', () => {
    assert.throws(() =>
      splitPercentage(1000, [
        { user_id: 'u1', percentage: 40 },
        { user_id: 'u2', percentage: 50 },
      ])
    );
  });
});

describe('calculateSplits', () => {
  it('dispatches to the requested splitType and rejects unknown types', () => {
    const eq = calculateSplits('equal', 300, ['u1', 'u2', 'u3']);
    assert.equal(eq.length, 3);
    assert.throws(() => calculateSplits('shares', 300, ['u1']));
  });
});

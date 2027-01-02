import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeBalances } from '../utils/balances.js';

const members = [
  { id: 'u1', name: 'Aman', email: 'aman@iitr.ac.in' },
  { id: 'u2', name: 'Rahul', email: 'rahul@iitr.ac.in' },
  { id: 'u3', name: 'Priya', email: 'priya@iitr.ac.in' },
];

describe('computeBalances', () => {
  it('returns zero balances when there are no expenses', () => {
    const result = computeBalances(members, []);
    assert.deepEqual(
      result.map((b) => b.net_paise),
      [0, 0, 0]
    );
  });

  it('computes net balances and sums to zero', () => {
    const expenses = [
      {
        paid_by: 'u1',
        amount_paise: 3000,
        is_deleted: false,
        splits: [
          { user_id: 'u1', owed_paise: 1000 },
          { user_id: 'u2', owed_paise: 1000 },
          { user_id: 'u3', owed_paise: 1000 },
        ],
      },
    ];
    const result = computeBalances(members, expenses);
    assert.deepEqual(
      result.map((b) => b.net_paise),
      [2000, -1000, -1000]
    );
    assert.equal(
      result.reduce((sum, b) => sum + b.net_paise, 0),
      0
    );
  });

  it('ignores soft-deleted expenses', () => {
    const expenses = [
      {
        paid_by: 'u1',
        amount_paise: 3000,
        is_deleted: true,
        splits: [
          { user_id: 'u1', owed_paise: 1000 },
          { user_id: 'u2', owed_paise: 2000 },
        ],
      },
    ];
    const result = computeBalances(members, expenses);
    assert.deepEqual(
      result.map((b) => b.net_paise),
      [0, 0, 0]
    );
  });

  it('applies settlements with correct signs', () => {
    const expenses = [
      {
        paid_by: 'u1',
        amount_paise: 1000,
        is_deleted: false,
        splits: [
          { user_id: 'u1', owed_paise: 500 },
          { user_id: 'u2', owed_paise: 500 },
        ],
      },
    ];
    const settlements = [
      { from_user: 'u2', to_user: 'u1', amount_paise: 500, is_deleted: false },
    ];
    const result = computeBalances(members, expenses, settlements);
    assert.deepEqual(
      result.map((b) => b.net_paise),
      [0, 0, 0]
    );
  });
});

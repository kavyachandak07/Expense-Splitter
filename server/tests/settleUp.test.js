const test = require('node:test');
const assert = require('node:assert/strict');
const {
  computeMemberBalances,
  computeSettleUpPlan,
  countPairwiseDebts,
} = require('../utils/settleUp');

test('computeMemberBalances computes paid, owed, settlements, and zero-sum net balances', () => {
  const members = [
    { id: 1, name: 'Alice', email: 'a@test.com' },
    { id: 2, name: 'Bob', email: 'b@test.com' },
    { id: 3, name: 'Charlie', email: 'c@test.com' },
  ];
  const expenses = [
    { id: 10, paid_by: 1, amount_paise: 9000 },
    { id: 11, paid_by: 2, amount_paise: 3000 },
  ];
  const splits = [
    { expense_id: 10, user_id: 1, amount_paise: 3000 },
    { expense_id: 10, user_id: 2, amount_paise: 3000 },
    { expense_id: 10, user_id: 3, amount_paise: 3000 },
    { expense_id: 11, user_id: 1, amount_paise: 1500 },
    { expense_id: 11, user_id: 2, amount_paise: 1500 },
  ];
  // Charlie pays Alice 1000 paise
  const settlements = [
    { id: 1, from_user_id: 3, to_user_id: 1, amount_paise: 1000 },
  ];

  const balances = computeMemberBalances({ members, expenses, splits, settlements });
  const byId = new Map(balances.map((b) => [b.userId, b]));

  assert.equal(byId.get(1).netPaise, 3500); // 9000 - 4500 - 1000
  assert.equal(byId.get(2).netPaise, -1500); // 3000 - 4500
  assert.equal(byId.get(3).netPaise, -2000); // 0 - 3000 + 1000
  assert.equal(
    balances.reduce((acc, b) => acc + b.netPaise, 0),
    0
  );
});

test('computeSettleUpPlan simplifies chain debts into minimum transfers and settles all balances to zero', () => {
  // Chain: Bob owes Alice 1000, Charlie owes Bob 1000 -> Charlie pays Alice 1000 (1 transfer)
  const balances = [
    { userId: 1, name: 'Alice', netPaise: 1000 },
    { userId: 2, name: 'Bob', netPaise: 0 },
    { userId: 3, name: 'Charlie', netPaise: -1000 },
  ];

  const transfers = computeSettleUpPlan(balances);
  assert.deepEqual(transfers, [
    {
      fromUserId: 3,
      fromName: 'Charlie',
      toUserId: 1,
      toName: 'Alice',
      amountPaise: 1000,
    },
  ]);
});

test('applying computeSettleUpPlan transfers clears arbitrary group balances to zero in <= N-1 steps', () => {
  const members = [
    { id: 1, name: 'A', email: 'a@t.com' },
    { id: 2, name: 'B', email: 'b@t.com' },
    { id: 3, name: 'C', email: 'c@t.com' },
    { id: 4, name: 'D', email: 'd@t.com' },
  ];
  const expenses = [
    { id: 1, paid_by: 1, amount_paise: 10000 },
    { id: 2, paid_by: 2, amount_paise: 4000 },
    { id: 3, paid_by: 3, amount_paise: 2000 },
  ];
  const splits = [
    { expense_id: 1, user_id: 1, amount_paise: 2500 },
    { expense_id: 1, user_id: 2, amount_paise: 2500 },
    { expense_id: 1, user_id: 3, amount_paise: 2500 },
    { expense_id: 1, user_id: 4, amount_paise: 2500 },
    { expense_id: 2, user_id: 1, amount_paise: 1000 },
    { expense_id: 2, user_id: 2, amount_paise: 1000 },
    { expense_id: 2, user_id: 3, amount_paise: 1000 },
    { expense_id: 2, user_id: 4, amount_paise: 1000 },
    { expense_id: 3, user_id: 3, amount_paise: 1000 },
    { expense_id: 3, user_id: 4, amount_paise: 1000 },
  ];

  const balances = computeMemberBalances({ members, expenses, splits, settlements: [] });
  const transfers = computeSettleUpPlan(balances);
  const directCount = countPairwiseDebts({ expenses, splits, settlements: [] });

  assert.ok(transfers.length <= members.length - 1);
  assert.ok(directCount >= transfers.length);

  // Simulate applying every suggested transfer
  const residual = new Map(balances.map((b) => [b.userId, b.netPaise]));
  for (const t of transfers) {
    assert.ok(t.amountPaise > 0);
    residual.set(t.fromUserId, residual.get(t.fromUserId) + t.amountPaise);
    residual.set(t.toUserId, residual.get(t.toUserId) - t.amountPaise);
  }
  for (const value of residual.values()) {
    assert.equal(value, 0);
  }
});

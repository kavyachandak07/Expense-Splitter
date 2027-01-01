/**
 * Computes per-member net balances (in integer paise) from expenses, splits, and settlements.
 *
 * Sign convention:
 * - Positive netPaise: member is owed money (creditor).
 * - Negative netPaise: member owes money (debtor).
 */
function computeMemberBalances({
  members = [],
  expenses = [],
  splits = [],
  settlements = [],
}) {
  const byUser = new Map();

  for (const member of members) {
    byUser.set(member.id, {
      userId: member.id,
      name: member.name,
      email: member.email,
      paidPaise: 0,
      owedPaise: 0,
      settledSentPaise: 0,
      settledReceivedPaise: 0,
      netPaise: 0,
    });
  }

  for (const expense of expenses) {
    const entry = byUser.get(expense.paid_by);
    if (entry) {
      entry.paidPaise += Number(expense.amount_paise);
    }
  }

  for (const split of splits) {
    const entry = byUser.get(split.user_id);
    if (entry) {
      entry.owedPaise += Number(split.amount_paise);
    }
  }

  for (const settlement of settlements) {
    const sender = byUser.get(settlement.from_user_id);
    const receiver = byUser.get(settlement.to_user_id);
    const amount = Number(settlement.amount_paise);
    if (sender) {
      sender.settledSentPaise += amount;
    }
    if (receiver) {
      receiver.settledReceivedPaise += amount;
    }
  }

  const balances = Array.from(byUser.values()).map((entry) => ({
    ...entry,
    netPaise:
      entry.paidPaise -
      entry.owedPaise +
      entry.settledSentPaise -
      entry.settledReceivedPaise,
  }));

  balances.sort((a, b) => {
    if (b.netPaise !== a.netPaise) {
      return b.netPaise - a.netPaise;
    }
    return a.userId - b.userId;
  });

  return balances;
}

function pickLargest(entries) {
  let bestIdx = 0;
  for (let i = 1; i < entries.length; i += 1) {
    const current = entries[i];
    const best = entries[bestIdx];
    if (
      current.remaining > best.remaining ||
      (current.remaining === best.remaining && current.userId < best.userId)
    ) {
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * Generates a minimized Settle-Up transfer plan using a greedy largest-debtor to
 * largest-creditor matching algorithm (at most N - 1 transfers for N members).
 */
function computeSettleUpPlan(balances) {
  const creditors = balances
    .filter((b) => b.netPaise > 0)
    .map((b) => ({ userId: b.userId, name: b.name, remaining: b.netPaise }));

  const debtors = balances
    .filter((b) => b.netPaise < 0)
    .map((b) => ({ userId: b.userId, name: b.name, remaining: -b.netPaise }));

  const transfers = [];

  while (creditors.length > 0 && debtors.length > 0) {
    const credIdx = pickLargest(creditors);
    const debtIdx = pickLargest(debtors);
    const creditor = creditors[credIdx];
    const debtor = debtors[debtIdx];

    const amountPaise = Math.min(creditor.remaining, debtor.remaining);
    transfers.push({
      fromUserId: debtor.userId,
      fromName: debtor.name,
      toUserId: creditor.userId,
      toName: creditor.name,
      amountPaise,
    });

    creditor.remaining -= amountPaise;
    debtor.remaining -= amountPaise;

    if (creditor.remaining === 0) {
      creditors.splice(credIdx, 1);
    }
    if (debtor.remaining === 0) {
      debtors.splice(debtIdx, 1);
    }
  }

  return transfers;
}

/**
 * Counts how many un-simplified pairwise debts exist before running Settle-Up.
 */
function countPairwiseDebts({ expenses = [], splits = [], settlements = [] }) {
  const payerByExpense = new Map(expenses.map((e) => [e.id, e.paid_by]));
  const netEdge = new Map();

  function addDirected(fromId, toId, amount) {
    if (fromId === toId || amount === 0) return;
    const low = Math.min(fromId, toId);
    const high = Math.max(fromId, toId);
    const key = `${low}:${high}`;
    const sign = fromId === low ? 1 : -1;
    netEdge.set(key, (netEdge.get(key) || 0) + sign * amount);
  }

  for (const split of splits) {
    const payerId = payerByExpense.get(split.expense_id);
    if (payerId) {
      addDirected(split.user_id, payerId, Number(split.amount_paise));
    }
  }

  for (const settlement of settlements) {
    addDirected(
      settlement.to_user_id,
      settlement.from_user_id,
      Number(settlement.amount_paise)
    );
  }

  let count = 0;
  for (const value of netEdge.values()) {
    if (value !== 0) {
      count += 1;
    }
  }
  return count;
}

module.exports = {
  computeMemberBalances,
  computeSettleUpPlan,
  countPairwiseDebts,
};

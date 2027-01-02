/**
 * Computes net balance (in integer paise) for every member of a group.
 *
 * Formula per user:
 *   net = total_paid - total_owed + settlements_sent - settlements_received
 *
 * Positive net_paise => user should receive money.
 * Negative net_paise => user owes money.
 * The sum of net_paise across all members is always 0.
 */
export function computeBalances(members, expenses, settlements = []) {
  const netByUser = new Map();

  for (const member of members) {
    netByUser.set(member.id, 0);
  }

  for (const expense of expenses) {
    if (expense.is_deleted) continue;

    if (netByUser.has(expense.paid_by)) {
      netByUser.set(
        expense.paid_by,
        netByUser.get(expense.paid_by) + Number(expense.amount_paise)
      );
    }

    for (const split of expense.splits || []) {
      if (netByUser.has(split.user_id)) {
        netByUser.set(
          split.user_id,
          netByUser.get(split.user_id) - Number(split.owed_paise)
        );
      }
    }
  }

  for (const settlement of settlements) {
    if (settlement.is_deleted) continue;

    const amount = Number(settlement.amount_paise);
    if (netByUser.has(settlement.from_user)) {
      netByUser.set(settlement.from_user, netByUser.get(settlement.from_user) + amount);
    }
    if (netByUser.has(settlement.to_user)) {
      netByUser.set(settlement.to_user, netByUser.get(settlement.to_user) - amount);
    }
  }

  return members.map((member) => ({
    user_id: member.id,
    name: member.name,
    email: member.email,
    net_paise: netByUser.get(member.id) ?? 0,
  }));
}

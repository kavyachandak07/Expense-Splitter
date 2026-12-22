const prisma = require("../config/db");
const { computeBalances } = require("./split.service");

async function loadLedger(groupId, members) {
  const [expenses, settlements] = await Promise.all([
    prisma.expense.findMany({
      where: { groupId },
      select: { paidById: true, amount: true, category: true, description: true, splits: { select: { memberId: true, amount: true } } },
    }),
  prisma.settlement.findMany({ where: { groupId, status: "CONFIRMED" }, select: { fromMemberId: true, toMemberId: true, amount: true } }),  ]);
  return { expenses, settlements, balances: computeBalances(members, expenses, settlements) };
}

module.exports = { loadLedger };

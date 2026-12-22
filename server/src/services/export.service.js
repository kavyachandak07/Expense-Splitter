const prisma = require("../config/db");
const { badRequest } = require("../utils/HttpError");
const { loadGroupForMember } = require("./groupAccess");
const { loadLedger } = require("./ledger.service");
const { formatPaise } = require("../utils/money");
const { toCsv, safeFileName } = require("../utils/csv");

const day = (d) => new Date(d).toISOString().slice(0, 10);

async function expensesCsv(group) {
  const expenses = await prisma.expense.findMany({
    where: { groupId: group.id },
    orderBy: [{ expenseDate: "asc" }, { createdAt: "asc" }],
    select: {
      expenseDate: true, description: true, category: true, amount: true, splitType: true, note: true, paidById: true,
      splits: { select: { memberId: true, amount: true } },
    },
  });
  const nameOf = new Map(group.members.map((m) => [m.id, m.name]));
  const head = ["Date", "Description", "Category", "Paid by", "Total (INR)", "Split type", "Note", ...group.members.map((m) => `${m.name} share (INR)`)];
  const rows = expenses.map((e) => {
    const share = new Map(e.splits.map((s) => [s.memberId, s.amount]));
    return [
      day(e.expenseDate), e.description, e.category, nameOf.get(e.paidById), formatPaise(e.amount), e.splitType, e.note,
      ...group.members.map((m) => (share.has(m.id) ? formatPaise(share.get(m.id)) : "0.00")),
    ];
  });
  return toCsv([head, ...rows]);
}

async function settlementsCsv(group) {
  const list = await prisma.settlement.findMany({
    where: { groupId: group.id },
    orderBy: [{ settledAt: "asc" }, { createdAt: "asc" }],
    select: { settledAt: true, fromMemberId: true, toMemberId: true, amount: true, note: true },
  });
  const nameOf = new Map(group.members.map((m) => [m.id, m.name]));
  return toCsv([
    ["Date", "From", "To", "Amount (INR)", "Note"],
    ...list.map((s) => [day(s.settledAt), nameOf.get(s.fromMemberId), nameOf.get(s.toMemberId), formatPaise(s.amount), s.note]),
  ]);
}

async function balancesCsv(group) {
  const { balances } = await loadLedger(group.id, group.members);
  return toCsv([
    ["Member", "Paid (INR)", "Share owed (INR)", "Payments sent (INR)", "Payments received (INR)", "Net (INR)"],
    ...balances.map((b) => [b.name, formatPaise(b.paid), formatPaise(b.owed), formatPaise(b.sent), formatPaise(b.received), formatPaise(b.net)]),
  ]);
}

const BUILDERS = { expenses: expensesCsv, settlements: settlementsCsv, balances: balancesCsv };
const TYPES = Object.keys(BUILDERS);

async function exportCsv(userId, groupId, type) {
  const { group } = await loadGroupForMember(groupId, userId);
  if (!BUILDERS[type]) throw badRequest(`type must be one of: ${TYPES.join(", ")}`);
  const csv = await BUILDERS[type](group);
  return { csv, filename: `${safeFileName(group.name)}-${type}-${day(new Date())}.csv` };
}

module.exports = { exportCsv, TYPES };
const prisma = require("../config/db");
const { badRequest, forbidden, notFound } = require("../utils/HttpError");
const { computeSplits } = require("./split.service");
const { loadGroupForMember } = require("./groupAccess");
const { loadLedger } = require("./ledger.service");

const EXPENSE_INCLUDE = {
  paidBy: { select: { id: true, name: true } },
  splits: { select: { memberId: true, amount: true, member: { select: { name: true } } } },
};

function present(expense, ctx) {
  const canModify = expense.createdByUserId === ctx.userId || ctx.group.ownerId === ctx.userId;
  return {
    id: expense.id,
    description: expense.description,
    amount: expense.amount,
    splitType: expense.splitType,
    category: expense.category,
    note: expense.note,
    expenseDate: expense.expenseDate,
    createdAt: expense.createdAt,
    updatedAt: expense.updatedAt,
    paidBy: expense.paidBy,
    splits: expense.splits.map((s) => ({ memberId: s.memberId, name: s.member.name, amount: s.amount })),
    canModify,
  };
}

function nameSplits(splits, group) {
  const names = new Map(group.members.map((m) => [m.id, m.name]));
  return splits.map((s) => ({ memberId: s.memberId, name: names.get(s.memberId), amount: s.amount }));
}

async function createExpense(userId, groupId, input) {
  const { group, me, memberIds } = await loadGroupForMember(groupId, userId);
  const paidById = input.paidById || me.id;
  if (!memberIds.has(paidById)) throw badRequest("paidById must be a member of this group");

  const splits = computeSplits(input, memberIds);

  const expense = await prisma.expense.create({
    data: {
      description: input.description,
      amount: input.amount,
      splitType: input.splitType,
      category: input.category,
      note: input.note,
      expenseDate: input.expenseDate,
      createdByUserId: userId,
      groupId,
      paidById,
      splits: { create: splits },
    },
    include: EXPENSE_INCLUDE,
  });
  return present(expense, { userId, group });
}

async function previewSplit(userId, groupId, input) {
  const { group, me, memberIds } = await loadGroupForMember(groupId, userId);
  const paidById = input.paidById || me.id;
  if (!memberIds.has(paidById)) throw badRequest("paidById must be a member of this group");
  const splits = computeSplits(input, memberIds);
  return { amount: input.amount, splitType: input.splitType, paidById, splits: nameSplits(splits, group) };
}

const ORDER = {
  date_desc: [{ expenseDate: "desc" }, { createdAt: "desc" }],
  date_asc: [{ expenseDate: "asc" }, { createdAt: "asc" }],
  amount_desc: [{ amount: "desc" }],
  amount_asc: [{ amount: "asc" }],
};

function parseSearchDayRange(text) {
  let y, m, d;
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  if (match) {
    [, y, m, d] = match.map(Number);
  } else {
    match = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(text);
    if (match) {
      [, d, m, y] = match.map(Number);
    }
  }
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const start = new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
  if (start.getUTCFullYear() !== y || start.getUTCMonth() !== m - 1 || start.getUTCDate() !== d) return null;
  const end = new Date(Date.UTC(y, m - 1, d, 23, 59, 59, 999));
  return { gte: start, lte: end };
}

async function buildSearchFilter(groupId, rawSearch) {
  const or = [{ description: { contains: rawSearch, mode: "insensitive" } }];
  const range = parseSearchDayRange(rawSearch);
  if (range) {
    or.push({ expenseDate: range });
  } else if (/^\d{1,2}$/.test(rawSearch)) {
    const day = Number(rawSearch);
    if (day >= 1 && day <= 31) {
      const rows = await prisma.$queryRaw`
        SELECT "id" FROM "Expense"
        WHERE "groupId" = ${groupId} AND EXTRACT(DAY FROM "expenseDate") = ${day}
      `;
      if (rows.length > 0) or.push({ id: { in: rows.map((r) => r.id) } });
    }
  }
  return { OR: or };
}

async function listExpenses(userId, groupId, q) {
  const { group } = await loadGroupForMember(groupId, userId);

  const where = { groupId };
  const and = [];
  if (q.category) where.category = q.category;
  if (q.paidById) where.paidById = q.paidById;
  if (q.search) and.push(await buildSearchFilter(groupId, q.search));
  if (q.memberId) and.push({ OR: [{ paidById: q.memberId }, { splits: { some: { memberId: q.memberId } } }] });
  if (and.length > 0) where.AND = and;
  if (q.from || q.to) where.expenseDate = { ...(q.from && { gte: q.from }), ...(q.to && { lte: q.to }) };

  const [rows, total] = await Promise.all([
    prisma.expense.findMany({
      where,
      include: EXPENSE_INCLUDE,
      orderBy: ORDER[q.sort],
      skip: (q.page - 1) * q.limit,
      take: q.limit,
    }),
    prisma.expense.count({ where }),
  ]);

  return {
    expenses: rows.map((e) => present(e, { userId, group })),
    page: q.page,
    limit: q.limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / q.limit)),
  };
}

async function findExpense(groupId, expenseId) {
  const expense = await prisma.expense.findFirst({ where: { id: expenseId, groupId }, include: EXPENSE_INCLUDE });
  if (!expense) throw notFound("Expense not found");
  return expense;
}

async function getExpense(userId, groupId, expenseId) {
  const { group } = await loadGroupForMember(groupId, userId);
  return present(await findExpense(groupId, expenseId), { userId, group });
}

function assertCanModify(expense, group, userId) {
  if (expense.createdByUserId !== userId && group.ownerId !== userId) {
    throw forbidden("Only the person who added this expense or the group owner can change it");
  }
}

async function updateExpense(userId, groupId, expenseId, changes) {
  const { group, memberIds } = await loadGroupForMember(groupId, userId);
  const existing = await findExpense(groupId, expenseId);
  assertCanModify(existing, group, userId);

  const data = {};
  for (const key of ["description", "category", "note", "expenseDate"]) {
    if (changes[key] !== undefined) data[key] = changes[key];
  }
  if (changes.paidById !== undefined) {
    if (!memberIds.has(changes.paidById)) throw badRequest("paidById must be a member of this group");
    data.paidById = changes.paidById;
  }

  const touchesMoney = ["amount", "splitType", "memberIds", "splits"].some((k) => changes[k] !== undefined);
  if (touchesMoney) {
    const splitType = changes.splitType ?? existing.splitType;
    const amount = changes.amount ?? existing.amount;
    const input = { splitType, amount };
    if (splitType === "EQUAL") {
      input.memberIds = changes.memberIds ?? existing.splits.map((s) => s.memberId);
    } else {
      if (!changes.splits) throw badRequest("Send splits when changing the amount or switching to EXACT / PERCENTAGE");
      input.splits = changes.splits;
    }
    const splits = computeSplits(input, memberIds);
    data.amount = amount;
    data.splitType = splitType;
    data.splits = { deleteMany: {}, create: splits };
  }

  const updated = await prisma.expense.update({ where: { id: expenseId }, data, include: EXPENSE_INCLUDE });
  return present(updated, { userId, group });
}

async function deleteExpense(userId, groupId, expenseId) {
  const { group } = await loadGroupForMember(groupId, userId);
  const existing = await findExpense(groupId, expenseId);
  assertCanModify(existing, group, userId);
  await prisma.$transaction([
    prisma.expenseSplit.deleteMany({ where: { expenseId } }),
    prisma.expense.delete({ where: { id: expenseId } }),
  ]);
}

async function getBalances(userId, groupId) {
  const { group, me } = await loadGroupForMember(groupId, userId);
  const { expenses, settlements, balances } = await loadLedger(groupId, group.members);
  return {
    groupId,
    totalSpent: expenses.reduce((s, e) => s + e.amount, 0),
    totalSettled: settlements.reduce((s, x) => s + x.amount, 0),
    members: balances,
    me: balances.find((m) => m.memberId === me.id),
  };
}

async function getSummary(userId, groupId) {
  const { group } = await loadGroupForMember(groupId, userId);
  const { expenses, settlements, balances } = await loadLedger(groupId, group.members);

  const byCategory = {};
  let biggest = null;
  for (const e of expenses) {
    byCategory[e.category] = (byCategory[e.category] || 0) + e.amount;
    if (!biggest || e.amount > biggest.amount) biggest = { description: e.description, amount: e.amount };
  }
  const totalSpent = expenses.reduce((s, e) => s + e.amount, 0);
  return {
    groupId,
    expenseCount: expenses.length,
    totalSpent,
    totalSettled: settlements.reduce((s, x) => s + x.amount, 0),
    averageExpense: expenses.length ? Math.round(totalSpent / expenses.length) : 0,
    biggestExpense: biggest,
    byCategory: Object.entries(byCategory)
      .map(([category, amount]) => ({ category, amount }))
      .sort((a, b) => b.amount - a.amount),
    perMember: balances,
  };
}

module.exports = {
  createExpense, previewSplit, listExpenses, getExpense, updateExpense, deleteExpense, getBalances, getSummary,
};

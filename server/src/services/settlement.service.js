const prisma = require("../config/db");
const { badRequest, conflict, forbidden, notFound } = require("../utils/HttpError");
const { assertTotal, simplifyDebts, pairwiseDebts } = require("./split.service");
const { loadGroupForMember } = require("./groupAccess");
const { loadLedger } = require("./ledger.service");

const INCLUDE = {
  fromMember: { select: { id: true, name: true, userId: true } },
  toMember: { select: { id: true, name: true, userId: true } },
};

function present(s, ctx) {
  const isReceiver = Boolean(s.toMember.userId) && s.toMember.userId === ctx.userId;
  const isPayer = Boolean(s.fromMember.userId) && s.fromMember.userId === ctx.userId;
  const pending = s.status === "PENDING";
  const isOwner = ctx.group.ownerId === ctx.userId;
  return {
    id: s.id,
    from: { id: s.fromMember.id, name: s.fromMember.name },
    to: { id: s.toMember.id, name: s.toMember.name },
    amount: s.amount,
    note: s.note,
    utr: s.utr || null,
    status: s.status,
    rejectReason: s.rejectReason || null,
    settledAt: s.settledAt,
    createdAt: s.createdAt,
    confirmedAt: s.confirmedAt || null,
    canConfirm: pending && isReceiver,
    canCancel: pending && (isPayer || s.createdByUserId === ctx.userId),

    canModify: s.status === "CONFIRMED" ? isReceiver || isOwner : s.createdByUserId === ctx.userId || isOwner,
  };
}

const nameOf = (group) => {
  const names = new Map(group.members.map((m) => [m.id, m.name]));
  return (id) => names.get(id);
};

async function getSettlePlan(userId, groupId) {
  const { group, me } = await loadGroupForMember(groupId, userId);
  const { expenses, settlements, balances } = await loadLedger(groupId, group.members);
  const name = nameOf(group);

  const transfers = simplifyDebts(balances).map((t) => ({
    fromMemberId: t.fromMemberId,
    fromName: name(t.fromMemberId),
    toMemberId: t.toMemberId,
    toName: name(t.toMemberId),
    amount: t.amount,
  }));

  const pendingRows = await prisma.settlement.findMany({ where: { groupId, status: "PENDING" }, include: INCLUDE, orderBy: { createdAt: "asc" } });

  return {
    groupId,
    allSettled: transfers.length === 0,
    beforeCount: pairwiseDebts(expenses, settlements).length,
    afterCount: transfers.length,
    transfers,
    mine: transfers.filter((t) => t.fromMemberId === me.id || t.toMemberId === me.id),
    pending: pendingRows.map((s) => present(s, { userId, group })),
  };
}

async function getPairwise(userId, groupId) {
  const { group } = await loadGroupForMember(groupId, userId);
  const { expenses, settlements } = await loadLedger(groupId, group.members);
  const name = nameOf(group);
  return {
    groupId,
    debts: pairwiseDebts(expenses, settlements).map((d) => ({
      fromMemberId: d.from, fromName: name(d.from), toMemberId: d.to, toName: name(d.to), amount: d.amount,
    })),
  };
}

async function recordSettlement(userId, groupId, input) {
  const { group, me, memberIds } = await loadGroupForMember(groupId, userId);
  const fromId = input.fromMemberId || me.id;
  const toId = input.toMemberId;

  if (!memberIds.has(fromId) || !memberIds.has(toId)) throw badRequest("Both people must be members of this group");
  if (fromId === toId) throw badRequest("A payment needs two different people");
  assertTotal(input.amount);

  if (me.id !== fromId && me.id !== toId && group.ownerId !== userId) {
    throw forbidden("You can only record payments you made or received (or as the group owner)");
  }

  const toMember = group.members.find((m) => m.id === toId);

  const autoConfirm = toMember.userId === userId || !toMember.userId;

  if (!autoConfirm) {
    const waiting = await prisma.settlement.findFirst({ where: { groupId, fromMemberId: fromId, toMemberId: toId, status: "PENDING" } });
    if (waiting) throw conflict(`A payment to ${toMember.name} is already waiting for confirmation`);
  }
  if (input.utr) {
    const used = await prisma.settlement.findFirst({ where: { groupId, utr: input.utr, status: { in: ["PENDING", "CONFIRMED"] } } });
    if (used) throw conflict("This UPI transaction id was already used for another payment");
  }

  const s = await prisma.settlement.create({
    data: {
      groupId, fromMemberId: fromId, toMemberId: toId, amount: input.amount,
      note: input.note, utr: input.utr || null, settledAt: input.settledAt, createdByUserId: userId,
      status: autoConfirm ? "CONFIRMED" : "PENDING",
      confirmedAt: autoConfirm ? new Date() : null,
      confirmedByUserId: autoConfirm ? userId : null,
    },
    include: INCLUDE,
  });
  return present(s, { userId, group });
}

async function loadForAction(userId, groupId, settlementId) {
  const { group } = await loadGroupForMember(groupId, userId);
  const s = await prisma.settlement.findFirst({ where: { id: settlementId, groupId }, include: INCLUDE });
  if (!s) throw notFound("Payment not found");
  return { group, s };
}

const assertPending = (s) => {
  if (s.status !== "PENDING") throw conflict(`This payment is already ${s.status.toLowerCase()}`);
};

async function confirmSettlement(userId, groupId, settlementId) {
  const { group, s } = await loadForAction(userId, groupId, settlementId);
  assertPending(s);
  if (s.toMember.userId !== userId) throw forbidden(`Only ${s.toMember.name} can confirm that the money arrived`);
  const updated = await prisma.settlement.update({
    where: { id: s.id },
    data: { status: "CONFIRMED", confirmedAt: new Date(), confirmedByUserId: userId, rejectReason: null },
    include: INCLUDE,
  });
  return present(updated, { userId, group });
}

async function rejectSettlement(userId, groupId, settlementId, reason) {
  const { group, s } = await loadForAction(userId, groupId, settlementId);
  assertPending(s);
  if (s.toMember.userId !== userId) throw forbidden(`Only ${s.toMember.name} can say the money did not arrive`);
  const updated = await prisma.settlement.update({
    where: { id: s.id },
    data: { status: "REJECTED", rejectReason: reason || null, confirmedAt: new Date(), confirmedByUserId: userId },
    include: INCLUDE,
  });
  return present(updated, { userId, group });
}

async function cancelSettlement(userId, groupId, settlementId) {
  const { group, s } = await loadForAction(userId, groupId, settlementId);
  assertPending(s);
  if (s.fromMember.userId !== userId && s.createdByUserId !== userId) throw forbidden("Only the person who marked this as paid can cancel it");
  const updated = await prisma.settlement.update({ where: { id: s.id }, data: { status: "CANCELLED" }, include: INCLUDE });
  return present(updated, { userId, group });
}

async function listSettlements(userId, groupId, q) {
  const { group } = await loadGroupForMember(groupId, userId);
  const where = { groupId };
  if (q.memberId) where.OR = [{ fromMemberId: q.memberId }, { toMemberId: q.memberId }];
  if (q.status) where.status = q.status;

  const [rows, total] = await Promise.all([
    prisma.settlement.findMany({
      where, include: INCLUDE, orderBy: [{ settledAt: "desc" }, { createdAt: "desc" }],
      skip: (q.page - 1) * q.limit, take: q.limit,
    }),
    prisma.settlement.count({ where }),
  ]);
  return {
    settlements: rows.map((s) => present(s, { userId, group })),
    page: q.page, limit: q.limit, total, totalPages: Math.max(1, Math.ceil(total / q.limit)),
  };
}

async function deleteSettlement(userId, groupId, settlementId) {
  const { group, s } = await loadForAction(userId, groupId, settlementId);
  if (!present(s, { userId, group }).canModify) {
    throw forbidden(
      s.status === "CONFIRMED"
        ? "Only the person who received the money or the group owner can undo a confirmed payment"
        : "Only the person who recorded this payment or the group owner can remove it"
    );
  }
  await prisma.settlement.delete({ where: { id: settlementId } });
}

module.exports = {
  getSettlePlan, getPairwise, recordSettlement, listSettlements, deleteSettlement,
  confirmSettlement, rejectSettlement, cancelSettlement,
};
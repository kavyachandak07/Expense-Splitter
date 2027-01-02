const prisma = require("../config/db");
const { loadGroupForMember } = require("./groupAccess");
const { getSettlePlan } = require("./settlement.service");
const { buildUpiLink } = require("../utils/upi");
const { conflict } = require("../utils/HttpError");

async function getMyUpi(userId) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { upiId: true } });
  return { upiId: u?.upiId ?? null };
}

async function setMyUpi(userId, upiId) {
  const taken = await prisma.user.findFirst({ where: { upiId, NOT: { id: userId } }, select: { id: true } });
  if (taken) throw conflict("This UPI id is already used by another account");
  try {
    await prisma.user.update({ where: { id: userId }, data: { upiId } });
  } catch (e) {
    if (e.code === "P2002") throw conflict("This UPI id is already used by another account");
    throw e;
  }
  return { upiId };
}

async function clearMyUpi(userId) {
  await prisma.user.update({ where: { id: userId }, data: { upiId: null } });
}

async function getUpiLinks(userId, groupId) {
  const { group, me } = await loadGroupForMember(groupId, userId);
  const plan = await getSettlePlan(userId, groupId);
  const toPay = plan.transfers.filter((t) => t.fromMemberId === me.id);

  const userIdOf = new Map(group.members.map((m) => [m.id, m.userId]));
  const ids = [...new Set(toPay.map((t) => userIdOf.get(t.toMemberId)).filter(Boolean))];
  const users = ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, upiId: true } }) : [];
  const upiOf = new Map(users.map((u) => [u.id, u.upiId]));

  return {
    groupId,
    payments: toPay.map((t) => {
      const upiId = upiOf.get(userIdOf.get(t.toMemberId)) || null;
      return {
        toMemberId: t.toMemberId,
        toName: t.toName,
        amount: t.amount,
        hasUpi: Boolean(upiId),
        upiId,
        link: upiId ? buildUpiLink({ upiId, payeeName: t.toName, amountPaise: t.amount, note: `${group.name} - Expense Splitter` }) : null,
      };
    }),
  };
}

module.exports = { getMyUpi, setMyUpi, clearMyUpi, getUpiLinks };
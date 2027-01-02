const prisma = require("../config/db");
const { HttpError, notFound } = require("../utils/HttpError");

const NAME_CHANGE_DAYS = 7;
const WINDOW_MS = NAME_CHANGE_DAYS * 24 * 60 * 60 * 1000;

const nextChange = (changedAt) => (changedAt ? new Date(changedAt.getTime() + WINDOW_MS) : null);

async function getNameStatus(userId, now = new Date()) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { name: true, nameChangedAt: true } });
  if (!u) throw notFound("User not found");
  const next = nextChange(u.nameChangedAt);
  const canChange = !next || next <= now;
  return { name: u.name, canChange, nextChangeAt: canChange ? null : next.toISOString() };
}

async function changeMyName(userId, name, now = new Date()) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { name: true, nameChangedAt: true } });
  if (!u) throw notFound("User not found");

  if (u.name === name) return { name, canChange: !nextChange(u.nameChangedAt) || nextChange(u.nameChangedAt) <= now, nextChangeAt: null, unchanged: true };

  const cutoff = new Date(now.getTime() - WINDOW_MS);

  const claimed = await prisma.user.updateMany({
    where: { id: userId, OR: [{ nameChangedAt: null }, { nameChangedAt: { lte: cutoff } }] },
    data: { name, nameChangedAt: now },
  });
  if (claimed.count === 0) {
    const next = nextChange(u.nameChangedAt);
    const when = next.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
    throw new HttpError(429, `You can change your name once a week. Try again on ${when}.`, { nextChangeAt: next.toISOString() });
  }

  await prisma.member.updateMany({ where: { userId }, data: { name } });

  return { name, canChange: false, nextChangeAt: new Date(now.getTime() + WINDOW_MS).toISOString() };
}

module.exports = { getNameStatus, changeMyName, NAME_CHANGE_DAYS };
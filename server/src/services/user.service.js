const bcrypt = require("bcryptjs");
const prisma = require("../config/db");
const tokenService = require("./token.service");
const { unauthorized, conflict } = require("../utils/HttpError");

const BCRYPT_ROUNDS = 12;

async function checkCurrentPassword(userId, password) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) throw unauthorized("Password is incorrect");
  return user;
}

function getProfile(userId) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true, createdAt: true },
  });
}

async function updateProfile(userId, { name }) {
  const [user] = await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { name }, select: { id: true, name: true, email: true } }),
    prisma.member.updateMany({ where: { userId }, data: { name } }),
  ]);
  return user;
}

async function changePassword(userId, userAgent, { currentPassword, newPassword }) {
  const user = await checkCurrentPassword(userId, currentPassword);

  await prisma.user.update({
    where: { id: userId },
    data: { passwordHash: await bcrypt.hash(newPassword, BCRYPT_ROUNDS) },
  });

  await tokenService.revokeAllSessions(userId); 
  return tokenService.createSession(user, userAgent); 
}

async function deleteAccount(userId, password) {
  await checkCurrentPassword(userId, password);

  const owned = await prisma.group.count({ where: { ownerId: userId } });
  if (owned > 0) throw conflict("You still own groups. Delete them or transfer ownership first.");

  await prisma.user.delete({ where: { id: userId } });
}

module.exports = { getProfile, updateProfile, changePassword, deleteAccount };
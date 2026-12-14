const prisma = require("../config/db");
const { clientUrl } = require("../config/env");
const { generateInviteToken, hashToken } = require("../utils/crypto");
const { notFound, badRequest, conflict } = require("../utils/HttpError");
const groupService = require("./group.service");
const { sendInviteEmail } = require("./mail.service");

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

async function inviteByEmail(inviter, groupId, email) {
  if (email === inviter.email) throw badRequest("You are already in this group");

  const group = await groupService.requireOwner(inviter.id, groupId);

  const existing = await prisma.user.findFirst({
    where: { email, emailVerified: true },
    select: { id: true },
  });
  if (existing) {
    const already = await prisma.member.findFirst({ where: { groupId, userId: existing.id } });
    if (already) throw conflict("This person is already in the group");
  }

  const token = generateInviteToken();
  const data = {
    invitedById: inviter.id,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + INVITE_TTL_MS),
  };

  await prisma.groupInvite.upsert({
    where: { groupId_email: { groupId, email } },
    create: { groupId, email, ...data },
    update: data, 
  });

  await sendInviteEmail({
    to: email,
    inviterName: inviter.name,
    groupName: group.name,
    link: `${clientUrl}/invite/${token}`,
  });

  return { status: "invited", email, alreadyRegistered: Boolean(existing) };
}

async function listInvites(userId, groupId) {
  await groupService.requireOwner(userId, groupId);
  return prisma.groupInvite.findMany({
    where: { groupId, expiresAt: { gt: new Date() } },
    select: { id: true, email: true, expiresAt: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
}

async function cancelInvite(userId, groupId, inviteId) {
  await groupService.requireOwner(userId, groupId);
  const { count } = await prisma.groupInvite.deleteMany({ where: { id: inviteId, groupId } });
  if (count === 0) throw notFound("Invite not found");
}


async function previewInvite(token) {
  const invite = await prisma.groupInvite.findUnique({
    where: { tokenHash: hashToken(token) },
    include: {
      group: { select: { name: true } },
      invitedBy: { select: { name: true } },
    },
  });

  if (!invite || invite.expiresAt < new Date()) {
    throw notFound("This invite link is invalid or has expired");
  }

  const registered = await prisma.user.findFirst({
    where: { email: invite.email, emailVerified: true },
    select: { id: true },
  });

  return {
    email: invite.email,
    groupName: invite.group.name,
    invitedBy: invite.invitedBy.name,
    alreadyRegistered: Boolean(registered), 
  };
}


function listMyInvites(user) {
  return prisma.groupInvite.findMany({
    where: { email: user.email, expiresAt: { gt: new Date() } },
    select: {
      id: true,
      createdAt: true,
      expiresAt: true,
      invitedBy: { select: { name: true } },
      group: { select: { name: true, description: true, _count: { select: { members: true } } } },
    },
    orderBy: { createdAt: "desc" },
  });
}

async function findMyInvite(user, inviteId) {
  const invite = await prisma.groupInvite.findFirst({
    where: { id: inviteId, email: user.email, expiresAt: { gt: new Date() } },
  });
  if (!invite) throw notFound("Invite not found or expired");
  return invite;
}

async function acceptInvite(user, inviteId) {
  const invite = await findMyInvite(user, inviteId);

  try {
    const member = await prisma.$transaction(async (tx) => {
      const created = await tx.member.create({
        data: { name: user.name, groupId: invite.groupId, userId: user.id },
      });
      await tx.groupInvite.deleteMany({ where: { id: invite.id } });
      return created;
    });
    return { groupId: invite.groupId, member };
  } catch (err) {
    if (err.code === "P2002") {
      await prisma.groupInvite.deleteMany({ where: { id: invite.id } });
      throw conflict("You are already in this group");
    }
    throw err;
  }
}

async function declineInvite(user, inviteId) {
  const invite = await findMyInvite(user, inviteId);
  await prisma.groupInvite.deleteMany({ where: { id: invite.id } });
}

module.exports = {
  inviteByEmail,
  listInvites,
  cancelInvite,
  previewInvite,
  listMyInvites,
  acceptInvite,
  declineInvite,
};
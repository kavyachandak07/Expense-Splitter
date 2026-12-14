const prisma = require("../config/db");
const { notFound, badRequest, forbidden, conflict } = require("../utils/HttpError");

async function findGroupForUser(userId, groupId, include) {
  const group = await prisma.group.findFirst({
    where: { id: groupId, members: { some: { userId } } },
    include,
  });
  if (!group) throw notFound("Group not found");
  return group;
}

async function requireOwner(userId, groupId) {
  const group = await findGroupForUser(userId, groupId);
  if (group.ownerId !== userId) throw forbidden("Only the group owner can do this");
  return group;
}

async function findRegisteredUsers(emails) {
  const users = await prisma.user.findMany({
    where: { email: { in: emails }, emailVerified: true },
    select: { id: true, name: true, email: true },
  });

  const found = new Set(users.map((u) => u.email));
  const missing = emails.filter((email) => !found.has(email));
  if (missing.length) {
    throw badRequest(`Not registered yet: ${missing.join(", ")}. Ask them to sign up first.`);
  }
  return users;
}

async function assertNotInExpenses(groupId, memberId, message) {
  const used = await prisma.expense.count({
    where: { groupId, OR: [{ paidById: memberId }, { splits: { some: { memberId } } }] },
  });
  if (used > 0) throw conflict(message);
}

function listGroups(userId) {
  return prisma.group.findMany({
    where: { members: { some: { userId } } },
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { members: true, expenses: true } } },
  });
}

async function createGroup(user, { name, memberEmails }) {
  const others = await findRegisteredUsers(memberEmails.filter((email) => email !== user.email));

  return prisma.group.create({
    data: {
      name,
      ownerId: user.id,
      members: {
        create: [
          { name: user.name, userId: user.id }, // creator is always a member
          ...others.map((u) => ({ name: u.name, userId: u.id })),
        ],
      },
    },
    include: { members: true },
  });
}

function getGroup(userId, groupId) {
  return findGroupForUser(userId, groupId, {
    members: {
      orderBy: { createdAt: "asc" },
      include: { user: { select: { email: true } } },
    },
  });
}

async function addMember(userId, groupId, email) {
  await requireOwner(userId, groupId);
  const [person] = await findRegisteredUsers([email]);

  try {
    return await prisma.member.create({
      data: { name: person.name, groupId, userId: person.id },
    });
  } catch (err) {
    if (err.code === "P2002") throw conflict("This person is already in the group");
    throw err;
  }
}

async function removeMember(userId, groupId, memberId) {
  const group = await requireOwner(userId, groupId);

  const member = await prisma.member.findFirst({ where: { id: memberId, groupId } });
  if (!member) throw notFound("Member not found in this group");

  if (member.userId === group.ownerId) {
    throw badRequest("The group owner can't be removed. Delete the group instead.");
  }

  await assertNotInExpenses(groupId, memberId, "This member is part of existing expenses. Delete those expenses first.");

  await prisma.member.delete({ where: { id: memberId } });
}

async function deleteGroup(userId, groupId) {
  await requireOwner(userId, groupId);
  await prisma.group.delete({ where: { id: groupId } });
}

async function updateGroup(userId, groupId, data) {
  await requireOwner(userId, groupId);
  return prisma.group.update({ where: { id: groupId }, data });
}

async function leaveGroup(userId, groupId) {
  const group = await findGroupForUser(userId, groupId);
  if (group.ownerId === userId) {
    throw badRequest("The owner can't leave. Transfer ownership or delete the group.");
  }

  const member = await prisma.member.findFirst({ where: { groupId, userId } });
  await assertNotInExpenses(groupId, member.id, "You are part of existing expenses, so you can't leave yet.");
  await prisma.member.delete({ where: { id: member.id } });
}

async function transferOwnership(userId, groupId, memberId) {
  await requireOwner(userId, groupId);

  const member = await prisma.member.findFirst({ where: { id: memberId, groupId } });
  if (!member) throw notFound("Member not found in this group");
  if (!member.userId) throw badRequest("Ownership can only go to a registered member");
  if (member.userId === userId) throw badRequest("You already own this group");

  return prisma.group.update({ where: { id: groupId }, data: { ownerId: member.userId } });
}

module.exports = {
  findGroupForUser,
  requireOwner,
  listGroups,
  createGroup,
  getGroup,
  addMember,
  removeMember,
  updateGroup,
  leaveGroup,
  transferOwnership,
  deleteGroup,
};
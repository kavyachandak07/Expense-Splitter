const prisma = require("../config/db");
const { notFound } = require("../utils/HttpError");

async function loadGroupForMember(groupId, userId) {
  const group = await prisma.group.findFirst({
    where: { id: groupId, members: { some: { userId } } },
    select: { id: true, name: true, ownerId: true, members: { select: { id: true, name: true, userId: true } } },
  });
  if (!group) throw notFound("Group not found");
  const me = group.members.find((m) => m.userId === userId);
  return { group, me, memberIds: new Set(group.members.map((m) => m.id)) };
}

module.exports = { loadGroupForMember };

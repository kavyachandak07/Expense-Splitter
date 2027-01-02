const pick = (...values) => values.find((v) => v !== undefined && v !== null);

export const asList = (data, key) => (Array.isArray(data) ? data : Array.isArray(data?.[key]) ? data[key] : []);

export function normMember(m = {}) {
  return {
    id: m.id,
    name: pick(m.name, m.user?.name, "Member"),
    userId: pick(m.userId, m.user?.id, null),
    email: pick(m.email, m.user?.email, null),
  };
}

export function normGroup(raw, myUserId) {
  const g = raw?.group ?? raw ?? {};
  const members = (g.members || []).map(normMember);
  const ownerId = pick(g.ownerId, g.owner?.id, null);
  return {
    id: g.id,
    name: g.name || "Untitled group",
    description: g.description || "",
    ownerId,
    members,
    memberCount: pick(g.memberCount, g._count?.members, members.length),
    isOwner: Boolean(myUserId && ownerId && ownerId === myUserId),
    createdAt: g.createdAt || null,
  };
}

export function normGroupInvite(i = {}) {
  return { id: i.id, email: i.email, createdAt: i.createdAt || null, expiresAt: i.expiresAt || null };
}

export function normMyInvite(i = {}) {
  const by = i.invitedBy;
  return {
    id: i.id,
    groupId: pick(i.groupId, i.group?.id, null),
    groupName: pick(i.groupName, i.group?.name, "A group"),
    invitedBy: pick(i.invitedByName, typeof by === "string" ? by : null, by?.name, by?.email, null),
    createdAt: i.createdAt || null,
    expiresAt: i.expiresAt || null,
  };
}

export function normPreview(raw) {
  const p = raw?.invite ?? raw ?? {};
  const by = p.invitedBy;
  return {
    email: p.email || "",
    groupName: pick(p.groupName, p.group?.name, "a group"),
    invitedBy: pick(typeof by === "string" ? by : null, by?.name, p.invitedByName, null),
    alreadyRegistered: Boolean(p.alreadyRegistered),
  };
}
import { api } from "./http";
import { EMPTY_DESCRIPTION, GROUP_PATHS as P, transferBody } from "./contract";
import { asList, normGroup, normGroupInvite, normMyInvite, normPreview } from "./normalize";

export async function listGroups(myUserId) {
  return asList(await api(P.groups), "groups").map((g) => normGroup(g, myUserId));
}

export async function getGroup(id, myUserId) {
  return normGroup(await api(P.group(id)), myUserId);
}

export async function createGroup({ name, description }, myUserId) {
  const group = normGroup(await api(P.groups, { method: "POST", body: { name, memberEmails: [] } }), myUserId);

  if (description && group.id) await api(P.group(group.id), { method: "PATCH", body: { description } });
  return { ...group, description: description || group.description };
}

export function updateGroup(id, { name, description }) {
  const body = {};
  if (name !== undefined) body.name = name;
  if (description !== undefined) body.description = description === "" ? EMPTY_DESCRIPTION : description;
  return api(P.group(id), { method: "PATCH", body });
}

export const deleteGroup = (id) => api(P.group(id), { method: "DELETE" });
export const leaveGroup = (id) => api(P.leave(id), { method: "POST" });
export const removeMember = (id, memberId) => api(P.member(id, memberId), { method: "DELETE" });
export const transferOwnership = (id, member) => api(P.transfer(id), { method: "POST", body: transferBody(member) });

export async function listGroupInvites(id) {
  return asList(await api(P.groupInvites(id)), "invites").map(normGroupInvite);
}
export const sendInvite = (id, email) => api(P.groupInvites(id), { method: "POST", body: { email } });
export const cancelInvite = (id, inviteId) => api(P.groupInvite(id, inviteId), { method: "DELETE" });

export async function listMyInvites() {
  return asList(await api(P.myInvites), "invites").map(normMyInvite);
}
export const acceptInvite = (inviteId) => api(P.acceptInvite(inviteId), { method: "POST" });
export const declineInvite = (inviteId) => api(P.declineInvite(inviteId), { method: "POST" });

export async function previewInvite(token) {
  return normPreview(await api(P.previewInvite(token), { auth: false }));
}

export const invitesChanged = () => window.dispatchEvent(new Event("invites-changed"));
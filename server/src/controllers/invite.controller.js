const inviteService = require("../services/invite.service");
const { parseId } = require("../validators/group.validator");
const { validateInvite, validateToken } = require("../validators/invite.validator");

// ----- owner -----
async function create(req, res) {
  const groupId = parseId(req.params.id, "group id");
  const { email } = validateInvite(req.body);
  res.status(201).json(await inviteService.inviteByEmail(req.user, groupId, email));
}

async function list(req, res) {
  const groupId = parseId(req.params.id, "group id");
  res.json(await inviteService.listInvites(req.user.id, groupId));
}

async function cancel(req, res) {
  const groupId = parseId(req.params.id, "group id");
  const inviteId = parseId(req.params.inviteId, "invite id");
  await inviteService.cancelInvite(req.user.id, groupId, inviteId);
  res.json({ message: "Invite cancelled" });
}

// ----- public -----
async function preview(req, res) {
  res.json(await inviteService.previewInvite(validateToken(req.params.token)));
}

// ----- invitee inbox -----
async function inbox(req, res) {
  res.json(await inviteService.listMyInvites(req.user));
}

async function accept(req, res) {
  const inviteId = parseId(req.params.id, "invite id");
  res.json(await inviteService.acceptInvite(req.user, inviteId));
}

async function decline(req, res) {
  const inviteId = parseId(req.params.id, "invite id");
  await inviteService.declineInvite(req.user, inviteId);
  res.json({ message: "Invite declined" });
}

module.exports = { create, list, cancel, preview, inbox, accept, decline };
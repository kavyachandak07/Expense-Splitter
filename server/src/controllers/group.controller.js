const groupService = require("../services/group.service");
const { parseId, validateCreateGroup, validateAddMember, validateUpdateGroup,
  validateTransfer, } = require("../validators/group.validator");

async function list(req, res) {
  res.json(await groupService.listGroups(req.user.id));
}

async function create(req, res) {
  const data = validateCreateGroup(req.body);
  res.status(201).json(await groupService.createGroup(req.user, data));
}

async function getOne(req, res) {
  const groupId = parseId(req.params.id, "group id");
  res.json(await groupService.getGroup(req.user.id, groupId));
}

async function addMember(req, res) {
  const groupId = parseId(req.params.id, "group id");
  const { email } = validateAddMember(req.body);
  res.status(201).json(await groupService.addMember(req.user.id, groupId, email));
}

async function removeMember(req, res) {
  const groupId = parseId(req.params.id, "group id");
  const memberId = parseId(req.params.memberId, "member id");
  await groupService.removeMember(req.user.id, groupId, memberId);
  res.json({ message: "Member removed" });
}

async function remove(req, res) {
  const groupId = parseId(req.params.id, "group id");
  await groupService.deleteGroup(req.user.id, groupId);
  res.json({ message: "Group deleted" });
}

async function update(req, res) {
  const groupId = parseId(req.params.id, "group id");
  res.json(await groupService.updateGroup(req.user.id, groupId, validateUpdateGroup(req.body)));
}

async function leave(req, res) {
  const groupId = parseId(req.params.id, "group id");
  await groupService.leaveGroup(req.user.id, groupId);
  res.json({ message: "You left the group" });
}

async function transferOwnership(req, res) {
  const groupId = parseId(req.params.id, "group id");
  const { memberId } = validateTransfer(req.body);
  await groupService.transferOwnership(req.user.id, groupId, memberId);
  res.json({ message: "Ownership transferred" });
}

module.exports = { list, create, getOne, addMember, removeMember, update, leave, transferOwnership, remove };

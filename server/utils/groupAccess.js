const pool = require('../config/db');

function parsePositiveId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

async function groupExists(groupId, executor = pool) {
  const [rows] = await executor.execute(
    'SELECT id FROM `groups` WHERE id = ?',
    [groupId]
  );
  return rows.length > 0;
}

async function isGroupMember(groupId, userId, executor = pool) {
  const [rows] = await executor.execute(
    'SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?',
    [groupId, userId]
  );
  return rows.length > 0;
}

async function getGroupMemberIds(groupId, executor = pool) {
  const [rows] = await executor.execute(
    'SELECT user_id FROM group_members WHERE group_id = ?',
    [groupId]
  );
  return new Set(rows.map((r) => r.user_id));
}

async function verifyGroupAccess(groupId, userId, executor = pool) {
  if (!(await groupExists(groupId, executor))) {
    return { status: 404, error: 'Group not found' };
  }
  if (!(await isGroupMember(groupId, userId, executor))) {
    return { status: 403, error: 'You are not a member of this group' };
  }
  return null;
}

module.exports = {
  parsePositiveId,
  groupExists,
  isGroupMember,
  getGroupMemberIds,
  verifyGroupAccess,
};

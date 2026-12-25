const pool = require('../config/db');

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

module.exports = {
  groupExists,
  isGroupMember,
  getGroupMemberIds,
};

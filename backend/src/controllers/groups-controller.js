import { pool } from '../config/database.js';
import { ApiError } from '../utils/api-error.js';
import { validateEmail, validateId, validateName } from '../utils/validation.js';

export async function createGroup(request, response) {
  const name = validateName(request.body?.name, 'Group name');
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();
    const [result] = await connection.execute(
      'INSERT INTO `groups` (name, created_by_user_id) VALUES (?, ?)',
      [name, request.user.id],
    );
    const groupId = String(result.insertId);
    await connection.execute(
      'INSERT INTO `group_members` (group_id, user_id, role) VALUES (?, ?, \'admin\')',
      [groupId, request.user.id],
    );
    await connection.commit();
    return response.status(201).json({
      data: { id: groupId, name, role: 'admin', createdByUserId: request.user.id },
    });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function listGroups(request, response) {
  const [rows] = await pool.execute(
    `SELECT CAST(g.group_id AS CHAR) AS id, g.name, g.description,
            g.created_at AS createdAt, gm.role,
            (SELECT COUNT(*) FROM group_members member_count WHERE member_count.group_id = g.group_id) AS memberCount
       FROM \`groups\` g
       JOIN group_members gm ON gm.group_id = g.group_id
      WHERE gm.user_id = ?
      ORDER BY g.created_at DESC, g.group_id DESC`,
    [request.user.id],
  );
  return response.json({ data: rows });
}

export async function getGroup(request, response) {
  const groupId = validateId(request.params.groupId, 'Group ID');
  const [rows] = await pool.execute(
    `SELECT CAST(g.group_id AS CHAR) AS id, g.name, g.description,
            g.created_at AS createdAt, CAST(g.created_by_user_id AS CHAR) AS createdByUserId,
            gm.role,
            (SELECT COUNT(*) FROM group_members member_count WHERE member_count.group_id = g.group_id) AS memberCount
       FROM \`groups\` g
       JOIN group_members gm ON gm.group_id = g.group_id
      WHERE g.group_id = ? AND gm.user_id = ?
      LIMIT 1`,
    [groupId, request.user.id],
  );
  if (!rows[0]) throw new ApiError(404, 'GROUP_NOT_FOUND', 'Group was not found.');
  return response.json({ data: rows[0] });
}

export async function listGroupMembers(request, response) {
  const groupId = validateId(request.params.groupId, 'Group ID');
  const [rows] = await pool.execute(
    `SELECT CAST(u.user_id AS CHAR) AS id, u.full_name AS name, u.email,
            gm.role, gm.joined_at AS joinedAt
       FROM group_members gm
       JOIN users u ON u.user_id = gm.user_id
      WHERE gm.group_id = ? AND EXISTS (
        SELECT 1 FROM group_members access_check
         WHERE access_check.group_id = gm.group_id AND access_check.user_id = ?
      )
      ORDER BY gm.joined_at ASC, u.user_id ASC`,
    [groupId, request.user.id],
  );
  if (!rows.length) {
    const [membership] = await pool.execute(
      'SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ? LIMIT 1',
      [groupId, request.user.id],
    );
    if (!membership.length) throw new ApiError(404, 'GROUP_NOT_FOUND', 'Group was not found.');
  }
  return response.json({ data: rows });
}

export async function addGroupMember(request, response) {
  const groupId = validateId(request.params.groupId, 'Group ID');
  const email = validateEmail(request.body?.email);
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();
    const [memberships] = await connection.execute(
      'SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ? LIMIT 1',
      [groupId, request.user.id],
    );
    if (!memberships.length) {
      throw new ApiError(404, 'GROUP_NOT_FOUND', 'Group was not found.');
    }

    const [users] = await connection.execute(
      'SELECT CAST(user_id AS CHAR) AS id, full_name AS name, email FROM users WHERE email = ? LIMIT 1',
      [email],
    );
    if (!users[0]) {
      throw new ApiError(404, 'USER_NOT_FOUND', 'No account exists with that email.');
    }

    await connection.execute(
      'INSERT INTO group_members (group_id, user_id, role) VALUES (?, ?, \'member\')',
      [groupId, users[0].id],
    );
    await connection.commit();
    return response.status(201).json({ data: { ...users[0], role: 'member' } });
  } catch (error) {
    await connection.rollback();
    if (error.code === 'ER_DUP_ENTRY') {
      throw new ApiError(409, 'ALREADY_A_MEMBER', 'This user is already a member of the group.');
    }
    throw error;
  } finally {
    connection.release();
  }
}


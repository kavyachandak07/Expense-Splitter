const pool = require('../config/db');
const { groupExists, isGroupMember } = require('../utils/groupAccess');

async function getGroupMembers(executor, groupId) {
  const [members] = await executor.execute(
    `SELECT u.id, u.name, u.email, gm.joined_at
     FROM group_members gm
     JOIN users u ON u.id = gm.user_id
     WHERE gm.group_id = ?
     ORDER BY gm.joined_at ASC, u.id ASC`,
    [groupId]
  );
  return members;
}

/**
 * Creates a new group, adds the creator, and adds any optional registered member emails.
 */
async function createGroup(req, res, next) {
  const name = String(req.body?.name || '').trim();
  const rawEmails = Array.isArray(req.body?.memberEmails) ? req.body.memberEmails : [];
  const memberEmails = [...new Set(
    rawEmails
      .map((email) => String(email || '').trim().toLowerCase())
      .filter((email) => email && email !== req.user.email)
  )];

  if (!name) {
    return res.status(400).json({ error: 'Group name is required' });
  }
  if (name.length > 120) {
    return res.status(400).json({ error: 'Group name must be 120 characters or fewer' });
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [groupResult] = await connection.execute(
      'INSERT INTO `groups` (name, created_by) VALUES (?, ?)',
      [name, req.user.id]
    );
    const groupId = groupResult.insertId;

    await connection.execute(
      'INSERT INTO group_members (group_id, user_id) VALUES (?, ?)',
      [groupId, req.user.id]
    );

    if (memberEmails.length > 0) {
      const placeholders = memberEmails.map(() => '?').join(', ');
      const [foundUsers] = await connection.execute(
        `SELECT id, email FROM users WHERE email IN (${placeholders})`,
        memberEmails
      );

      const foundByEmail = new Set(foundUsers.map((u) => u.email));
      const missingEmails = memberEmails.filter((email) => !foundByEmail.has(email));

      if (missingEmails.length > 0) {
        await connection.rollback();
        return res.status(400).json({
          error: `Registered user(s) not found: ${missingEmails.join(', ')}`,
        });
      }

      for (const user of foundUsers) {
        await connection.execute(
          'INSERT INTO group_members (group_id, user_id) VALUES (?, ?)',
          [groupId, user.id]
        );
      }
    }

    const [groupRows] = await connection.execute(
      `SELECT g.id, g.name, g.created_by, u.name AS created_by_name, g.created_at
       FROM \`groups\` g
       JOIN users u ON u.id = g.created_by
       WHERE g.id = ?`,
      [groupId]
    );
    const members = await getGroupMembers(connection, groupId);

    await connection.commit();
    return res.status(201).json({
      group: { ...groupRows[0], member_count: members.length, members },
    });
  } catch (err) {
    await connection.rollback();
    return next(err);
  } finally {
    connection.release();
  }
}

/**
 * Lists all groups the authenticated user belongs to.
 */
async function listGroups(req, res, next) {
  try {
    const [groups] = await pool.execute(
      `SELECT g.id,
              g.name,
              g.created_by,
              creator.name AS created_by_name,
              g.created_at,
              COUNT(gm_all.user_id) AS member_count
       FROM \`groups\` g
       JOIN group_members gm_me
         ON gm_me.group_id = g.id AND gm_me.user_id = ?
       JOIN group_members gm_all
         ON gm_all.group_id = g.id
       JOIN users creator
         ON creator.id = g.created_by
       GROUP BY g.id, g.name, g.created_by, creator.name, g.created_at
       ORDER BY g.created_at DESC, g.id DESC`,
      [req.user.id]
    );
    return res.json({ groups });
  } catch (err) {
    return next(err);
  }
}

/**
 * Returns details and members for a single group if the requester is a member.
 */
async function getGroupById(req, res, next) {
  try {
    const groupId = Number(req.params.id);
    if (!Number.isInteger(groupId) || groupId <= 0) {
      return res.status(400).json({ error: 'Invalid group ID' });
    }

    const [groupRows] = await pool.execute(
      `SELECT g.id, g.name, g.created_by, u.name AS created_by_name, g.created_at
       FROM \`groups\` g
       JOIN users u ON u.id = g.created_by
       WHERE g.id = ?`,
      [groupId]
    );
    if (groupRows.length === 0) {
      return res.status(404).json({ error: 'Group not found' });
    }

    const member = await isGroupMember(groupId, req.user.id);
    if (!member) {
      return res.status(403).json({ error: 'You are not a member of this group' });
    }

    const members = await getGroupMembers(pool, groupId);
    return res.json({ group: { ...groupRows[0], members } });
  } catch (err) {
    return next(err);
  }
}

/**
 * Adds a registered user to a group by email.
 */
async function addGroupMember(req, res, next) {
  try {
    const groupId = Number(req.params.id);
    const email = String(req.body?.email || '').trim().toLowerCase();

    if (!Number.isInteger(groupId) || groupId <= 0) {
      return res.status(400).json({ error: 'Invalid group ID' });
    }
    if (!email) {
      return res.status(400).json({ error: 'Member email is required' });
    }

    if (!(await groupExists(groupId))) {
      return res.status(404).json({ error: 'Group not found' });
    }

    const requesterIsMember = await isGroupMember(groupId, req.user.id);
    if (!requesterIsMember) {
      return res.status(403).json({ error: 'You are not a member of this group' });
    }

    const [userRows] = await pool.execute(
      'SELECT id, name, email FROM users WHERE email = ?',
      [email]
    );
    if (userRows.length === 0) {
      return res.status(404).json({ error: 'No registered user found with that email' });
    }

    const targetUser = userRows[0];
    const alreadyMember = await isGroupMember(groupId, targetUser.id);
    if (alreadyMember) {
      return res.status(409).json({ error: 'User is already in this group' });
    }

    await pool.execute(
      'INSERT INTO group_members (group_id, user_id) VALUES (?, ?)',
      [groupId, targetUser.id]
    );

    const members = await getGroupMembers(pool, groupId);
    return res.status(201).json({ members });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createGroup,
  listGroups,
  getGroupById,
  addGroupMember,
};

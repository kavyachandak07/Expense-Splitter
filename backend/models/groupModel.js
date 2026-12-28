const { pool } = require('../config/db');

const GroupModel = {
  /**
   * Creates a group and adds the creator as an ADMIN member atomically.
   */
  async create({ name, description, createdBy }) {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      const [groupResult] = await connection.query(
        'INSERT INTO expense_groups (name, description, created_by) VALUES (?, ?, ?)',
        [name, description || null, createdBy]
      );
      const groupId = groupResult.insertId;

      await connection.query(
        "INSERT INTO group_members (group_id, user_id, role) VALUES (?, ?, 'ADMIN')",
        [groupId, createdBy]
      );

      await connection.commit();
      return this.findById(groupId);
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  },

  async findAllForUser(userId) {
    const [rows] = await pool.query(
      `SELECT
         g.id,
         g.name,
         g.description,
         g.created_by,
         g.created_at,
         gm.role AS my_role,
         (SELECT COUNT(*) FROM group_members gm2 WHERE gm2.group_id = g.id) AS member_count
       FROM expense_groups g
       INNER JOIN group_members gm ON gm.group_id = g.id
       WHERE gm.user_id = ?
       ORDER BY g.created_at DESC`,
      [userId]
    );
    return rows;
  },

  async findById(groupId) {
    const [rows] = await pool.query(
      'SELECT id, name, description, created_by, created_at FROM expense_groups WHERE id = ? LIMIT 1',
      [groupId]
    );
    return rows[0] || null;
  },

  async getMembership(groupId, userId) {
    const [rows] = await pool.query(
      'SELECT id, group_id, user_id, role, joined_at FROM group_members WHERE group_id = ? AND user_id = ? LIMIT 1',
      [groupId, userId]
    );
    return rows[0] || null;
  },

  async getMembers(groupId) {
    const [rows] = await pool.query(
      `SELECT u.id, u.name, u.email, gm.role, gm.joined_at
       FROM group_members gm
       INNER JOIN users u ON u.id = gm.user_id
       WHERE gm.group_id = ?
       ORDER BY gm.role ASC, gm.joined_at ASC`,
      [groupId]
    );
    return rows;
  },

  async addMember(groupId, userId, role = 'MEMBER') {
    await pool.query(
      'INSERT INTO group_members (group_id, user_id, role) VALUES (?, ?, ?)',
      [groupId, userId, role]
    );
    return this.getMembers(groupId);
  },

  async removeMember(groupId, userId) {
    const [result] = await pool.query(
      'DELETE FROM group_members WHERE group_id = ? AND user_id = ?',
      [groupId, userId]
    );
    return result.affectedRows > 0;
  },
};

module.exports = GroupModel;

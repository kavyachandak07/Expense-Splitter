const { pool } = require('../config/db');

async function attachSplitsToExpenses(expenses) {
  if (expenses.length === 0) return [];

  const expenseIds = expenses.map((e) => e.id);
  const placeholders = expenseIds.map(() => '?').join(', ');

  const [splitRows] = await pool.query(
    `SELECT
       es.id,
       es.expense_id,
       es.user_id,
       es.share_paise,
       es.percentage_bps,
       u.name AS user_name,
       u.email AS user_email
     FROM expense_splits es
     INNER JOIN users u ON u.id = es.user_id
     WHERE es.expense_id IN (${placeholders})
     ORDER BY es.id ASC`,
    expenseIds
  );

  const splitsByExpense = new Map();
  for (const row of splitRows) {
    if (!splitsByExpense.has(row.expense_id)) {
      splitsByExpense.set(row.expense_id, []);
    }
    splitsByExpense.get(row.expense_id).push({
      id: row.id,
      user_id: row.user_id,
      user_name: row.user_name,
      user_email: row.user_email,
      share_paise: Number(row.share_paise),
      percentage_bps: row.percentage_bps !== null ? Number(row.percentage_bps) : null,
    });
  }

  return expenses.map((exp) => ({
    ...exp,
    amount_paise: Number(exp.amount_paise),
    splits: splitsByExpense.get(exp.id) || [],
  }));
}

const ExpenseModel = {
  async create({ groupId, paidBy, description, amountPaise, splitType, expenseDate, splits }) {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      const [result] = await connection.query(
        `INSERT INTO expenses (group_id, paid_by, description, amount_paise, split_type, expense_date)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [groupId, paidBy, description, amountPaise, splitType, expenseDate]
      );
      const expenseId = result.insertId;

      if (splits.length > 0) {
        const values = splits.map((s) => [expenseId, s.user_id, s.share_paise, s.percentage_bps]);
        await connection.query(
          'INSERT INTO expense_splits (expense_id, user_id, share_paise, percentage_bps) VALUES ?',
          [values]
        );
      }

      await connection.commit();
      return this.findById(expenseId);
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  },

  async findByGroupId(groupId) {
    const [rows] = await pool.query(
      `SELECT
         e.id,
         e.group_id,
         e.paid_by,
         u.name AS paid_by_name,
         u.email AS paid_by_email,
         e.description,
         e.amount_paise,
         e.split_type,
         DATE_FORMAT(e.expense_date, '%Y-%m-%d') AS expense_date,
         e.created_at,
         e.updated_at
       FROM expenses e
       INNER JOIN users u ON u.id = e.paid_by
       WHERE e.group_id = ?
       ORDER BY e.expense_date DESC, e.id DESC`,
      [groupId]
    );
    return attachSplitsToExpenses(rows);
  },

  async findById(expenseId) {
    const [rows] = await pool.query(
      `SELECT
         e.id,
         e.group_id,
         e.paid_by,
         u.name AS paid_by_name,
         u.email AS paid_by_email,
         e.description,
         e.amount_paise,
         e.split_type,
         DATE_FORMAT(e.expense_date, '%Y-%m-%d') AS expense_date,
         e.created_at,
         e.updated_at
       FROM expenses e
       INNER JOIN users u ON u.id = e.paid_by
       WHERE e.id = ?
       LIMIT 1`,
      [expenseId]
    );
    if (rows.length === 0) return null;
    const enriched = await attachSplitsToExpenses(rows);
    return enriched[0];
  },

  async update(expenseId, { paidBy, description, amountPaise, splitType, expenseDate, splits }) {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      await connection.query(
        `UPDATE expenses
         SET paid_by = ?, description = ?, amount_paise = ?, split_type = ?, expense_date = ?
         WHERE id = ?`,
        [paidBy, description, amountPaise, splitType, expenseDate, expenseId]
      );

      await connection.query('DELETE FROM expense_splits WHERE expense_id = ?', [expenseId]);

      if (splits.length > 0) {
        const values = splits.map((s) => [expenseId, s.user_id, s.share_paise, s.percentage_bps]);
        await connection.query(
          'INSERT INTO expense_splits (expense_id, user_id, share_paise, percentage_bps) VALUES ?',
          [values]
        );
      }

      await connection.commit();
      return this.findById(expenseId);
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  },

  async remove(expenseId) {
    const [result] = await pool.query('DELETE FROM expenses WHERE id = ?', [expenseId]);
    return result.affectedRows > 0;
  },
};

module.exports = ExpenseModel;

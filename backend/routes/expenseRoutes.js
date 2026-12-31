const express = require('express');
const router = express.Router();
const db = require('../config/db');

function toPaise(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return NaN;
  return Math.round(number * 100);
}

router.post('/', async (req, res) => {
  const { group_id, paid_by, description, amount, split_type = 'equal', splits = [] } = req.body;
  const totalPaise = toPaise(amount);

  if (!Number.isInteger(Number(group_id)) || !Number.isInteger(Number(paid_by)) ||
      !String(description || '').trim() || !Number.isFinite(totalPaise) || totalPaise <= 0) {
    return res.status(400).json({ message: 'Valid group_id, paid_by, description and positive amount are required.' });
  }
  if (!['equal', 'exact', 'percentage'].includes(split_type)) {
    return res.status(400).json({ message: 'split_type must be equal, exact, or percentage.' });
  }

  let connection;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();

    const [members] = await connection.query(
      'SELECT user_id FROM Group_Members WHERE group_id = ? ORDER BY user_id',
      [group_id]
    );
    const memberIds = members.map(m => Number(m.user_id));
    if (!memberIds.length) {
      await connection.rollback();
      return res.status(400).json({ message: 'The group has no members.' });
    }
    if (!memberIds.includes(Number(paid_by))) {
      await connection.rollback();
      return res.status(400).json({ message: 'The payer must be a member of the group.' });
    }

    let selected = splits.length ? splits : memberIds.map(user_id => ({ user_id }));
    selected = selected.map(s => ({ user_id: Number(s.user_id), value: s.value }));

    if (!selected.length || selected.some(s => !memberIds.includes(s.user_id)) ||
        new Set(selected.map(s => s.user_id)).size !== selected.length) {
      await connection.rollback();
      return res.status(400).json({ message: 'Split participants must be unique members of the group.' });
    }

    let shares;
    if (split_type === 'equal') {
      const base = Math.floor(totalPaise / selected.length);
      let remainder = totalPaise - base * selected.length;
      shares = selected.map(s => {
        const share = base + (remainder > 0 ? 1 : 0);
        if (remainder > 0) remainder--;
        return { user_id: s.user_id, paise: share };
      });
    } else if (split_type === 'exact') {
      shares = selected.map(s => ({ user_id: s.user_id, paise: toPaise(s.value) }));
      if (shares.some(s => !Number.isFinite(s.paise) || s.paise < 0) ||
          shares.reduce((sum, s) => sum + s.paise, 0) !== totalPaise) {
        await connection.rollback();
        return res.status(400).json({ message: 'Exact shares must be non-negative and add up to the total amount.' });
      }
    } else {
      const percentages = selected.map(s => Number(s.value));
      if (percentages.some(v => !Number.isFinite(v) || v < 0) ||
          Math.abs(percentages.reduce((a, b) => a + b, 0) - 100) > 0.000001) {
        await connection.rollback();
        return res.status(400).json({ message: 'Percentages must be non-negative and add up to 100.' });
      }
      shares = selected.map((s, i) => ({
        user_id: s.user_id,
        paise: Math.floor(totalPaise * percentages[i] / 100)
      }));
      let remainder = totalPaise - shares.reduce((sum, s) => sum + s.paise, 0);
      for (let i = 0; remainder > 0; i = (i + 1) % shares.length) {
        shares[i].paise++;
        remainder--;
      }
    }

    const [expenseResult] = await connection.query(
      'INSERT INTO Expenses (group_id, paid_by, description, amount) VALUES (?, ?, ?, ?)',
      [group_id, paid_by, String(description).trim(), (totalPaise / 100).toFixed(2)]
    );

    for (const share of shares) {
      await connection.query(
        'INSERT INTO Expense_Splits (expense_id, user_id, share_amount) VALUES (?, ?, ?)',
        [expenseResult.insertId, share.user_id, (share.paise / 100).toFixed(2)]
      );
    }

    await connection.commit();
    res.status(201).json({
      message: 'Expense created successfully.',
      expense_id: expenseResult.insertId,
      group_id: Number(group_id),
      paid_by: Number(paid_by),
      description: String(description).trim(),
      amount: (totalPaise / 100).toFixed(2),
      split_type,
      splits: shares.map(s => ({ user_id: s.user_id, share_amount: (s.paise / 100).toFixed(2) }))
    });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error(error);
    res.status(500).json({ message: 'Error creating expense.' });
  } finally {
    if (connection) connection.release();
  }
});

router.get('/', async (req, res) => {
  try {
    let sql = `
      SELECT e.expense_id, e.group_id, e.paid_by, u.name AS paid_by_name,
             e.description, e.amount, e.expense_date
      FROM Expenses e
      JOIN Users u ON u.user_id = e.paid_by
    `;
    const params = [];
    if (req.query.group_id) {
      sql += ' WHERE e.group_id = ?';
      params.push(req.query.group_id);
    }
    sql += ' ORDER BY e.expense_date DESC, e.expense_id DESC';

    const [expenses] = await db.query(sql, params);
    for (const expense of expenses) {
      const [splits] = await db.query(`
        SELECT es.user_id, u.name, es.share_amount
        FROM Expense_Splits es
        JOIN Users u ON u.user_id = es.user_id
        WHERE es.expense_id = ?
        ORDER BY es.user_id
      `, [expense.expense_id]);
      expense.splits = splits;
    }
    res.json(expenses);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error fetching expenses.' });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const [expenses] = await db.query(`
      SELECT e.expense_id, e.group_id, e.paid_by, u.name AS paid_by_name,
             e.description, e.amount, e.expense_date
      FROM Expenses e JOIN Users u ON u.user_id = e.paid_by
      WHERE e.expense_id = ?
    `, [req.params.id]);
    if (!expenses.length) return res.status(404).json({ message: 'Expense not found.' });

    const [splits] = await db.query(`
      SELECT es.user_id, u.name, es.share_amount
      FROM Expense_Splits es JOIN Users u ON u.user_id = es.user_id
      WHERE es.expense_id = ? ORDER BY es.user_id
    `, [req.params.id]);

    res.json({ ...expenses[0], splits });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error fetching expense.' });
  }
});

module.exports = router;

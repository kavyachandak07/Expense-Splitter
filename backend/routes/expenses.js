const express = require('express');
const pool = require('../db');
const auth = require('../middleware/auth');
const { computeSplits } = require('../utils/splits');
const router = express.Router();
function parseId(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

async function getGroupMemberIds(db, groupId) {
  const [rows] = await db.query(
    'SELECT user_id FROM group_members WHERE group_id = ?',
    [groupId]
  );
  return new Set(rows.map((r) => r.user_id));
}

router.get('/groups/:groupId/expenses', auth, async (req, res) => {
  const groupId = parseId(req.params.groupId);
  if (!groupId) return res.status(400).json({ error: 'Invalid group ID' });
  try {
    const memberIds = await getGroupMemberIds(pool, groupId);
    if (!memberIds.has(req.user.id)) {
      return res.status(403).json({ error: 'You are not a member of this group' });
    }
    const [expenses] = await pool.query(
      `SELECT e.id, e.group_id, e.paid_by, u.name AS paid_by_name,
              e.title, e.amount_paise, e.split_type, e.is_settlement, e.created_at
       FROM expenses e
       JOIN users u ON u.id = e.paid_by
       WHERE e.group_id = ?
       ORDER BY e.created_at DESC, e.id DESC`,
      [groupId]
    );
    if (!expenses.length) return res.json([]);
    const ids = expenses.map((e) => e.id);
    const [splits] = await pool.query(
      `SELECT s.expense_id, s.user_id, u.name, s.share_paise
       FROM splits s
       JOIN users u ON u.id = s.user_id
       WHERE s.expense_id IN (?)`,
      [ids]
    );
    const map = new Map();
    for (const s of splits) {
      const list = map.get(s.expense_id) || [];
      list.push(s);
      map.set(s.expense_id, list);
    }

    res.json(expenses.map((e) => ({ ...e, splits: map.get(e.id) || [] })));
  } catch {
    res.status(500).json({ error: 'Could not load expenses' });
  }
});
router.post('/groups/:groupId/expenses', auth, async (req, res) => {
  const groupId = parseId(req.params.groupId);
  if (!groupId) return res.status(400).json({ error: 'Invalid group ID' });

  const { title, amountPaise, paidBy, splitType, memberIds, shares } = req.body || {};
  const cleanTitle = typeof title === 'string' ? title.trim() : '';
  if (!cleanTitle) {
    return res.status(400).json({ error: 'Expense title is required' });
  }

  const payerId = paidBy === undefined || paidBy === null ? req.user.id : parseId(paidBy);
  if (!payerId) {
    return res.status(400).json({ error: 'Invalid paidBy user ID' });
  }

  let computed;
  try {
    computed = computeSplits({ splitType, amountPaise, memberIds, shares });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  const conn = await pool.getConnection();
  try {
    const groupMembers = await getGroupMemberIds(conn, groupId);
    if (!groupMembers.has(req.user.id)) {
      return res.status(403).json({ error: 'You are not a member of this group' });
    }
    if (!groupMembers.has(payerId)) {
      return res.status(400).json({ error: 'Payer must be a member of this group' });
    }
    if (computed.some((c) => !groupMembers.has(c.userId))) {
      return res.status(400).json({ error: 'All split members must belong to this group' });
    }

    await conn.beginTransaction();
    const [expRes] = await conn.query(
      `INSERT INTO expenses (group_id, paid_by, title, amount_paise, split_type)
       VALUES (?, ?, ?, ?, ?)`,
      [groupId, payerId, cleanTitle, Number(amountPaise), splitType]
    );

    const rows = computed.map((c) => [expRes.insertId, c.userId, c.sharePaise]);
    await conn.query('INSERT INTO splits (expense_id, user_id, share_paise) VALUES ?', [rows]);
    await conn.commit();

    res.status(201).json({
      id: expRes.insertId,
      group_id: groupId,
      paid_by: payerId,
      title: cleanTitle,
      amount_paise: Number(amountPaise),
      split_type: splitType,
      splits: computed,
    });
  } catch {
    await conn.rollback();
    res.status(500).json({ error: 'Could not save expense' });
  } finally {
    conn.release();
  }
});
router.put('/expenses/:id', auth, async (req, res) => {
  const expenseId = parseId(req.params.id);
  if (!expenseId) return res.status(400).json({ error: 'Invalid expense ID' });

  const { title, amountPaise, paidBy, splitType, memberIds, shares } = req.body || {};
  const cleanTitle = typeof title === 'string' ? title.trim() : '';
  if (!cleanTitle) {
    return res.status(400).json({ error: 'Expense title is required' });
  }

  let computed;
  try {
    computed = computeSplits({ splitType, amountPaise, memberIds, shares });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [found] = await conn.query(
      'SELECT id, group_id, paid_by FROM expenses WHERE id = ?',
      [expenseId]
    );
    if (!found.length) {
      await conn.rollback();
      return res.status(404).json({ error: 'Expense not found' });
    }

    const groupId = found[0].group_id;
    const payerId = paidBy === undefined || paidBy === null ? found[0].paid_by : parseId(paidBy);
    if (!payerId) {
      await conn.rollback();
      return res.status(400).json({ error: 'Invalid paidBy user ID' });
    }

    const groupMembers = await getGroupMemberIds(conn, groupId);
    if (!groupMembers.has(req.user.id)) {
      await conn.rollback();
      return res.status(403).json({ error: 'You are not a member of this group' });
    }
    if (!groupMembers.has(payerId)) {
      await conn.rollback();
      return res.status(400).json({ error: 'Payer must be a member of this group' });
    }
    if (computed.some((c) => !groupMembers.has(c.userId))) {
      await conn.rollback();
      return res.status(400).json({ error: 'All split members must belong to this group' });
    }

    await conn.query(
      `UPDATE expenses SET title = ?, amount_paise = ?, paid_by = ?, split_type = ? WHERE id = ?`,
      [cleanTitle, Number(amountPaise), payerId, splitType, expenseId]
    );
    await conn.query('DELETE FROM splits WHERE expense_id = ?', [expenseId]);

    const rows = computed.map((c) => [expenseId, c.userId, c.sharePaise]);
    await conn.query('INSERT INTO splits (expense_id, user_id, share_paise) VALUES ?', [rows]);
    await conn.commit();

    res.json({ id: expenseId, updated: true });
  } catch {
    await conn.rollback();
    res.status(500).json({ error: 'Could not update expense' });
  } finally {
    conn.release();
  }
});
router.delete('/expenses/:id', auth, async (req, res) => {
  const expenseId = parseId(req.params.id);
  if (!expenseId) return res.status(400).json({ error: 'Invalid expense ID' });
  try {
    const [found] = await pool.query('SELECT group_id FROM expenses WHERE id = ?', [expenseId]);
    if (!found.length) return res.status(404).json({ error: 'Expense not found' });

    const groupMembers = await getGroupMemberIds(pool, found[0].group_id);
    if (!groupMembers.has(req.user.id)) {
      return res.status(403).json({ error: 'You are not a member of this group' });
    }

    await pool.query('DELETE FROM expenses WHERE id = ?', [expenseId]);
    res.json({ deleted: true });
  } catch {
    res.status(500).json({ error: 'Could not delete expense' });
  }
});
module.exports = router;

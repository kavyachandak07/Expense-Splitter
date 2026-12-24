const express = require('express');
const router = express.Router();
const db = require('../config/db');

async function getBalances(groupId) {
  const [members] = await db.query(`
    SELECT u.user_id, u.name,
      COALESCE((SELECT SUM(e.amount) FROM Expenses e
                WHERE e.group_id = ? AND e.paid_by = u.user_id), 0) AS paid,
      COALESCE((SELECT SUM(es.share_amount)
                FROM Expense_Splits es JOIN Expenses e ON e.expense_id = es.expense_id
                WHERE e.group_id = ? AND es.user_id = u.user_id), 0) AS share,
      COALESCE((SELECT SUM(s.amount) FROM Settlements s
                WHERE s.group_id = ? AND s.paid_by = u.user_id), 0) AS sent,
      COALESCE((SELECT SUM(s.amount) FROM Settlements s
                WHERE s.group_id = ? AND s.paid_to = u.user_id), 0) AS received
    FROM Group_Members gm JOIN Users u ON u.user_id = gm.user_id
    WHERE gm.group_id = ?
    ORDER BY u.user_id
  `, [groupId, groupId, groupId, groupId, groupId]);

  return members.map(m => {
    const balance = Number(m.paid) - Number(m.share) + Number(m.sent) - Number(m.received);
    return {
      user_id: m.user_id,
      name: m.name,
      paid: Number(m.paid),
      share: Number(m.share),
      sent: Number(m.sent),
      received: Number(m.received),
      balance: Math.round(balance * 100) / 100
    };
  });
}

router.get('/groups/:groupId/balances', async (req, res) => {
  try {
    const [groups] = await db.query(
      'SELECT group_id FROM Expense_Groups WHERE group_id = ?',
      [req.params.groupId]
    );
    if (!groups.length) return res.status(404).json({ message: 'Group not found.' });
    res.json(await getBalances(req.params.groupId));
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error calculating balances.' });
  }
});

// Greedy debtor-creditor settlement plan. This is a valid compact plan, not a
// guarantee of the mathematically smallest possible number for every balance set.
router.get('/groups/:groupId/plan', async (req, res) => {
  try {
    const [groups] = await db.query(
      'SELECT group_id FROM Expense_Groups WHERE group_id = ?',
      [req.params.groupId]
    );
    if (!groups.length) return res.status(404).json({ message: 'Group not found.' });

    const balances = await getBalances(req.params.groupId);
    const debtors = balances.filter(b => b.balance < -0.005)
      .map(b => ({ user_id: b.user_id, name: b.name, amount: Math.round(-b.balance * 100) }));
    const creditors = balances.filter(b => b.balance > 0.005)
      .map(b => ({ user_id: b.user_id, name: b.name, amount: Math.round(b.balance * 100) }));

    const plan = [];
    let i = 0, j = 0;
    while (i < debtors.length && j < creditors.length) {
      const amount = Math.min(debtors[i].amount, creditors[j].amount);
      if (amount > 0) {
        plan.push({
          paid_by: debtors[i].user_id,
          paid_by_name: debtors[i].name,
          paid_to: creditors[j].user_id,
          paid_to_name: creditors[j].name,
          amount: (amount / 100).toFixed(2)
        });
      }
      debtors[i].amount -= amount;
      creditors[j].amount -= amount;
      if (debtors[i].amount === 0) i++;
      if (creditors[j].amount === 0) j++;
    }

    res.json({ group_id: Number(req.params.groupId), plan });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error generating settlement plan.' });
  }
});

router.post('/', async (req, res) => {
  const { group_id, paid_by, paid_to, amount } = req.body;
  const amountNumber = Number(amount);

  if (!Number.isInteger(Number(group_id)) || !Number.isInteger(Number(paid_by)) ||
      !Number.isInteger(Number(paid_to)) || Number(paid_by) === Number(paid_to) ||
      !Number.isFinite(amountNumber) || amountNumber <= 0) {
    return res.status(400).json({ message: 'Provide valid group, payer, receiver and positive amount.' });
  }

  try {
    const [members] = await db.query(
      'SELECT user_id FROM Group_Members WHERE group_id = ? AND user_id IN (?, ?)',
      [group_id, paid_by, paid_to]
    );
    if (members.length !== 2) {
      return res.status(400).json({ message: 'Both users must be members of the group.' });
    }

    const [result] = await db.query(
      'INSERT INTO Settlements (group_id, paid_by, paid_to, amount) VALUES (?, ?, ?, ?)',
      [group_id, paid_by, paid_to, amountNumber.toFixed(2)]
    );
    res.status(201).json({
      message: 'Settlement recorded successfully.',
      settlement_id: result.insertId,
      group_id: Number(group_id),
      paid_by: Number(paid_by),
      paid_to: Number(paid_to),
      amount: amountNumber.toFixed(2)
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error recording settlement.' });
  }
});

router.get('/', async (req, res) => {
  try {
    let sql = `
      SELECT s.settlement_id, s.group_id, s.paid_by, payer.name AS paid_by_name,
             s.paid_to, receiver.name AS paid_to_name, s.amount, s.settlement_date
      FROM Settlements s
      JOIN Users payer ON payer.user_id = s.paid_by
      JOIN Users receiver ON receiver.user_id = s.paid_to
    `;
    const params = [];
    if (req.query.group_id) {
      sql += ' WHERE s.group_id = ?';
      params.push(req.query.group_id);
    }
    sql += ' ORDER BY s.settlement_date DESC, s.settlement_id DESC';
    const [settlements] = await db.query(sql, params);
    res.json(settlements);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error fetching settlements.' });
  }
});

module.exports = router;

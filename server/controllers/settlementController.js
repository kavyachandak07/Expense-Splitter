const pool = require('../config/db');
const {
  parsePositiveId,
  getGroupMemberIds,
  verifyGroupAccess,
} = require('../utils/groupAccess');
const { SplitValidationError, rupeesToPaise } = require('../utils/splitCalculator');
const {
  computeMemberBalances,
  computeSettleUpPlan,
  countPairwiseDebts,
} = require('../utils/settleUp');

async function fetchSettlementById(groupId, settlementId) {
  const [rows] = await pool.execute(
    `SELECT s.id,
            s.group_id,
            s.from_user_id,
            u_from.name AS from_user_name,
            s.to_user_id,
            u_to.name AS to_user_name,
            s.amount_paise,
            s.settled_at
     FROM settlements s
     JOIN users u_from ON u_from.id = s.from_user_id
     JOIN users u_to ON u_to.id = s.to_user_id
     WHERE s.id = ? AND s.group_id = ?`,
    [settlementId, groupId]
  );
  return rows[0] || null;
}

/**
 * Returns live per-member net balances, minimized Settle-Up transfers, and settlement history.
 */
async function getSettleUpSummary(req, res, next) {
  try {
    const groupId = parsePositiveId(req.params.id);
    if (!groupId) {
      return res.status(400).json({ error: 'Invalid group ID' });
    }

    const accessError = await verifyGroupAccess(groupId, req.user.id);
    if (accessError) {
      return res.status(accessError.status).json({ error: accessError.error });
    }

    const [members] = await pool.execute(
      `SELECT u.id, u.name, u.email
       FROM group_members gm
       JOIN users u ON u.id = gm.user_id
       WHERE gm.group_id = ?
       ORDER BY u.id ASC`,
      [groupId]
    );

    const [expenses] = await pool.execute(
      'SELECT id, paid_by, amount_paise FROM expenses WHERE group_id = ?',
      [groupId]
    );

    let splits = [];
    if (expenses.length > 0) {
      const expenseIds = expenses.map((e) => e.id);
      const placeholders = expenseIds.map(() => '?').join(', ');
      const [splitRows] = await pool.execute(
        `SELECT expense_id, user_id, amount_paise
         FROM splits
         WHERE expense_id IN (${placeholders})`,
        expenseIds
      );
      splits = splitRows;
    }

    const [settlements] = await pool.execute(
      `SELECT s.id,
              s.group_id,
              s.from_user_id,
              u_from.name AS from_user_name,
              s.to_user_id,
              u_to.name AS to_user_name,
              s.amount_paise,
              s.settled_at
       FROM settlements s
       JOIN users u_from ON u_from.id = s.from_user_id
       JOIN users u_to ON u_to.id = s.to_user_id
       WHERE s.group_id = ?
       ORDER BY s.settled_at DESC, s.id DESC`,
      [groupId]
    );

    const balances = computeMemberBalances({
      members,
      expenses,
      splits,
      settlements,
    });
    const plan = computeSettleUpPlan(balances);
    const directDebtCount = countPairwiseDebts({
      expenses,
      splits,
      settlements,
    });

    return res.json({
      balances,
      plan,
      directDebtCount,
      simplifiedCount: plan.length,
      settlements,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Records a completed settlement payment between two group members.
 */
async function recordSettlement(req, res, next) {
  try {
    const groupId = parsePositiveId(req.params.id);
    if (!groupId) {
      return res.status(400).json({ error: 'Invalid group ID' });
    }

    const accessError = await verifyGroupAccess(groupId, req.user.id);
    if (accessError) {
      return res.status(accessError.status).json({ error: accessError.error });
    }

    const fromUserId = parsePositiveId(req.body?.fromUserId);
    const toUserId = parsePositiveId(req.body?.toUserId);
    if (!fromUserId || !toUserId) {
      return res.status(400).json({ error: 'Valid payer and receiver user IDs are required' });
    }
    if (fromUserId === toUserId) {
      return res.status(400).json({ error: 'Payer and receiver cannot be the same user' });
    }

    let amountPaise;
    if (req.body?.amountPaise !== undefined && req.body?.amountPaise !== null) {
      if (!Number.isInteger(req.body.amountPaise) || req.body.amountPaise <= 0) {
        return res.status(400).json({ error: 'amountPaise must be a positive integer' });
      }
      amountPaise = req.body.amountPaise;
    } else {
      amountPaise = rupeesToPaise(req.body?.amountRupees);
    }

    const memberIds = await getGroupMemberIds(groupId);
    if (!memberIds.has(fromUserId) || !memberIds.has(toUserId)) {
      return res.status(400).json({ error: 'Both users must be members of this group' });
    }

    const [result] = await pool.execute(
      `INSERT INTO settlements (group_id, from_user_id, to_user_id, amount_paise)
       VALUES (?, ?, ?, ?)`,
      [groupId, fromUserId, toUserId, amountPaise]
    );

    const settlement = await fetchSettlementById(groupId, result.insertId);
    return res.status(201).json({ settlement });
  } catch (err) {
    if (err instanceof SplitValidationError) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    return next(err);
  }
}

/**
 * Deletes a previously recorded settlement in the group.
 */
async function deleteSettlement(req, res, next) {
  try {
    const groupId = parsePositiveId(req.params.id);
    const settlementId = parsePositiveId(req.params.settlementId);
    if (!groupId || !settlementId) {
      return res.status(400).json({ error: 'Invalid group or settlement ID' });
    }

    const accessError = await verifyGroupAccess(groupId, req.user.id);
    if (accessError) {
      return res.status(accessError.status).json({ error: accessError.error });
    }

    const [result] = await pool.execute(
      'DELETE FROM settlements WHERE id = ? AND group_id = ?',
      [settlementId, groupId]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Settlement not found in this group' });
    }

    return res.json({ deletedId: settlementId });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getSettleUpSummary,
  recordSettlement,
  deleteSettlement,
};

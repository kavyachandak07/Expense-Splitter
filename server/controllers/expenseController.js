const pool = require('../config/db');
const {
  groupExists,
  isGroupMember,
  getGroupMemberIds,
} = require('../utils/groupAccess');
const {
  SplitValidationError,
  rupeesToPaise,
  computeSplits,
} = require('../utils/splitCalculator');

function parsePositiveId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

async function verifyGroupAccess(groupId, userId) {
  if (!(await groupExists(groupId))) {
    return { status: 404, error: 'Group not found' };
  }
  if (!(await isGroupMember(groupId, userId))) {
    return { status: 403, error: 'You are not a member of this group' };
  }
  return null;
}

async function validateExpenseInput(groupId, body) {
  const description = String(body?.description || '').trim();
  if (!description) {
    throw new SplitValidationError('Description is required');
  }
  if (description.length > 255) {
    throw new SplitValidationError('Description must be 255 characters or fewer');
  }

  const paidBy = parsePositiveId(body?.paidBy);
  if (!paidBy) {
    throw new SplitValidationError('A valid payer (paidBy) is required');
  }

  let amountPaise;
  if (body?.amountPaise !== undefined && body?.amountPaise !== null) {
    if (!Number.isInteger(body.amountPaise) || body.amountPaise <= 0) {
      throw new SplitValidationError('amountPaise must be a positive integer');
    }
    amountPaise = body.amountPaise;
  } else {
    amountPaise = rupeesToPaise(body?.amountRupees);
  }

  const splitType = String(body?.splitType || '').toUpperCase();
  const splits = computeSplits({
    totalPaise: amountPaise,
    splitType,
    participants: body?.participants,
    exactShares: body?.exactShares,
    percentages: body?.percentages,
  });

  const memberIds = await getGroupMemberIds(groupId);
  if (!memberIds.has(paidBy)) {
    throw new SplitValidationError('Payer must be a member of this group');
  }
  for (const split of splits) {
    if (!memberIds.has(split.userId)) {
      throw new SplitValidationError('All split participants must be members of this group');
    }
  }

  return { description, paidBy, amountPaise, splitType, splits };
}

async function insertSplits(connection, expenseId, splits) {
  for (const split of splits) {
    await connection.execute(
      'INSERT INTO splits (expense_id, user_id, amount_paise, percentage) VALUES (?, ?, ?, ?)',
      [expenseId, split.userId, split.amountPaise, split.percentage]
    );
  }
}

async function hydrateExpenses(executor, expenseRows) {
  if (expenseRows.length === 0) {
    return [];
  }

  const expenseIds = expenseRows.map((row) => row.id);
  const placeholders = expenseIds.map(() => '?').join(', ');
  const [splitRows] = await executor.execute(
    `SELECT s.id,
            s.expense_id,
            s.user_id,
            u.name AS user_name,
            u.email AS user_email,
            s.amount_paise,
            s.percentage
     FROM splits s
     JOIN users u ON u.id = s.user_id
     WHERE s.expense_id IN (${placeholders})
     ORDER BY s.user_id ASC`,
    expenseIds
  );

  const splitsByExpense = new Map();
  for (const split of splitRows) {
    if (!splitsByExpense.has(split.expense_id)) {
      splitsByExpense.set(split.expense_id, []);
    }
    splitsByExpense.get(split.expense_id).push({
      id: split.id,
      user_id: split.user_id,
      user_name: split.user_name,
      user_email: split.user_email,
      amount_paise: split.amount_paise,
      percentage: split.percentage !== null ? Number(split.percentage) : null,
    });
  }

  return expenseRows.map((row) => ({
    ...row,
    splits: splitsByExpense.get(row.id) || [],
  }));
}

async function fetchExpenseById(executor, groupId, expenseId) {
  const [rows] = await executor.execute(
    `SELECT e.id,
            e.group_id,
            e.paid_by,
            u.name AS paid_by_name,
            e.description,
            e.amount_paise,
            e.split_type,
            e.created_at
     FROM expenses e
     JOIN users u ON u.id = e.paid_by
     WHERE e.id = ? AND e.group_id = ?`,
    [expenseId, groupId]
  );
  const hydrated = await hydrateExpenses(executor, rows);
  return hydrated[0] || null;
}

/**
 * Lists all expenses for a group ordered newest first, including each expense's splits.
 */
async function listExpenses(req, res, next) {
  try {
    const groupId = parsePositiveId(req.params.id);
    if (!groupId) {
      return res.status(400).json({ error: 'Invalid group ID' });
    }

    const accessError = await verifyGroupAccess(groupId, req.user.id);
    if (accessError) {
      return res.status(accessError.status).json({ error: accessError.error });
    }

    const [rows] = await pool.execute(
      `SELECT e.id,
              e.group_id,
              e.paid_by,
              u.name AS paid_by_name,
              e.description,
              e.amount_paise,
              e.split_type,
              e.created_at
       FROM expenses e
       JOIN users u ON u.id = e.paid_by
       WHERE e.group_id = ?
       ORDER BY e.created_at DESC, e.id DESC`,
      [groupId]
    );

    const expenses = await hydrateExpenses(pool, rows);
    return res.json({ expenses });
  } catch (err) {
    return next(err);
  }
}

/**
 * Creates a new expense and its splits inside a single database transaction.
 */
async function createExpense(req, res, next) {
  const groupId = parsePositiveId(req.params.id);
  if (!groupId) {
    return res.status(400).json({ error: 'Invalid group ID' });
  }

  let validated;
  try {
    const accessError = await verifyGroupAccess(groupId, req.user.id);
    if (accessError) {
      return res.status(accessError.status).json({ error: accessError.error });
    }
    validated = await validateExpenseInput(groupId, req.body);
  } catch (err) {
    if (err instanceof SplitValidationError) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    return next(err);
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [result] = await connection.execute(
      `INSERT INTO expenses (group_id, paid_by, description, amount_paise, split_type)
       VALUES (?, ?, ?, ?, ?)`,
      [
        groupId,
        validated.paidBy,
        validated.description,
        validated.amountPaise,
        validated.splitType,
      ]
    );

    const expenseId = result.insertId;
    await insertSplits(connection, expenseId, validated.splits);
    const expense = await fetchExpenseById(connection, groupId, expenseId);

    await connection.commit();
    return res.status(201).json({ expense });
  } catch (err) {
    await connection.rollback();
    return next(err);
  } finally {
    connection.release();
  }
}

/**
 * Updates an existing expense and replaces its split rows transactionally.
 */
async function updateExpense(req, res, next) {
  const groupId = parsePositiveId(req.params.id);
  const expenseId = parsePositiveId(req.params.expenseId);
  if (!groupId || !expenseId) {
    return res.status(400).json({ error: 'Invalid group or expense ID' });
  }

  let validated;
  try {
    const accessError = await verifyGroupAccess(groupId, req.user.id);
    if (accessError) {
      return res.status(accessError.status).json({ error: accessError.error });
    }

    const existing = await fetchExpenseById(pool, groupId, expenseId);
    if (!existing) {
      return res.status(404).json({ error: 'Expense not found in this group' });
    }

    validated = await validateExpenseInput(groupId, req.body);
  } catch (err) {
    if (err instanceof SplitValidationError) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    return next(err);
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    await connection.execute(
      `UPDATE expenses
       SET paid_by = ?, description = ?, amount_paise = ?, split_type = ?
       WHERE id = ? AND group_id = ?`,
      [
        validated.paidBy,
        validated.description,
        validated.amountPaise,
        validated.splitType,
        expenseId,
        groupId,
      ]
    );

    await connection.execute('DELETE FROM splits WHERE expense_id = ?', [expenseId]);
    await insertSplits(connection, expenseId, validated.splits);
    const expense = await fetchExpenseById(connection, groupId, expenseId);

    await connection.commit();
    return res.json({ expense });
  } catch (err) {
    await connection.rollback();
    return next(err);
  } finally {
    connection.release();
  }
}

/**
 * Deletes an expense (associated splits are removed via ON DELETE CASCADE).
 */
async function deleteExpense(req, res, next) {
  try {
    const groupId = parsePositiveId(req.params.id);
    const expenseId = parsePositiveId(req.params.expenseId);
    if (!groupId || !expenseId) {
      return res.status(400).json({ error: 'Invalid group or expense ID' });
    }

    const accessError = await verifyGroupAccess(groupId, req.user.id);
    if (accessError) {
      return res.status(accessError.status).json({ error: accessError.error });
    }

    const [result] = await pool.execute(
      'DELETE FROM expenses WHERE id = ? AND group_id = ?',
      [expenseId, groupId]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Expense not found in this group' });
    }

    return res.json({ deletedId: expenseId });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listExpenses,
  createExpense,
  updateExpense,
  deleteExpense,
};

const GroupModel = require('../models/groupModel');
const ExpenseModel = require('../models/expenseModel');
const { rupeesToPaise, calculateSplits } = require('../utils/splitCalculator');

const DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function isValidCalendarDate(dateStr) {
  const match = DATE_REGEX.exec(dateStr);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (year < 1000 || month < 1 || month > 12 || day < 1) {
    return false;
  }

  const daysInMonth = [
    31,
    isLeapYear(year) ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ];
  return day <= daysInMonth[month - 1];
}

function parsePositiveInt(value) {
  const num = Number(value);
  return Number.isInteger(num) && num > 0 ? num : null;
}

function parseAmountPaise(body) {
  if (body.amount_paise !== undefined && body.amount_paise !== null) {
    const val = Number(body.amount_paise);
    if (!Number.isSafeInteger(val) || val <= 0) {
      return { error: 'amount_paise must be a positive integer.' };
    }
    return { amountPaise: val };
  }

  if (body.amount !== undefined && body.amount !== null) {
    try {
      const val = rupeesToPaise(body.amount);
      if (val <= 0) {
        return { error: 'Amount must be greater than 0.' };
      }
      return { amountPaise: val };
    } catch (err) {
      return { error: err.message };
    }
  }

  return { error: 'amount_paise (or amount) is required.' };
}

async function prepareValidatedExpense(req, groupId) {
  const description =
    typeof req.body.description === 'string' ? req.body.description.trim() : '';
  if (!description || description.length > 255) {
    return { status: 400, message: 'Description must be between 1 and 255 characters.' };
  }

  const { amountPaise, error: amountError } = parseAmountPaise(req.body);
  if (amountError) {
    return { status: 400, message: amountError };
  }

  const splitType =
    typeof req.body.split_type === 'string'
      ? req.body.split_type.trim().toUpperCase()
      : 'EQUAL';

  const expenseDate =
    typeof req.body.expense_date === 'string' && req.body.expense_date.trim()
      ? req.body.expense_date.trim()
      : new Date().toISOString().slice(0, 10);

  if (!isValidCalendarDate(expenseDate)) {
    return { status: 400, message: 'expense_date must be a valid YYYY-MM-DD calendar date.' };
  }

  const members = await GroupModel.getMembers(groupId);
  const validMemberIds = new Set(members.map((m) => m.id));

  const paidBy =
    req.body.paid_by !== undefined && req.body.paid_by !== null
      ? parsePositiveInt(req.body.paid_by)
      : req.user.id;

  if (!paidBy || !validMemberIds.has(paidBy)) {
    return { status: 400, message: 'paid_by must be a valid member of this group.' };
  }

  let participantIds = req.body.participant_ids;
  if (
    splitType === 'EQUAL' &&
    participantIds === undefined &&
    req.body.splits === undefined
  ) {
    participantIds = members.map((m) => m.id);
  }

  const calculatedSplits = calculateSplits({
    amountPaise,
    splitType,
    participantIds,
    splits: req.body.splits,
    validMemberIds,
  });

  return {
    payload: {
      paidBy,
      description,
      amountPaise,
      splitType,
      expenseDate,
      splits: calculatedSplits,
    },
  };
}

/**
 * POST /api/groups/:id/expenses
 */
async function createExpense(req, res, next) {
  try {
    const groupId = parsePositiveInt(req.params.id);
    if (!groupId) {
      return res.status(400).json({ message: 'Invalid group ID.' });
    }

    const group = await GroupModel.findById(groupId);
    if (!group) {
      return res.status(404).json({ message: 'Group not found.' });
    }

    const membership = await GroupModel.getMembership(groupId, req.user.id);
    if (!membership) {
      return res.status(403).json({ message: 'You are not a member of this group.' });
    }

    const prepared = await prepareValidatedExpense(req, groupId);
    if (prepared.message) {
      return res.status(prepared.status).json({ message: prepared.message });
    }

    const expense = await ExpenseModel.create({
      groupId,
      ...prepared.payload,
    });

    return res.status(201).json({
      message: 'Expense added successfully.',
      expense,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/groups/:id/expenses
 */
async function listGroupExpenses(req, res, next) {
  try {
    const groupId = parsePositiveInt(req.params.id);
    if (!groupId) {
      return res.status(400).json({ message: 'Invalid group ID.' });
    }

    const group = await GroupModel.findById(groupId);
    if (!group) {
      return res.status(404).json({ message: 'Group not found.' });
    }

    const membership = await GroupModel.getMembership(groupId, req.user.id);
    if (!membership) {
      return res.status(403).json({ message: 'You are not a member of this group.' });
    }

    const expenses = await ExpenseModel.findByGroupId(groupId);
    return res.json({ expenses });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/expenses/:id
 */
async function getExpenseById(req, res, next) {
  try {
    const expenseId = parsePositiveInt(req.params.id);
    if (!expenseId) {
      return res.status(400).json({ message: 'Invalid expense ID.' });
    }

    const expense = await ExpenseModel.findById(expenseId);
    if (!expense) {
      return res.status(404).json({ message: 'Expense not found.' });
    }

    const membership = await GroupModel.getMembership(expense.group_id, req.user.id);
    if (!membership) {
      return res.status(403).json({ message: 'You are not a member of this group.' });
    }

    return res.json({ expense });
  } catch (error) {
    return next(error);
  }
}

/**
 * PUT /api/expenses/:id
 */
async function updateExpense(req, res, next) {
  try {
    const expenseId = parsePositiveInt(req.params.id);
    if (!expenseId) {
      return res.status(400).json({ message: 'Invalid expense ID.' });
    }

    const existing = await ExpenseModel.findById(expenseId);
    if (!existing) {
      return res.status(404).json({ message: 'Expense not found.' });
    }

    const membership = await GroupModel.getMembership(existing.group_id, req.user.id);
    if (!membership) {
      return res.status(403).json({ message: 'You are not a member of this group.' });
    }

    const prepared = await prepareValidatedExpense(req, existing.group_id);
    if (prepared.message) {
      return res.status(prepared.status).json({ message: prepared.message });
    }

    const expense = await ExpenseModel.update(expenseId, prepared.payload);
    return res.json({
      message: 'Expense updated successfully.',
      expense,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * DELETE /api/expenses/:id
 */
async function deleteExpense(req, res, next) {
  try {
    const expenseId = parsePositiveInt(req.params.id);
    if (!expenseId) {
      return res.status(400).json({ message: 'Invalid expense ID.' });
    }

    const existing = await ExpenseModel.findById(expenseId);
    if (!existing) {
      return res.status(404).json({ message: 'Expense not found.' });
    }

    const membership = await GroupModel.getMembership(existing.group_id, req.user.id);
    if (!membership) {
      return res.status(403).json({ message: 'You are not a member of this group.' });
    }

    await ExpenseModel.remove(expenseId);
    return res.json({ message: 'Expense deleted successfully.' });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  createExpense,
  listGroupExpenses,
  getExpenseById,
  updateExpense,
  deleteExpense,
};

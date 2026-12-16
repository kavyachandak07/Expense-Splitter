const express = require('express');
const router = express.Router();

const {
    createExpense,
    getExpenses,
    getExpenseById,
    updateExpense,
    deleteExpense
} = require('../controllers/expenseController');
const authenticateToken = require('../middleware/authMiddleware');
const verifyGroupMembership = require('../middleware/groupMemberMiddleware');

// All expense routes require authentication
router.use(authenticateToken);

// Create an expense
router.post(
    '/:groupId/expenses',
    verifyGroupMembership,
    createExpense
);
// Get all expenses in a group
router.get(
    '/:groupId/expenses',
    verifyGroupMembership,
    getExpenses
);
// Get a single expense
router.get(
    '/:groupId/expenses/:expenseId',
    verifyGroupMembership,
    getExpenseById
);
// Update an existing expense
router.put(
    '/:groupId/expenses/:expenseId',
    verifyGroupMembership,
    updateExpense
);
// Delete an expense
router.delete(
    '/:groupId/expenses/:expenseId',
    verifyGroupMembership,
    deleteExpense
);

module.exports = router;
const express = require('express');
const {
  getExpenseById,
  updateExpense,
  deleteExpense,
} = require('../controllers/expenseController');
const { authenticateToken } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(authenticateToken);

router.get('/:id', getExpenseById);
router.put('/:id', updateExpense);
router.delete('/:id', deleteExpense);

module.exports = router;

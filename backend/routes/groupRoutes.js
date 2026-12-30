const express = require('express');
const {
  createGroup,
  listGroups,
  getGroupById,
  addMember,
  removeMember,
} = require('../controllers/groupController');
const {
  createExpense,
  listGroupExpenses,
} = require('../controllers/expenseController');
const { authenticateToken } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(authenticateToken);

router.post('/', createGroup);
router.get('/', listGroups);
router.get('/:id', getGroupById);
router.post('/:id/members', addMember);
router.delete('/:id/members/:userId', removeMember);
router.post('/:id/expenses', createExpense);
router.get('/:id/expenses', listGroupExpenses);

module.exports = router;

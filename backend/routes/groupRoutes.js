const express = require('express');
const {
  createGroup,
  listGroups,
  getGroupById,
  addMember,
  removeMember,
} = require('../controllers/groupController');
const { authenticateToken } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(authenticateToken);

router.post('/', createGroup);
router.get('/', listGroups);
router.get('/:id', getGroupById);
router.post('/:id/members', addMember);
router.delete('/:id/members/:userId', removeMember);

module.exports = router;

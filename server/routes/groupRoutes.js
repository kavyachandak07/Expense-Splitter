const express = require('express');
const {
  createGroup,
  listGroups,
  getGroupById,
  addGroupMember,
} = require('../controllers/groupController');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);

router.get('/', listGroups);
router.post('/', createGroup);
router.get('/:id', getGroupById);
router.post('/:id/members', addGroupMember);

module.exports = router;

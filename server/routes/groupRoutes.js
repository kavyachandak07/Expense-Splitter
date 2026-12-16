const express = require('express');
const { 
    createGroup,
    getGroups,
    getGroupById,
    addGroupMember,
    removeGroupMember
} = require('../controllers/groupController');
const authenticateToken = require('../middleware/authMiddleware');

const router = express.Router();

// All group routes require authentication
router.use(authenticateToken);

router.post('/', createGroup);
router.get('/', getGroups);
router.get('/:groupId', getGroupById);
router.post('/:groupId/members', addGroupMember);
router.delete('/:groupId/members/:userId', removeGroupMember);

module.exports = router;
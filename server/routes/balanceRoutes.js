const express = require('express');
const authenticateToken = require('../middleware/authMiddleware');
const verifyGroupMembership = require('../middleware/groupMemberMiddleware');
const { getGroupBalances } = require('../controllers/balanceController');

const router = express.Router();

router.use(authenticateToken);

router.get(
    '/:groupId/balances',
    verifyGroupMembership,
    getGroupBalances
);

module.exports = router;
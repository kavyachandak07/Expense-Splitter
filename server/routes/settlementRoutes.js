const express = require('express');
const authenticateToken = require('../middleware/authMiddleware');
const verifyGroupMembership = require('../middleware/groupMemberMiddleware');
const {
    getSettlementPlan,
    recordSettlement
} = require('../controllers/settlementController');

const router = express.Router();

router.use(authenticateToken);

router.get(
    '/:groupId/settlement-plan',
    verifyGroupMembership,
    getSettlementPlan
);
router.post(
    '/:groupId/settlements',
    verifyGroupMembership,
    recordSettlement
);

module.exports = router;
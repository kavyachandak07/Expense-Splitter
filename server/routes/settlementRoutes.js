const express = require('express');
const {
  getSettleUpSummary,
  recordSettlement,
  deleteSettlement,
} = require('../controllers/settlementController');
const { requireAuth } = require('../middleware/auth');

const router = express.Router({ mergeParams: true });

router.use(requireAuth);

router.get('/settle-up', getSettleUpSummary);
router.post('/settlements', recordSettlement);
router.delete('/settlements/:settlementId', deleteSettlement);

module.exports = router;

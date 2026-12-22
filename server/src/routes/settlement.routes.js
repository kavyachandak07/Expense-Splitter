const express = require("express");
const c = require("../controllers/settlement.controller");

const router = express.Router({ mergeParams: true });

router.post("/", c.create);
router.get("/", c.list);
router.post("/:settlementId/confirm", c.confirm);
router.post("/:settlementId/reject", c.reject);
router.post("/:settlementId/cancel", c.cancel);
router.delete("/:settlementId", c.remove);

module.exports = router;
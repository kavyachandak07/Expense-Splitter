const { Router } = require("express");
const groups = require("../controllers/group.controller");
const invites = require("../controllers/invite.controller");
const { otpLimiter } = require("../middleware/rateLimit");
const expenseRoutes = require("./expense.routes");
const expenseController = require("../controllers/expense.controller");
const settlementRoutes = require("./settlement.routes");
const settlementController = require("../controllers/settlement.controller");
const exportController = require("../controllers/export.controller");
const upiController = require("../controllers/upi.controller");
const router = Router();

router.use("/:groupId/settlements", settlementRoutes);
router.get("/:groupId/settle-plan", settlementController.plan);
router.get("/:groupId/balances/pairwise", settlementController.pairwise);

router.get("/", groups.list);
router.post("/", groups.create);
router.get("/:id", groups.getOne);
router.post("/:id/members", groups.addMember);
router.delete("/:id/members/:memberId", groups.removeMember);
router.delete("/:id", groups.remove);

router.post("/:id/invites", otpLimiter, invites.create);
router.get("/:id/invites", invites.list);
router.delete("/:id/invites/:inviteId", invites.cancel);

router.patch("/:id", groups.update);
router.post("/:id/leave", groups.leave);
router.post("/:id/transfer-ownership", groups.transferOwnership);

router.use("/:groupId/expenses", expenseRoutes);
router.get("/:groupId/balances", expenseController.balances);
router.get("/:groupId/summary", expenseController.summary);

router.get("/:groupId/upi-links", upiController.links);
router.get("/:groupId/export.csv", exportController.csv);

module.exports = router;
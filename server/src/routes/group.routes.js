const { Router } = require("express");
const groups = require("../controllers/group.controller");
const invites = require("../controllers/invite.controller");
const { otpLimiter } = require("../middleware/rateLimit");
const router = Router();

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

module.exports = router;
const { Router } = require("express");
const invites = require("../controllers/invite.controller");
const requireAuth = require("../middleware/auth");
const { authLimiter } = require("../middleware/rateLimit");

const router = Router();

router.get("/", requireAuth, invites.inbox);
router.post("/:id/accept", requireAuth, invites.accept);
router.post("/:id/decline", requireAuth, invites.decline);

router.get("/:token", authLimiter, invites.preview);

module.exports = router;
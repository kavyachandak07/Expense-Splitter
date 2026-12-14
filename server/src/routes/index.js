
const { Router } = require("express");
const requireAuth = require("../middleware/auth");
const { health } = require("../controllers/health.controller");

const router = Router();

router.get("/health", health);
router.use("/auth", require("./auth.routes"));
router.use("/invites", require("./invite.routes"));
router.use("/groups", requireAuth, require("./group.routes")); 
router.use("/users", requireAuth, require("./user.routes"));

module.exports = router;
const { Router } = require("express");
const requireAuth = require("../middleware/auth");
const { health } = require("../controllers/health.controller");
const realtime = require("../services/realtime");

const router = Router();

// Render checks this frequently. A sleeping database should not restart Node.
router.get("/live", (_req, res) => res.json({ status: "ok" }));
router.get("/health", health);
router.get("/reminders/unsubscribe", require("../controllers/reminder.controller").unsubscribe);
router.use("/auth", require("./auth.routes"));
router.use("/invites", require("./invite.routes"));
router.use("/groups", requireAuth, require("./group.routes"));
router.use("/users", requireAuth, require("./user.routes"));
router.use(realtime.autoNotify);
router.get("/events", requireAuth, realtime.stream);

module.exports = router;

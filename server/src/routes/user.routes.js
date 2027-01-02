const { Router } = require("express");
const user = require("../controllers/user.controller");
const { authLimiter } = require("../middleware/rateLimit");
const profileController = require("../controllers/profile.controller");
const upiController = require("../controllers/upi.controller");
const reminderController = require("../controllers/reminder.controller");
const router = Router();

router.get("/me", user.me);
router.patch("/me", user.updateMe);
router.post("/me/change-password", authLimiter, user.changePassword);
router.post("/me/logout-all", user.logoutAll);
router.delete("/me", authLimiter, user.deleteMe);
router.get("/me/upi", upiController.get);
router.put("/me/upi", upiController.set);
router.delete("/me/upi", upiController.clear);

router.get("/me/name", profileController.status);
router.patch("/me/name", profileController.change);

router.get("/me/reminders", reminderController.get);
router.put("/me/reminders", reminderController.set);

module.exports = router;
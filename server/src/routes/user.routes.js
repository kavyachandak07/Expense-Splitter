const { Router } = require("express");
const user = require("../controllers/user.controller");
const { authLimiter } = require("../middleware/rateLimit");

const router = Router();

router.get("/me", user.me);
router.patch("/me", user.updateMe);
router.post("/me/change-password", authLimiter, user.changePassword);
router.post("/me/logout-all", user.logoutAll);
router.delete("/me", authLimiter, user.deleteMe);

module.exports = router;
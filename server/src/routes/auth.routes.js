const { Router } = require("express");
const auth = require("../controllers/auth.controller");
const requireAuth = require("../middleware/auth");
const { authLimiter, otpLimiter } = require("../middleware/rateLimit");

const router = Router();

router.post("/signup", authLimiter, auth.signup);
router.post("/verify-email", authLimiter, auth.verifyEmail);
router.post("/resend-otp", otpLimiter, auth.resendOtp);
router.post("/login", authLimiter, auth.login);
router.post("/forgot-password", otpLimiter, auth.forgotPassword);
router.post("/reset-password", authLimiter, auth.resetPassword);
router.post("/refresh", auth.refresh);
router.post("/logout", auth.logout);
router.get("/me", requireAuth, auth.me);

module.exports = router;
const authService = require("../services/auth.service");
const tokenService = require("../services/token.service");
const validator = require("../validators/auth.validator");
const { REFRESH_COOKIE, setRefreshCookie, clearRefreshCookie } = require("../utils/cookies");

async function startSession(req, res, user) {
  const { accessToken, refreshToken } = await tokenService.createSession(user, req.headers["user-agent"]);
  setRefreshCookie(res, refreshToken);
  res.json({ accessToken, user: authService.publicUser(user) });
}

async function signup(req, res) {
  const data = validator.validateSignup(req.body);
  await authService.signup(data);
  res.status(201).json({ message: "We sent a 6-digit code to your email", email: data.email });
}

async function verifyEmail(req, res) {
  const user = await authService.verifyEmail(validator.validateVerifyEmail(req.body));
  await startSession(req, res, user);
}

async function resendOtp(req, res) {
  await authService.resendOtp(validator.validateResendOtp(req.body));
  res.json({ message: "If the account exists, a new code has been sent" });
}

async function login(req, res) {
  const user = await authService.login(validator.validateLogin(req.body));
  await startSession(req, res, user);
}

async function forgotPassword(req, res) {
  await authService.forgotPassword(validator.validateForgotPassword(req.body));
  res.json({ message: "If an account exists for this email, we sent a reset code" });
}

async function resetPassword(req, res) {
  await authService.resetPassword(validator.validateResetPassword(req.body));
  clearRefreshCookie(res);
  res.json({ message: "Password updated. Please log in with your new password." });
}

async function refresh(req, res) {
  try {
    const { accessToken, refreshToken, user } = await tokenService.rotateSession(
      req.cookies?.[REFRESH_COOKIE],
      req.headers["user-agent"]
    );
    setRefreshCookie(res, refreshToken);
    res.json({ accessToken, user: authService.publicUser(user) });
  } catch (err) {
    clearRefreshCookie(res);
    throw err;
  }
}

async function logout(req, res) {
  await tokenService.revokeSession(req.cookies?.[REFRESH_COOKIE]);
  clearRefreshCookie(res);
  res.json({ message: "Logged out" });
}

function me(req, res) {
  res.json({ user: authService.publicUser(req.user) });
}

module.exports = { signup, verifyEmail, resendOtp, login, forgotPassword, resetPassword, refresh, logout, me };
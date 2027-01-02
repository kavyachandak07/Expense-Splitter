const userService = require("../services/user.service");
const tokenService = require("../services/token.service");
const validator = require("../validators/user.validator");
const { setRefreshCookie, clearRefreshCookie } = require("../utils/cookies");

async function me(req, res) {
  res.json({ user: await userService.getProfile(req.user.id) });
}

async function updateMe(req, res) {
  const user = await userService.updateProfile(req.user.id, validator.validateUpdateProfile(req.body));
  res.json({ user });
}

async function changePassword(req, res) {
  const { accessToken, refreshToken } = await userService.changePassword(
    req.user.id,
    req.headers["user-agent"],
    validator.validateChangePassword(req.body)
  );
  setRefreshCookie(res, refreshToken);
  res.json({ accessToken, message: "Password changed. Other devices were logged out." });
}

async function logoutAll(req, res) {
  await tokenService.revokeAllSessions(req.user.id);
  clearRefreshCookie(res);
  res.json({ message: "Logged out of all devices" });
}

async function deleteMe(req, res) {
  const { password } = validator.validateDeleteAccount(req.body);
  await userService.deleteAccount(req.user.id, password);
  clearRefreshCookie(res);
  res.json({ message: "Account deleted" });
}

module.exports = { me, updateMe, changePassword, logoutAll, deleteMe };
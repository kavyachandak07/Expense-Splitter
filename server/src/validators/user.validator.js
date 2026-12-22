const { badRequest } = require("../utils/HttpError");
const { cleanName, checkPassword, anyPassword } = require("./auth.validator");

function validateUpdateProfile(body = {}) {
  return { name: cleanName(body.name) };
}

function validateChangePassword(body = {}) {
  const currentPassword = anyPassword(body.currentPassword);
  const newPassword = checkPassword(body.newPassword);
  if (currentPassword === newPassword) {
    throw badRequest("New password must be different from the current one");
  }
  return { currentPassword, newPassword };
}

function validateDeleteAccount(body = {}) {
  return { password: anyPassword(body.password) };
}

module.exports = { validateUpdateProfile, validateChangePassword, validateDeleteAccount };
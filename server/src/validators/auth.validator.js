const { badRequest } = require("../utils/HttpError");

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function cleanEmail(value) {
  const email = String(value ?? "").trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 254) throw badRequest("A valid email is required");
  return email;
}

function cleanName(value) {
  const name = String(value ?? "").trim();
  if (name.length < 2 || name.length > 50) throw badRequest("Name must be 2 to 50 characters");
  return name;
}

function checkPassword(value) {
  const password = String(value ?? "");
  if (password.length < 8 || Buffer.byteLength(password, "utf8") > 72) throw badRequest("Password must be at least 8 characters and at most 72 bytes");
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    throw badRequest("Password must contain at least one letter and one number");
  }
  return password;
}

function anyPassword(value) {
  const password = String(value ?? "");
  if (!password) throw badRequest("Password is required");
  return password;
}

function cleanOtp(value) {
  const otp = String(value ?? "").trim();
  if (!/^\d{6}$/.test(otp)) throw badRequest("Code must be 6 digits");
  return otp;
}

module.exports = {
  cleanEmail,
  cleanName,
  checkPassword,
  anyPassword,
  validateSignup: (body = {}) => ({
    name: cleanName(body.name),
    email: cleanEmail(body.email),
    password: checkPassword(body.password),
  }),
  validateVerifyEmail: (body = {}) => ({
    email: cleanEmail(body.email),
    otp: cleanOtp(body.otp),
    password: anyPassword(body.password),
  }),
  validateLogin: (body = {}) => ({
    email: cleanEmail(body.email),
    password: anyPassword(body.password),
  }),
  validateResendOtp: (body = {}) => ({
    email: cleanEmail(body.email),
    purpose: body.purpose === "RESET_PASSWORD" ? "RESET_PASSWORD" : "VERIFY_EMAIL",
  }),
  validateForgotPassword: (body = {}) => ({ email: cleanEmail(body.email) }),
  validateResetPassword: (body = {}) => ({
    email: cleanEmail(body.email),
    otp: cleanOtp(body.otp),
    newPassword: checkPassword(body.newPassword),
  }),
};
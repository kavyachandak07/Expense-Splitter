const crypto = require("crypto");
const { otpSecret } = require("../config/env");

function generateOtp() {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, "0");
}

function hashOtp(userId, purpose, otp) {
  return crypto.createHmac("sha256", otpSecret).update(`${userId}:${purpose}:${otp}`).digest("hex");
}

function generateRefreshToken() {
  return crypto.randomBytes(48).toString("hex");
}

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function safeEqual(a, b) {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

function generateInviteToken() {
  return crypto.randomBytes(32).toString("base64url");
}

module.exports = { generateOtp, hashOtp, generateRefreshToken, hashToken, safeEqual,generateInviteToken };
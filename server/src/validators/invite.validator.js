const { badRequest } = require("../utils/HttpError");
const { cleanEmail } = require("./auth.validator");

function validateInvite(body = {}) {
  return { email: cleanEmail(body.email) };
}

function validateToken(value) {
  const token = String(value ?? "");
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw badRequest("Invalid invite link");
  return token;
}

module.exports = { validateInvite, validateToken };
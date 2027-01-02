const { badRequest } = require("../utils/HttpError");

function validateName(body = {}) {
  if (typeof body.name !== "string") throw badRequest("name is required");
  const name = body.name.replace(/\s+/g, " ").trim();
  if (name.length < 3) throw badRequest("Name must be at least 3 characters");
  if (name.length > 50) throw badRequest("Name can be at most 50 characters");
  if (/[\u0000-\u001f\u007f<>]/.test(name)) throw badRequest("Name has characters that are not allowed");
  return name;
}

module.exports = { validateName };
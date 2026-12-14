const { badRequest } = require("../utils/HttpError");
const { cleanEmail } = require("./auth.validator");

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseId(value, label = "id") {
  const id = String(value ?? "");
  if (!UUID_RE.test(id)) throw badRequest(`Invalid ${label}`);
  return id.toLowerCase();
}

function validateCreateGroup(body = {}) {
  const name = String(body.name ?? "").trim();
  if (name.length < 1 || name.length > 60) throw badRequest("Group name must be 1 to 60 characters");

  const raw = Array.isArray(body.memberEmails) ? body.memberEmails : [];
  if (raw.length > 50) throw badRequest("A group can have at most 50 members");

  const memberEmails = [...new Set(raw.map(cleanEmail))]; 
  return { name, memberEmails };
}

function validateAddMember(body = {}) {
  return { email: cleanEmail(body.email) };
}

function validateUpdateGroup(body = {}) {
  const data = {};

  if (body.name !== undefined) {
    const name = String(body.name).trim();
    if (name.length < 1 || name.length > 60) throw badRequest("Group name must be 1 to 60 characters");
    data.name = name;
  }

  if (body.description !== undefined) {
    const description = body.description === null ? "" : String(body.description).trim();
    if (description.length > 200) throw badRequest("Description must be at most 200 characters");
    data.description = description || null;
  }

  if (Object.keys(data).length === 0) throw badRequest("Nothing to update. Send name and/or description.");
  return data;
}

function validateTransfer(body = {}) {
  return { memberId: parseId(body.memberId, "member id") };
}

module.exports = { parseId, validateCreateGroup, validateAddMember, validateUpdateGroup, validateTransfer };

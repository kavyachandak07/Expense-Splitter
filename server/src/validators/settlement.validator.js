const { badRequest } = require("../utils/HttpError");
const { parseId, cleanDate, cleanNote } = require("./expense.validator");

const STATUSES = ["PENDING", "CONFIRMED", "REJECTED", "CANCELLED"];

function cleanUtr(value) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string" && typeof value !== "number") throw badRequest("utr must be text");
  const s = String(value).replace(/\s+/g, "");
  if (!/^\d{12}$/.test(s)) throw badRequest("The UPI transaction id must be exactly 12 digits");
  return s;
}

function validateCreateSettlement(body = {}) {
  if (body.toMemberId === undefined) throw badRequest("toMemberId is required");
  if (typeof body.amount !== "number") throw badRequest("amount is required and must be a number of paise");
  const out = {
    toMemberId: parseId(body.toMemberId, "toMemberId"),
    amount: body.amount,
    note: body.note === undefined ? null : cleanNote(body.note),
    utr: cleanUtr(body.utr),
    settledAt: body.settledAt === undefined ? new Date() : cleanDate(body.settledAt, "settledAt"),
  };
  if (body.fromMemberId !== undefined) out.fromMemberId = parseId(body.fromMemberId, "fromMemberId");
  return out;
}

function validateSettlementList(q = {}) {
  const page = q.page === undefined ? 1 : Number(q.page);
  const limit = q.limit === undefined ? 20 : Number(q.limit);
  if (!Number.isInteger(page) || page < 1) throw badRequest("page must be 1 or more");
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw badRequest("limit must be between 1 and 100");
  const out = { page, limit };
  if (q.memberId !== undefined) out.memberId = parseId(q.memberId, "memberId");
  if (q.status !== undefined) {
    const st = String(q.status).toUpperCase();
    if (!STATUSES.includes(st)) throw badRequest(`status must be one of: ${STATUSES.join(", ")}`);
    out.status = st;
  }
  return out;
}

function validateReject(body = {}) {
  return { reason: body.reason === undefined || body.reason === null || body.reason === "" ? null : cleanNote(body.reason) };
}

module.exports = { validateCreateSettlement, validateSettlementList, validateReject, cleanUtr };
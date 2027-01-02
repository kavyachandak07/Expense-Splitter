const { badRequest } = require("../utils/HttpError");

const SPLIT_TYPES = ["EQUAL", "EXACT", "PERCENTAGE"];
const CATEGORIES = ["general", "food", "groceries", "travel", "rent", "utilities", "entertainment", "shopping", "health", "other"];
const SORTS = ["date_desc", "date_asc", "amount_desc", "amount_asc"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseId(value, label = "id") {
  if (typeof value !== "string" || !UUID.test(value)) throw badRequest(`Invalid ${label}`);
  return value.toLowerCase();
}

function cleanDescription(v) {
  if (typeof v !== "string") throw badRequest("description is required");
  const d = v.replace(/\s+/g, " ").trim();
  if (d.length < 1 || d.length > 120) throw badRequest("description must be 1 to 120 characters");
  return d;
}

function cleanCategory(v) {
  if (typeof v !== "string") throw badRequest("category must be text");
  const c = v.trim().toLowerCase();
  if (!CATEGORIES.includes(c)) throw badRequest(`category must be one of: ${CATEGORIES.join(", ")}`);
  return c;
}

function cleanNote(v) {
  if (v === null || v === "") return null;
  if (typeof v !== "string") throw badRequest("note must be text");
  const n = v.trim();
  if (n.length > 500) throw badRequest("note must be at most 500 characters");
  return n || null;
}

function cleanDate(v, label = "expenseDate") {
  const d = new Date(v);
  if (typeof v !== "string" || Number.isNaN(d.getTime())) throw badRequest(`${label} must be a valid date like 2026-12-14`);
  if (d.getFullYear() < 2000) throw badRequest(`${label} is too far in the past`);
  if (d.getTime() > Date.now() + 24 * 60 * 60 * 1000) throw badRequest(`${label} cannot be in the future`);
  return d;
}

function cleanIdList(v, label) {
  if (!Array.isArray(v) || v.length > 100) throw badRequest(`${label} must be a list of member ids`);
  return v.map((x) => parseId(x, "member id"));
}

function cleanSplits(v) {
  if (!Array.isArray(v) || v.length === 0 || v.length > 100) throw badRequest("splits must be a non-empty list");
  return v.map((s) => {
    if (!s || typeof s !== "object") throw badRequest("Each split must be an object");
    const out = { memberId: parseId(s.memberId, "member id") };
    if (s.amount !== undefined) out.amount = s.amount;
    if (s.percent !== undefined) out.percent = s.percent;
    return out;
  });
}

function validateCreateExpense(body = {}) {
  const splitType = typeof body.splitType === "string" ? body.splitType.toUpperCase() : "EQUAL";
  if (!SPLIT_TYPES.includes(splitType)) throw badRequest("splitType must be EQUAL, EXACT or PERCENTAGE");
  if (typeof body.amount !== "number") throw badRequest("amount is required and must be a number of paise");

  const out = {
    description: cleanDescription(body.description),
    amount: body.amount,
    splitType,
    category: body.category === undefined ? "general" : cleanCategory(body.category),
    note: body.note === undefined ? null : cleanNote(body.note),
    expenseDate: body.expenseDate === undefined ? new Date() : cleanDate(body.expenseDate),
  };
  if (body.paidById !== undefined) out.paidById = parseId(body.paidById, "paidById");
  if (body.memberIds !== undefined) out.memberIds = cleanIdList(body.memberIds, "memberIds");
  if (splitType !== "EQUAL") out.splits = cleanSplits(body.splits);
  return out;
}

function validateUpdateExpense(body = {}) {
  const out = {};
  if (body.description !== undefined) out.description = cleanDescription(body.description);
  if (body.category !== undefined) out.category = cleanCategory(body.category);
  if (body.note !== undefined) out.note = cleanNote(body.note);
  if (body.expenseDate !== undefined) out.expenseDate = cleanDate(body.expenseDate);
  if (body.paidById !== undefined) out.paidById = parseId(body.paidById, "paidById");
  if (body.amount !== undefined) {
    if (typeof body.amount !== "number") throw badRequest("amount must be a number of paise");
    out.amount = body.amount;
  }
  if (body.splitType !== undefined) {
    const t = typeof body.splitType === "string" ? body.splitType.toUpperCase() : "";
    if (!SPLIT_TYPES.includes(t)) throw badRequest("splitType must be EQUAL, EXACT or PERCENTAGE");
    out.splitType = t;
  }
  if (body.memberIds !== undefined) out.memberIds = cleanIdList(body.memberIds, "memberIds");
  if (body.splits !== undefined) out.splits = cleanSplits(body.splits);
  if (Object.keys(out).length === 0) throw badRequest("Send at least one field to change");
  return out;
}

function validateListQuery(q = {}) {
  const page = q.page === undefined ? 1 : Number(q.page);
  const limit = q.limit === undefined ? 20 : Number(q.limit);
  if (!Number.isInteger(page) || page < 1) throw badRequest("page must be 1 or more");
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw badRequest("limit must be between 1 and 100");

  const out = { page, limit, sort: "date_desc" };
  if (q.sort !== undefined) {
    if (!SORTS.includes(q.sort)) throw badRequest(`sort must be one of: ${SORTS.join(", ")}`);
    out.sort = q.sort;
  }
  if (q.category !== undefined) out.category = cleanCategory(q.category);
  if (q.search !== undefined) {
    if (typeof q.search !== "string" || q.search.length > 60) throw badRequest("search must be at most 60 characters");
    if (q.search.trim()) out.search = q.search.trim();
  }
  if (q.paidById !== undefined) out.paidById = parseId(q.paidById, "paidById");
  if (q.memberId !== undefined) out.memberId = parseId(q.memberId, "memberId");
  if (q.from !== undefined) out.from = new Date(cleanDate(q.from, "from"));
  if (q.to !== undefined) {
    const t = cleanDate(q.to, "to");
    t.setUTCHours(23, 59, 59, 999);
    out.to = t;
  }
  return out;
}

module.exports = { CATEGORIES, parseId, cleanDate, cleanNote, validateCreateExpense, validateUpdateExpense, validateListQuery };

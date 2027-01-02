const service = require("../services/expense.service");
const v = require("../validators/expense.validator");

const gid = (req) => v.parseId(req.params.groupId, "group id");
const eid = (req) => v.parseId(req.params.expenseId, "expense id");

exports.create = async (req, res) => {
  const expense = await service.createExpense(req.user.id, gid(req), v.validateCreateExpense(req.body));
  res.status(201).json({ expense });
};

exports.preview = async (req, res) => {
  res.json({ preview: await service.previewSplit(req.user.id, gid(req), v.validateCreateExpense(req.body)) });
};

exports.list = async (req, res) => {
  res.json(await service.listExpenses(req.user.id, gid(req), v.validateListQuery(req.query)));
};

exports.get = async (req, res) => {
  res.json({ expense: await service.getExpense(req.user.id, gid(req), eid(req)) });
};

exports.update = async (req, res) => {
  const changes = v.validateUpdateExpense(req.body);
  res.json({ expense: await service.updateExpense(req.user.id, gid(req), eid(req), changes) });
};

exports.remove = async (req, res) => {
  await service.deleteExpense(req.user.id, gid(req), eid(req));
  res.json({ message: "Expense deleted" });
};

exports.balances = async (req, res) => {
  res.json(await service.getBalances(req.user.id, gid(req)));
};

exports.summary = async (req, res) => {
  res.json(await service.getSummary(req.user.id, gid(req)));
};

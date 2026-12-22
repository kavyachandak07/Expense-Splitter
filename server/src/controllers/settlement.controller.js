const service = require("../services/settlement.service");
const { parseId } = require("../validators/expense.validator");
const v = require("../validators/settlement.validator");

const gid = (req) => parseId(req.params.groupId, "group id");
const sid = (req) => parseId(req.params.settlementId, "settlement id");

exports.plan = async (req, res) => {
  res.json(await service.getSettlePlan(req.user.id, gid(req)));
};

exports.pairwise = async (req, res) => {
  res.json(await service.getPairwise(req.user.id, gid(req)));
};

exports.create = async (req, res) => {
  const settlement = await service.recordSettlement(req.user.id, gid(req), v.validateCreateSettlement(req.body));
  res.status(201).json({ settlement });
};

exports.list = async (req, res) => {
  res.json(await service.listSettlements(req.user.id, gid(req), v.validateSettlementList(req.query)));
};

exports.remove = async (req, res) => {
  await service.deleteSettlement(req.user.id, gid(req), sid(req));
  res.json({ message: "Settlement removed" });
};

exports.confirm = async (req, res) => {
  res.json({ settlement: await service.confirmSettlement(req.user.id, gid(req), sid(req)) });
};

exports.reject = async (req, res) => {
  res.json({ settlement: await service.rejectSettlement(req.user.id, gid(req), sid(req), v.validateReject(req.body).reason) });
};

exports.cancel = async (req, res) => {
  res.json({ settlement: await service.cancelSettlement(req.user.id, gid(req), sid(req)) });
};
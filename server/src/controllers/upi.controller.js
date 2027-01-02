const service = require("../services/upi.service");
const { validateUpiId } = require("../validators/upi.validator");
const { parseId } = require("../validators/expense.validator");

exports.get = async (req, res) => res.json(await service.getMyUpi(req.user.id));
exports.set = async (req, res) => res.json(await service.setMyUpi(req.user.id, validateUpiId(req.body)));
exports.clear = async (req, res) => {
  await service.clearMyUpi(req.user.id);
  res.json({ message: "UPI id removed" });
};
exports.links = async (req, res) => res.json(await service.getUpiLinks(req.user.id, parseId(req.params.groupId, "group id")));
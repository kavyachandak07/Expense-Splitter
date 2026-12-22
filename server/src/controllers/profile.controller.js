const service = require("../services/profile.service");
const { validateName } = require("../validators/profile.validator");

exports.status = async (req, res) => res.json(await service.getNameStatus(req.user.id));
exports.change = async (req, res) => res.json(await service.changeMyName(req.user.id, validateName(req.body)));
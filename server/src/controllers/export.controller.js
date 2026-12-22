const service = require("../services/export.service");
const { parseId } = require("../validators/expense.validator");
const { badRequest } = require("../utils/HttpError");

exports.csv = async (req, res) => {
  const type = req.query.type === undefined ? "expenses" : String(req.query.type);
  if (!service.TYPES.includes(type)) throw badRequest(`type must be one of: ${service.TYPES.join(", ")}`);
  const { csv, filename } = await service.exportCsv(req.user.id, parseId(req.params.groupId, "group id"), type);
  res.set({
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="${filename}"`,
    "Cache-Control": "no-store",
  });
  res.send("\uFEFF" + csv);
};
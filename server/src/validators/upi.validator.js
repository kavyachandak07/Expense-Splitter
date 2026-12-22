const { badRequest } = require("../utils/HttpError");
const { isValidUpiId } = require("../utils/upi");

function validateUpiId(body = {}) {
  if (typeof body.upiId !== "string") throw badRequest("upiId is required, for example hemant@okaxis");
  const upiId = body.upiId.trim();
  if (!isValidUpiId(upiId)) throw badRequest("That does not look like a UPI id. It should look like name@bank");
  return upiId;
}

module.exports = { validateUpiId };
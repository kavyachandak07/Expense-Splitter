const { formatPaise } = require("./money");

const VPA = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,63}@[a-zA-Z][a-zA-Z0-9]{1,31}$/;

const isValidUpiId = (v) => typeof v === "string" && VPA.test(v);

function buildUpiLink({ upiId, payeeName, amountPaise, note }) {
  const params = [
    `pa=${upiId}`,
    `pn=${encodeURIComponent(String(payeeName).slice(0, 60))}`,
    `am=${formatPaise(amountPaise)}`,
    "cu=INR",
  ];
  if (note) params.push(`tn=${encodeURIComponent(String(note).slice(0, 60))}`);
  return `upi://pay?${params.join("&")}`;
}

module.exports = { isValidUpiId, buildUpiLink };
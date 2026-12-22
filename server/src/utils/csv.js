function escapeCell(value) {
  if (value === null || value === undefined) return "";
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

function toCsv(rows) {
  return rows.map((row) => row.map(escapeCell).join(",")).join("\r\n") + "\r\n";
}

// A file name that is safe on every system: letters, digits, dash and underscore only
function safeFileName(name) {
  const slug = String(name).normalize("NFKD").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return slug || "group";
}

module.exports = { escapeCell, toCsv, safeFileName };
function notFound(req, res) {
  res.status(404).json({ error: `Route not found` });
}

function errorHandler(err, req, res, next) {
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Invalid JSON in request body" });
  }
  if (err.type === "entity.too.large") {
    return res.status(413).json({ error: "Request body is too large" });
  }
  if (err.status && err.status < 500) {
    return res.status(err.status).json({ error: err.message, ...(err.extra || {}) });
  }

  console.error("Request failed", err.name, err.code);
  res.status(500).json({ error: "Something went wrong on the server" });
}

module.exports = { notFound, errorHandler };
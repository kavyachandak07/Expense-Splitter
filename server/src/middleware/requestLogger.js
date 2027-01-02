function requestLogger(req, res, next) {
  const start = Date.now();
  res.on("finish", () => {
    console.log(`${req.method} ${req.route?.path || "unmatched"} → ${res.statusCode} (${Date.now() - start} ms)`);
  });
  next();
}

module.exports = requestLogger;

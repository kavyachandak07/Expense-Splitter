const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");
const { clientUrl, isProd } = require("./config/env");
const requestLogger = require("./middleware/requestLogger");
const { notFound, errorHandler } = require("./middleware/errorHandler");
const routes = require("./routes");

const app = express();

app.set("trust proxy", 1);
app.use(helmet());
app.use(cors({ origin: clientUrl, credentials: true }));
app.use((req, res, next) => {
  if (isProd && !["GET", "HEAD", "OPTIONS"].includes(req.method) && req.get("origin") !== clientUrl)
    return res.status(403).json({ error: "Invalid request origin" });
  res.set("Cache-Control", "no-store");
  next();
});
app.use(express.json({ limit: "10kb" }));
app.use(cookieParser());
app.use(requestLogger);

app.use("/api", routes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
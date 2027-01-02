const prisma = require("../config/db");

async function health(req, res) {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: "ok", database: "connected" });
  } catch (err) {
    console.error("Database health check failed", err.code || err.errorCode || err.name);
    res.status(503).json({ status: "error", database: "disconnected" });
  }
}

module.exports = { health };

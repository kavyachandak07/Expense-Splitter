const express = require("express");
const cors = require("cors");
require("dotenv").config();
const prisma = require("./lib/prisma");

const app = express();
const PORT = process.env.PORT || 5000;
const BASE_URL = `http://localhost:${PORT}`;

app.use(cors());
app.use(express.json());

app.use((req, res, next) => {
  const start = Date.now();
  res.on("finish", () => {
    console.log(`${req.method} ${req.originalUrl} → ${res.statusCode} (${Date.now() - start} ms)`);
  });
  next();
});

app.get("/api/health", async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: "ok", server: "running", database: "connected" });
  } catch (err) {
    res.status(500).json({ status: "error", server: "running", database: "disconnected" });
  }
});

function getDatabaseInfo() {
  try {
    const url = new URL(process.env.DATABASE_URL);
    return { host: url.hostname, name: url.pathname.slice(1) };
  } catch {
    return null;
  }
}

async function checkDatabase() {
  const info = getDatabaseInfo();

  if (!info) {
    console.log("Database:DATABASE_URL is missing or invalid in server/.env");
    return;
  }

  console.log(`Database:connecting to "${info.name}" at ${info.host}`);
  const start = Date.now();

  try {
    await prisma.$queryRaw`SELECT 1`;
    console.log(`Database: connected (${Date.now() - start} ms)`);
  } catch (err) {
    console.log("Database:connection FAILED");
    console.log(`  Error code      : ${err.errorCode || err.code || "unknown"}`);
    console.log(`  Message         : ${err.message.trim().split("\n").pop()}`);
    
  }
}

const server = app.listen(PORT, async () => {
  console.log("Expense Splitter API: starting");
  console.log(` Server          : running on ${BASE_URL}`);
  console.log(` Health check    : ${BASE_URL}/api/health`);
  await checkDatabase();
  console.log("");
});

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.log(`Port ${PORT} is already in use`);
  } else {
    console.log("Server error:", err.message);
  }
  process.exit(1);
});

process.on("SIGINT", async () => {
  await prisma.$disconnect();
  console.log("Stopped");
  process.exit(0);
});
const env = require("./config/env"); 
const app = require("./app");
const prisma = require("./config/db");
const { verifyMailer } = require("./services/mail.service");

const BASE_URL = `http://localhost:${env.port}`;

async function checkDatabase() {
  const start = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    console.log(`Database:connected (${Date.now() - start} ms)`);
  } catch (err) {
    console.log("Database: connection FAILED");
    console.log(`  ${err.message.trim().split("\n").pop()}`);
    console.log("  Tips: try again, use mobile hotspot, check DATABASE_URL ends with ?sslmode=require");
  }
}

const server = app.listen(env.port, async () => {
  console.log(`Server: ${BASE_URL}`);
  console.log(`checking : ${BASE_URL}/api/health`);

  await checkDatabase();
  const mail = await verifyMailer();
  console.log(mail.ok ? "Email (SMTP):ready" : `Email (SMTP):${mail.reason}`);
});

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.log(`Port ${env.port} is already in use. Close the other server first.`);
  } else {
    console.log("Server error:", err.message);
  }
  process.exit(1);
});

async function shutdown() {
  console.log("\nShutting down...");
  server.close();
  await prisma.$disconnect();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
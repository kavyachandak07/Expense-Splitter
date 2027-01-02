const test = require("node:test");
const assert = require("node:assert/strict");
Object.assign(process.env, {
  NODE_ENV: "production", DATABASE_URL: "postgresql://localhost/test",
  JWT_ACCESS_SECRET: "a".repeat(48), OTP_SECRET: "b".repeat(48), CRON_SECRET: "",
  CLIENT_URL: "https://app.example.org", SERVER_URL: "https://api.example.org",
  MAIL_FROM: "sender@example.org", BREVO_API_KEY: "test", RESEND_API_KEY: "",
});
// Stub the database before the routes load so tests cannot contact Neon.
const db = { $queryRaw: async () => { throw new Error("Unexpected database query"); } };
require.cache[require.resolve("../src/config/db")] = { loaded: true, exports: db };
const app = require("../src/app");

test("Render liveness stays independent of database failure and recovery", async t => {
  const query = t.mock.method(db, "$queryRaw", async () => {
    throw Object.assign(new Error("database unavailable"), { code: "P1001" });
  });
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await require("node:events").once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  const live = await fetch(base + "/api/live");
  assert.equal(live.status, 200);
  assert.equal(query.mock.callCount(), 0);
  const unavailable = await fetch(base + "/api/health");
  assert.equal(unavailable.status, 503);
  assert.deepEqual(await unavailable.json(), { status: "error", database: "disconnected" });
  query.mock.mockImplementation(async () => [{ result: 1 }]);
  const healthy = await fetch(base + "/api/health");
  assert.equal(healthy.status, 200);
  assert.deepEqual(await healthy.json(), { status: "ok", database: "connected" });
});

test("production auth rejects untrusted origins and accepts the frontend", async t => {
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await require("node:events").once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  for (const origin of ["https://other.example.org", "", process.env.CLIENT_URL]) {
    const response = await fetch(base + "/api/auth/refresh", {method:"POST", headers:{origin}});
    assert.equal(response.status, origin === process.env.CLIENT_URL ? 401 : 403);
  }
  assert.equal((await fetch(base + "/api/reminders/unsubscribe?token=invalid")).status, 400);
});

for (const provider of ["brevo", "resend"]) {
  test(provider + " sends OTP via HTTPS", async t => {
    const env = require("../src/config/env");
    env.resendKey = provider === "resend" ? "test" : "";
    env.brevoKey = provider === "brevo" ? "test" : "";
    delete require.cache[require.resolve("../src/services/mail.service")];
    const mail = require("../src/services/mail.service");
    const mock = t.mock.method(global, "fetch", async () => ({ok:true}));
    await mail.sendOtpEmail({to:"user@example.org", name:"Test", otp:"123456", purpose:"VERIFY_EMAIL"});
    const [url, options] = mock.mock.calls[0].arguments;
    assert.equal(new URL(url).origin, "https://api." + provider + ".com");
    assert.ok(options.body.includes("123456"));
    assert.ok(!options.body.includes("cid:"));
    assert.equal(options.headers[provider === "brevo" ? "api-key" : "Authorization"], provider === "brevo" ? "test" : "Bearer test");
  });
}

test("local Brevo emails reference a public logo", async t => {
  const env = require("../src/config/env");
  Object.assign(env, {isProd:false, clientUrl:"http://localhost:5173", brevoKey:"test", resendKey:""});
  delete require.cache[require.resolve("../src/services/mail.service")];
  const mock = t.mock.method(global, "fetch", async () => ({ok:true}));
  await require("../src/services/mail.service").sendOtpEmail({to:"user@example.org", name:"Test", otp:"123456", purpose:"VERIFY_EMAIL"});
  const {htmlContent} = JSON.parse(mock.mock.calls[0].arguments[1].body);
  assert.ok(htmlContent.includes('src="https://raw.githubusercontent.com/'));
  assert.ok(htmlContent.includes('/main%20logo.png'));
  assert.ok(!htmlContent.includes('localhost'));
});

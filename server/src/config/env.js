require("dotenv").config({ quiet: true });

const REQUIRED = ["DATABASE_URL", "JWT_ACCESS_SECRET", "OTP_SECRET"];
const missing = REQUIRED.filter((key) => !process.env[key]);

if (missing.length) {
  console.error(`✖ Missing in server/.env: ${missing.join(", ")}`);
  process.exit(1);
}

const nodeEnv = process.env.NODE_ENV || "development";

const resendKey = process.env.RESEND_API_KEY;
const brevoKey = process.env.BREVO_API_KEY;
if (resendKey && brevoKey) throw new Error("Configure only one email API");
if ((resendKey || brevoKey) && !process.env.MAIL_FROM) throw new Error("Set MAIL_FROM to the verified sender email");
if (nodeEnv === "production") {
  const secrets = [process.env.JWT_ACCESS_SECRET, process.env.OTP_SECRET];
  if (process.env.CRON_SECRET) secrets.push(process.env.CRON_SECRET);
  if (secrets.some(s => s.trim().length < 32) || new Set(secrets).size !== secrets.length)
    throw new Error("Use separate random secrets of at least 32 characters each");
  for (const key of ["CLIENT_URL", "SERVER_URL"]) {
    const value = process.env[key];
    if (!value?.startsWith("https://") || new URL(value).origin !== value)
      throw new Error(key + " must be an HTTPS origin without a trailing slash");
  }
  if (!resendKey && !brevoKey && !(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS))
    throw new Error("Configure an email provider before starting production");
}

module.exports = {
  resendKey,
  brevoKey,
  nodeEnv,
  isProd: nodeEnv === "production",
  port: Number(process.env.PORT) || 5000,
  clientUrl: process.env.CLIENT_URL || "http://localhost:5173",
  jwtAccessSecret: process.env.JWT_ACCESS_SECRET,
  otpSecret: process.env.OTP_SECRET,
  accessTokenTtl: process.env.ACCESS_TOKEN_TTL || "15m",
  refreshTtlDays: Number(process.env.REFRESH_TOKEN_TTL_DAYS) || 7,
  smtp: {
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 465,
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
  mailFrom: process.env.MAIL_FROM || process.env.SMTP_USER,
};
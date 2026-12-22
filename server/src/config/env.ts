
const requiredEnvVariables = [
  "DATABASE_URL",
  "JWT_SECRET",
  "JWT_EXPIRES_IN",
] as const;

for (const variable of requiredEnvVariables) {
  if (!process.env[variable]) {
    throw new Error(`Missing required environment variable: ${variable}`);
  }
}

const NODE_ENV = process.env.NODE_ENV ?? "development";

if (process.env.JWT_SECRET!.length < 64) {
  throw new Error("JWT_SECRET must contain at least 64 characters.");
}

const PORT = Number(process.env.PORT ?? 3000);

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error("PORT must be a valid TCP port.");
}

// Email configuration
const SMTP_HOST = process.env.SMTP_HOST || undefined;
const SMTP_PORT = Number(process.env.SMTP_PORT ?? 587);
const SMTP_USER = process.env.SMTP_USER || undefined;
const SMTP_PASSWORD = process.env.SMTP_PASSWORD || undefined;
const EMAIL_FROM = process.env.EMAIL_FROM || undefined;

const emailConfigValues = [
  SMTP_HOST,
  SMTP_USER,
  SMTP_PASSWORD,
  EMAIL_FROM,
];

const isEmailConfigured = emailConfigValues.every(Boolean);
const hasPartialEmailConfig = emailConfigValues.some(Boolean);

if (hasPartialEmailConfig && !isEmailConfigured) {
  throw new Error("Email configuration is incomplete.");
}

if (NODE_ENV === "production" && !isEmailConfigured) {
  throw new Error("Email configuration is required in production.");
}

if (!Number.isInteger(SMTP_PORT) || SMTP_PORT < 1 || SMTP_PORT > 65535) {
  throw new Error("SMTP_PORT must be a valid TCP port.");
}

export const env = {
  PORT,
  NODE_ENV,
  DATABASE_URL: process.env.DATABASE_URL!,
  JWT_SECRET: process.env.JWT_SECRET!,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN!,

  SMTP_HOST,
  SMTP_PORT,
  SMTP_USER,
  SMTP_PASSWORD,
  EMAIL_FROM,
  APP_BASE_URL: process.env.APP_BASE_URL ?? "http://localhost:5173",

  IS_EMAIL_CONFIGURED: isEmailConfigured,
};

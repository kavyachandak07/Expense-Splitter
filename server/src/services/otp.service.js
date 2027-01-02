const prisma = require("../config/db");
const { generateOtp, hashOtp, safeEqual } = require("../utils/crypto");
const { sendOtpEmail } = require("./mail.service");
const { badRequest, tooManyRequests } = require("../utils/HttpError");

const OTP_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;
const INVALID_MSG = "Code is invalid or has expired. Request a new one.";

async function createAndSendOtp(user, purpose) {
  const latest = await prisma.emailOtp.findFirst({
    where: { userId: user.id, purpose },
    orderBy: { createdAt: "desc" },
  });

  if (latest) {
    const elapsed = Date.now() - latest.createdAt.getTime();
    if (elapsed < RESEND_COOLDOWN_MS) {
      const wait = Math.ceil((RESEND_COOLDOWN_MS - elapsed) / 1000);
      throw tooManyRequests(`Please wait ${wait} seconds before requesting a new code`);
    }
  }

  const otp = generateOtp();

  await prisma.$transaction([
    prisma.emailOtp.deleteMany({ where: { userId: user.id, purpose } }),
    prisma.emailOtp.create({
      data: {
        userId: user.id,
        purpose,
        codeHash: hashOtp(user.id, purpose, otp),
        expiresAt: new Date(Date.now() + OTP_TTL_MS),
      },
    }),
  ]);

  await sendOtpEmail({ to: user.email, name: user.name, otp, purpose });
}

async function verifyOtp(user, purpose, otp) {
  const record = await prisma.emailOtp.findFirst({
    where: { userId: user.id, purpose, consumedAt: null },
    orderBy: { createdAt: "desc" },
  });

  if (!record || record.expiresAt < new Date()) throw badRequest(INVALID_MSG);
  if (record.attempts >= MAX_ATTEMPTS) throw tooManyRequests("Too many wrong attempts. Request a new code.");

  if (!safeEqual(record.codeHash, hashOtp(user.id, purpose, otp))) {
    await prisma.emailOtp.update({ where: { id: record.id }, data: { attempts: { increment: 1 } } });
    const left = MAX_ATTEMPTS - record.attempts - 1;
    throw badRequest(left > 0 ? `Incorrect code. ${left} attempt(s) left.` : "Too many wrong attempts. Request a new code.");
  }

  const { count } = await prisma.emailOtp.updateMany({
    where: { id: record.id, consumedAt: null, attempts: { lt: MAX_ATTEMPTS }, expiresAt: { gt: new Date() } },
    data: { consumedAt: new Date() },
  });
  if (count === 0) throw badRequest(INVALID_MSG);
}

module.exports = { createAndSendOtp, verifyOtp };
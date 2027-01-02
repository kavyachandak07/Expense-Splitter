const bcrypt = require("bcryptjs");
const prisma = require("../config/db");
const otpService = require("./otp.service");
const tokenService = require("./token.service");
const { badRequest, unauthorized, forbidden, conflict } = require("../utils/HttpError");

const BCRYPT_ROUNDS = 12;
const INVALID_CODE = "Code is invalid or has expired. Request a new one.";

const DUMMY_HASH = bcrypt.hashSync("dummy-password-1", BCRYPT_ROUNDS);

const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email });

async function sendOtpQuietly(user, purpose) {
  try {
    await otpService.createAndSendOtp(user, purpose);
  } catch (err) {
    if (err.status !== 429) throw err;
  }
}

async function signup({ name, email, password }) {
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing?.emailVerified) throw conflict("An account with this email already exists. Please log in.");

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  const user = existing
    ? await prisma.user.update({ where: { id: existing.id, emailVerified: false }, data: { name, passwordHash } })
    : await prisma.user.create({ data: { name, email, passwordHash } });

  await otpService.createAndSendOtp(user, "VERIFY_EMAIL");
}

async function verifyEmail({ email, otp, password }) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) throw badRequest(INVALID_CODE);
  if (user.emailVerified) throw badRequest("Email is already verified. Please log in.");

  const passwordOk = await bcrypt.compare(password, user.passwordHash);
  if (!passwordOk) throw unauthorized("Password does not match. Please sign up again.");

  await otpService.verifyOtp(user, "VERIFY_EMAIL", otp);
  return prisma.user.update({ where: { id: user.id, passwordHash: user.passwordHash, emailVerified: false }, data: { emailVerified: true } });
}

async function resendOtp({ email, purpose }) {
  const user = await prisma.user.findUnique({ where: { email } });
  const eligible = user && (purpose === "VERIFY_EMAIL" ? !user.emailVerified : true);
  if (eligible) await otpService.createAndSendOtp(user, purpose);
}

async function login({ email, password }) {
  const user = await prisma.user.findUnique({ where: { email } });
  const passwordOk = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);

  if (!user || !passwordOk) throw unauthorized("Invalid email or password");

  if (!user.emailVerified) {
    await sendOtpQuietly(user, "VERIFY_EMAIL");
    throw forbidden("Please verify your email. We sent you a code.", { needsVerification: true, email });
  }

  return user;
}

async function forgotPassword({ email }) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (user) await sendOtpQuietly(user, "RESET_PASSWORD");
}

async function resetPassword({ email, otp, newPassword }) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) throw badRequest(INVALID_CODE);

  await otpService.verifyOtp(user, "RESET_PASSWORD", otp);

  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await bcrypt.hash(newPassword, BCRYPT_ROUNDS), emailVerified: true },
  });
  await tokenService.revokeAllSessions(user.id);
}

module.exports = { publicUser, signup, verifyEmail, resendOtp, login, forgotPassword, resetPassword };
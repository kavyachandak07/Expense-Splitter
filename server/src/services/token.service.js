const jwt = require("jsonwebtoken");
const prisma = require("../config/db");
const { jwtAccessSecret } = require("../config/env");
const { generateRefreshToken, hashToken } = require("../utils/crypto");
const { REFRESH_TTL_MS } = require("../utils/cookies");
const { unauthorized } = require("../utils/HttpError");
const { accessTokenTtl } = require("../config/env");

const SESSION_EXPIRED = "Session expired, please log in again";

function signAccessToken(user) {
  return jwt.sign({ sub: String(user.id) }, jwtAccessSecret, { expiresIn: accessTokenTtl, algorithm: "HS256" });
}

function verifyAccessToken(token) {
  return jwt.verify(token, jwtAccessSecret, { algorithms: ["HS256"] });
}

async function createSession(user, userAgent) {
  const refreshToken = generateRefreshToken();

  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(refreshToken),
      userAgent: userAgent ? String(userAgent).slice(0, 200) : null,
      expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
    },
  });

  return { accessToken: signAccessToken(user), refreshToken };
}

async function rotateSession(oldToken, userAgent) {
  if (!oldToken) throw unauthorized("Please log in");

  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashToken(oldToken) },
    include: { user: true },
  });

  if (!stored || stored.expiresAt < new Date()) throw unauthorized(SESSION_EXPIRED);

  if (stored.revokedAt) {
    await revokeAllSessions(stored.userId);
    throw unauthorized(SESSION_EXPIRED);
  }

  const { count } = await prisma.refreshToken.updateMany({
    where: { id: stored.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (count === 0) throw unauthorized(SESSION_EXPIRED);

  const session = await createSession(stored.user, userAgent);
  return { ...session, user: stored.user };
}

async function revokeSession(token) {
  if (!token) return;
  await prisma.refreshToken.updateMany({
    where: { tokenHash: hashToken(token), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

async function revokeAllSessions(userId) {
  await prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

module.exports = { verifyAccessToken, createSession, rotateSession, revokeSession, revokeAllSessions };
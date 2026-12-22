const prisma = require("../config/db");
const { verifyAccessToken } = require("../services/token.service");

async function requireAuth(req, res, next) {
  const [scheme, token] = (req.headers.authorization || "").split(" ");
  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ error: "Please log in first" });
  }

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    return res.status(401).json({ error: "Session expired", code: "TOKEN_EXPIRED" });
  }

  const user = await prisma.user.findUnique({
    where: { id: (payload.sub) },
    select: { id: true, name: true, email: true, emailVerified: true },
  });

  if (!user || !user.emailVerified) {
    return res.status(401).json({ error: "Please log in again" });
  }

  req.user = user;
  next();
}

module.exports = requireAuth;
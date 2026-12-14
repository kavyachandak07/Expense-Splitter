const { isProd, refreshTtlDays } = require("../config/env");

const REFRESH_COOKIE = "refreshToken";
const REFRESH_TTL_MS = refreshTtlDays * 24 * 60 * 60 * 1000; 

const baseOptions = {
  httpOnly: true, 
  secure: isProd,
  sameSite: isProd ? "none" : "lax",
  path: "/api/auth", 
};

function setRefreshCookie(res, token) {
  res.cookie(REFRESH_COOKIE, token, { ...baseOptions, maxAge: REFRESH_TTL_MS });
}

function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE, baseOptions);
}

module.exports = { REFRESH_COOKIE, REFRESH_TTL_MS, setRefreshCookie, clearRefreshCookie };
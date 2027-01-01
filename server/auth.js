import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const deriveKey = promisify(scrypt);
const settings = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const maxAge = 7 * 24 * 60 * 60 * 1000;
const cookieName = 'splittab_session';
const cookieOptions = { httpOnly: true, sameSite: 'lax', path: '/' };

export const validPassword = value => typeof value === 'string' && value.length >= 8 && value.length <= 128;

export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const key = await deriveKey(password, salt, 64, settings);
  return salt + ':' + key.toString('hex');
}

export async function checkPassword(password, storedHash) {
  // Do the same password work even when the address was not found.
  const [salt, expected] = storedHash?.split(':') ?? ['0'.repeat(32), '0'.repeat(128)];
  const actual = await deriveKey(password, salt, 64, settings);
  return timingSafeEqual(actual, Buffer.from(expected, 'hex')) && Boolean(storedHash);
}

function digest(token) {
  return createHash('sha256').update(token).digest('hex');
}

export function sessionHash(req) {
  const token = req.headers.cookie?.match(/(?:^|;\s*)splittab_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  return token ? digest(token) : null;
}

export async function startSession(db, req, res, user, statements = []) {
  const token = randomBytes(32).toString('hex');
  const now = Date.now();
  await db.batch([
    ...statements,
    ['DELETE FROM sessions WHERE expires_at <= ? OR token_hash = ?', [now, sessionHash(req)]],
    ['INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)',
      [digest(token), user.id, now + maxAge]],
  ]);
  res.cookie(cookieName, token, { ...cookieOptions, maxAge, secure: req.secure });
}

export async function endSession(db, req, res) {
  await db.batch([['DELETE FROM sessions WHERE token_hash = ?', [sessionHash(req)]]]);
  res.clearCookie(cookieName, cookieOptions);
}

export function publicUser({ id, name, email, mobile }) {
  const user = { id, name, email };
  if (mobile) user.mobileLast4 = mobile.slice(-4);
  return user;
}

export async function currentUser(db, req) {
  const hash = sessionHash(req);
  if (!hash) return null;
  const [user] = await db.all(
    'SELECT u.id, u.name, u.email, m.mobile FROM sessions s JOIN users u ON u.id = s.user_id ' +
    'LEFT JOIN mobile_logins m ON m.user_id = u.id ' +
    'WHERE s.token_hash = ? AND s.expires_at > ?', [hash, Date.now()]
  );
  return user ? publicUser(user) : null;
}

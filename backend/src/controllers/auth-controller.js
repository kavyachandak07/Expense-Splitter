import bcrypt from 'bcrypt';
import { pool } from '../config/database.js';
import { ApiError } from '../utils/api-error.js';
import { assertJwtConfiguration, createAuthToken } from '../utils/auth-token.js';
import { validateEmail, validateName, validatePassword } from '../utils/validation.js';

const SALT_ROUNDS = 12;

function publicUser(row) {
  return {
    id: String(row.id),
    name: row.name,
    email: row.email,
  };
}

export async function register(request, response) {
  const name = validateName(request.body?.name);
  const email = validateEmail(request.body?.email);
  const password = validatePassword(request.body?.password);
  assertJwtConfiguration();
  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

  try {
    const [result] = await pool.execute(
      'INSERT INTO `users` (full_name, email, password_hash) VALUES (?, ?, ?)',
      [name, email, passwordHash],
    );
    const user = { id: String(result.insertId), name, email };
    return response.status(201).json({ data: { user, token: createAuthToken(user.id) } });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      throw new ApiError(409, 'EMAIL_ALREADY_REGISTERED', 'An account with this email already exists.');
    }
    throw error;
  }
}

export async function login(request, response) {
  const email = validateEmail(request.body?.email);
  const password = validatePassword(request.body?.password);
  assertJwtConfiguration();

  const [rows] = await pool.execute(
    'SELECT CAST(user_id AS CHAR) AS id, full_name AS name, email, password_hash FROM `users` WHERE email = ? LIMIT 1',
    [email],
  );
  const row = rows[0];
  const validPassword = row?.password_hash
    ? await bcrypt.compare(password, row.password_hash)
    : false;

  if (!validPassword) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
  }

  const user = publicUser(row);
  return response.json({ data: { user, token: createAuthToken(user.id) } });
}

export async function getCurrentUser(request, response) {
  const [rows] = await pool.execute(
    'SELECT CAST(user_id AS CHAR) AS id, full_name AS name, email FROM `users` WHERE user_id = ? LIMIT 1',
    [request.user.id],
  );
  if (!rows[0]) throw new ApiError(404, 'USER_NOT_FOUND', 'User account was not found.');
  return response.json({ data: { user: publicUser(rows[0]) } });
}

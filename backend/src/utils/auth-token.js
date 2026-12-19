import jwt from 'jsonwebtoken';
import { ApiError } from './api-error.js';

export function assertJwtConfiguration() {
  const secret = process.env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
    throw new ApiError(
      500,
      'AUTH_NOT_CONFIGURED',
      'Authentication is not configured on this server.',
    );
  }
  return secret;
}

export function createAuthToken(userId) {
  return jwt.sign({}, assertJwtConfiguration(), {
    algorithm: 'HS256',
    subject: String(userId),
    expiresIn: process.env.JWT_EXPIRES_IN || '1h',
  });
}

export function verifyAuthToken(token) {
  return jwt.verify(token, assertJwtConfiguration(), { algorithms: ['HS256'] });
}

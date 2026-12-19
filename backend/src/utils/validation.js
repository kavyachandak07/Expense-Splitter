import { ApiError } from './api-error.js';

export function normalizeEmail(value) {
  if (typeof value !== 'string') return '';
  return value.trim().toLowerCase();
}

export function validateEmail(value) {
  const email = normalizeEmail(value);
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ApiError(400, 'INVALID_EMAIL', 'Enter a valid email address.');
  }
  return email;
}

export function validateName(value, field = 'Name') {
  if (typeof value !== 'string') {
    throw new ApiError(400, 'INVALID_NAME', `${field} is required.`);
  }
  const name = value.trim();
  if (!name || name.length > 120) {
    throw new ApiError(400, 'INVALID_NAME', `${field} must be 1–120 characters.`);
  }
  return name;
}

export function validatePassword(value) {
  if (
    typeof value !== 'string' ||
    value.length < 8 ||
    Buffer.byteLength(value, 'utf8') > 72
  ) {
    throw new ApiError(
      400,
      'INVALID_PASSWORD',
      'Password must be at least 8 characters and no more than 72 UTF-8 bytes.',
    );
  }
  return value;
}

export function validateId(value, label = 'ID') {
  if (typeof value !== 'string' || !/^\d+$/.test(value) || /^0+$/.test(value)) {
    throw new ApiError(400, 'INVALID_ID', `${label} must be a positive integer.`);
  }
  return value;
}

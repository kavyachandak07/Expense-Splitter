import { ApiError } from '../utils/api-error.js';
import { verifyAuthToken } from '../utils/auth-token.js';

export default function requireAuth(request, _response, next) {
  const authorization = request.get('authorization') || '';
  const match = authorization.match(/^Bearer\s+(.+)$/i);

  if (!match) {
    return next(new ApiError(401, 'AUTHENTICATION_REQUIRED', 'Authentication is required.'));
  }

  try {
    const payload = verifyAuthToken(match[1]);
    if (typeof payload.sub !== 'string' || !/^\d+$/.test(payload.sub)) {
      throw new Error('Invalid subject');
    }
    request.user = { id: payload.sub };
    return next();
  } catch {
    return next(new ApiError(401, 'INVALID_TOKEN', 'Your session is invalid or has expired.'));
  }
}

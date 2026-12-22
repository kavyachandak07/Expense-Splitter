import { supabase } from '../lib/supabase.js';

/**
 * Middleware that verifies the Supabase JWT from the Authorization header
 * and attaches the authenticated user to req.user.
 */
export async function requireAuth(req, res, next) {
  if (!supabase) {
    return res.status(503).json({ error: 'Supabase is not configured on the server.' });
  }

  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

  if (!token) {
    return res.status(401).json({ error: 'Missing Authorization Bearer token.' });
  }

  const { data, error } = await supabase.auth.getUser(token);

  if (error || !data?.user) {
    return res.status(401).json({ error: 'Invalid or expired token.' });
  }

  req.user = data.user;
  return next();
}

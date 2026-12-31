import { OAuth2Client } from 'google-auth-library';
import { randomBytes, randomUUID } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { checkPassword, hashPassword, publicUser, validPassword } from './auth.js';

export function googleProvider(clientId) {
  if (!clientId) return null;
  const client = new OAuth2Client(clientId);
  return {
    clientId,
    async verify(credential) {
      const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
      return ticket.getPayload();
    },
  };
}

export function googleRoutes(app, db, provider, { authLimit, signIn, isDuplicate }) {
  const challenges = new Map();
  const cookie = 'splittab_google';
  const maxAge = 30 * 60 * 1000;
  const configLimit = rateLimit({ windowMs: 60 * 1000, limit: 60, message: { error: 'Try again in a minute.' } });
  app.get('/api/google/config', configLimit, (req, res) => {
    if (!provider) return res.json({ clientId: null });
    const now = Date.now();
    for (const [nonce, expiry] of challenges) if (expiry <= now) challenges.delete(nonce);
    const existing = req.headers.cookie?.match(/(?:^|;\s*)splittab_google=([a-f0-9]{64})(?:;|$)/)?.[1];
    if (challenges.get(existing) > now + 60000) return res.json({ clientId: provider.clientId, nonce: existing });
    const nonce = randomBytes(32).toString('hex');
    challenges.set(nonce, now + maxAge);
    res.cookie(cookie, nonce, { httpOnly: true, sameSite: 'strict', secure: req.secure, path: '/api/google', maxAge });
    res.json({ clientId: provider.clientId, nonce });
  });

  app.post('/api/google', authLimit, async (req, res) => {
    if (!provider) return res.status(503).json({ error: 'Google sign-in is not configured.' });
    const { credential, password } = req.body ?? {};
    const nonce = req.headers.cookie?.match(/(?:^|;\s*)splittab_google=([a-f0-9]{64})(?:;|$)/)?.[1];
    const invalid = () => res.status(401).json({ error: 'Google sign-in failed. Refresh the page and try again.' });
    if (!(challenges.get(nonce) > Date.now()) || typeof credential !== 'string' || !credential) return invalid();
    let claims;
    try {
      claims = await provider.verify(credential);
    } catch {
      return invalid();
    }
    if (!claims || claims.nonce !== nonce || !claims.sub || claims.email_verified !== true ||
        typeof claims.email !== 'string' || claims.email.length > 254) return invalid();
    const email = claims.email.toLowerCase();
    // Only use Google-hosted addresses for registration and account linking.
    if (!email.endsWith('@gmail.com') && !claims.hd) {
      return res.status(403).json({ error: 'Use a Gmail or Google Workspace account, or sign in by email.' });
    }
    const [linked] = await db.all('SELECT user_id FROM google_logins WHERE google_id = ?', [claims.sub]);
    const [account] = await db.all(
      'SELECT u.id, u.name, u.email, u.password_hash, m.mobile FROM users u ' +
      'LEFT JOIN mobile_logins m ON m.user_id = u.id WHERE ' + (linked ? 'u.id = ?' : 'u.email = ?'),
      [linked?.user_id ?? email]
    );
    if ((linked || account) && account?.email !== email) return invalid();
    const statements = [];
    let user;
    if (account) {
      user = publicUser(account);
      if (!linked) {
        // An email match alone must never silently link a new sign-in method.
        if (password === undefined) return res.json({ confirmEmail: account.email });
        if (!validPassword(password) || !await checkPassword(password, account.password_hash)) {
          return res.status(401).json({ error: 'Incorrect SplitTab password.' });
        }
      }
    } else {
      const name = (claims.name?.trim() || email.split('@')[0]).slice(0, 60);
      user = { id: randomUUID(), name, email };
      // Google-only accounts can set a password later using email recovery.
      const hash = await hashPassword(randomBytes(32).toString('hex'));
      statements.push(['INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, ?)',
        [user.id, name, email, hash]]);
    }
    if (!linked) statements.push(['INSERT INTO google_logins (google_id, user_id) VALUES (?, ?)', [claims.sub, user.id]]);
    if (!challenges.delete(nonce)) return invalid();
    try {
      await signIn(req, res, user, statements);
    } catch (error) {
      if (isDuplicate(error)) return res.status(409).json({ error: 'Account already linked. Log in with your email instead.' });
      throw error;
    }
  });
}

import { randomUUID } from 'node:crypto';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { checkPassword, currentUser, endSession, hashPassword, startSession } from './auth.js';

const categories = ['Trip', 'Home', 'Food', 'Other'];
const clean = value => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
const validName = name => name.length > 0 && name.length <= 60;
const fail = (res, error, code = 400) => res.status(code).json({ error });
const isDuplicate = error => error.code === 'ER_DUP_ENTRY' || error.errcode === 2067;

async function listGroups(db, userId) {
  const rows = await db.all(
    'SELECT g.id, g.name, g.category, m.name AS member FROM `groups` g ' +
    'JOIN members m ON m.group_id = g.id WHERE g.owner_id = ? ' +
    'ORDER BY g.created_at DESC, g.id, m.position_in_group', [userId]
  );
  const groups = new Map();
  for (const { id, name, category, member } of rows) {
    if (!groups.has(id)) groups.set(id, { id, name, category, members: [] });
    groups.get(id).members.push(member);
  }
  return [...groups.values()];
}

function insertMember(groupId, name, position, userId = null) {
  return [
    'INSERT INTO members (id, group_id, user_id, name, position_in_group) VALUES (?, ?, ?, ?, ?)',
    [randomUUID(), groupId, userId, name, position],
  ];
}

export function createApp(db) {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('X-Frame-Options', 'DENY');
    res.set('Referrer-Policy', 'same-origin');
    next();
  });
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.method !== 'GET') {
      const origin = req.get('origin');
      if (origin && origin !== req.protocol + '://' + req.get('host')) {
        return fail(res, 'Please use the same site to submit this form.', 403);
      }
      if (!req.is('application/json')) return fail(res, 'Expected JSON data.', 415);
    }
    next();
  }, express.json({ limit: '16kb' }));

  const authLimit = rateLimit({
    windowMs: 15 * 60 * 1000, limit: 20, skipSuccessfulRequests: true,
    message: { error: 'Too many attempts. Please try again in 15 minutes.' },
    standardHeaders: true, legacyHeaders: false,
  });

  app.post(['/api/signup', '/api/login'], authLimit, async (req, res) => {
    const { name: rawName, email: rawEmail, password } = req.body ?? {};
    const name = clean(rawName);
    const email = clean(rawEmail).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return fail(res, 'Enter a valid email address.');
    }
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
      return fail(res, 'Use a password between 8 and 128 characters.');
    }

    if (req.path === '/api/signup') {
      if (!validName(name)) return fail(res, 'Enter your name (up to 60 characters).');
      const user = { id: randomUUID(), name, email };
      const hash = await hashPassword(password);
      try {
        await startSession(db, req, res, user, [
          ['INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, ?)',
            [user.id, name, email, hash]],
        ]);
      } catch (error) {
        if (isDuplicate(error)) return fail(res, 'This email is already registered. Try logging in.', 409);
        throw error;
      }
      return res.status(201).json({ user, groups: [] });
    }

    const [account] = await db.all('SELECT * FROM users WHERE email = ?', [email]);
    if (!await checkPassword(password, account?.password_hash)) {
      return fail(res, 'Incorrect email or password.', 401);
    }
    const user = { id: account.id, name: account.name, email: account.email };
    await startSession(db, req, res, user);
    res.json({ user, groups: await listGroups(db, user.id) });
  });

  app.post('/api/logout', async (req, res) => {
    await endSession(db, req, res);
    res.status(204).end();
  });

  app.get('/api/session', async (req, res) => {
    const user = await currentUser(db, req);
    res.json({ user, groups: user ? await listGroups(db, user.id) : [] });
  });

  app.use('/api/groups', async (req, res, next) => {
    req.user = await currentUser(db, req);
    if (!req.user) return fail(res, 'Your session has expired. Please log in again.', 401);
    next();
  });

  app.post('/api/groups', async (req, res) => {
    const name = clean(req.body?.name);
    const { category, members = [] } = req.body ?? {};
    if (!validName(name)) return fail(res, 'Enter a group name (up to 60 characters).');
    if (!categories.includes(category)) return fail(res, 'Choose a group type.');
    if (!Array.isArray(members) || members.length > 29) return fail(res, 'Add up to 29 friends.');
    const names = [req.user.name, ...members.map(clean)];
    if (!names.every(validName)) return fail(res, 'Each friend needs a name (up to 60 characters).');
    if (new Set(names.map(n => n.toLowerCase())).size !== names.length) {
      return fail(res, 'Give each person a different name or nickname.');
    }
    const id = randomUUID();
    await db.batch([
      ['INSERT INTO `groups` (id, owner_id, name, category, created_at) VALUES (?, ?, ?, ?, ?)',
        [id, req.user.id, name, category, Date.now()]],
      ...names.map((member, i) => insertMember(id, member, i, i === 0 ? req.user.id : null)),
    ]);
    res.status(201).json({ id, name, category, members: names });
  });

  app.post('/api/groups/:id/members', async (req, res) => {
    const name = clean(req.body?.name);
    if (!validName(name)) return fail(res, 'Enter a friend’s name (up to 60 characters).');
    const rows = await db.all(
      'SELECT m.name FROM members m JOIN `groups` g ON g.id = m.group_id ' +
      'WHERE g.id = ? AND g.owner_id = ? ORDER BY m.position_in_group',
      [req.params.id, req.user.id]
    );
    if (!rows.length) return fail(res, 'Group not found.', 404);
    if (rows.length >= 30) return fail(res, 'This group already has 30 people.');
    if (rows.some(row => row.name.toLowerCase() === name.toLowerCase())) {
      return fail(res, 'This name is already in the group. Try a nickname.');
    }
    try {
      await db.batch([insertMember(req.params.id, name, rows.length)]);
    } catch (error) {
      if (isDuplicate(error)) return fail(res, 'Group changed. Refresh and try again.', 409);
      throw error;
    }
    res.status(201).json({ members: [...rows.map(row => row.name), name] });
  });

  app.use('/api', (req, res) => fail(res, 'Not found.', 404));
  app.use((error, req, res, next) => {
    if (error.type === 'entity.parse.failed') return fail(res, 'Invalid JSON.');
    if (error.type === 'entity.too.large') return fail(res, 'Request too large.', 413);
    console.error('API error:', error.code ?? error.name);
    fail(res, 'Could not complete the request. Please try again.', 500);
  });
  return app;
}

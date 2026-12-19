import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { pool } from '../src/config/database.js';
import { checkDatabaseConnection } from '../src/utils/database-health.js';

let server;
let baseUrl;

before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server?.listening) {
    await new Promise((resolve) => server.close(resolve));
  }
  await pool?.end();
});

async function call(path, { method = 'GET', token, body } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, body: await response.json() };
}

test('the existing API health endpoint stays available', async () => {
  const health = await call('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.status, 'ok');
});

test('private endpoints reject requests without an authentication token', async () => {
  const groupList = await call('/api/groups');
  assert.equal(groupList.status, 401);
  assert.equal(groupList.body.error.code, 'AUTHENTICATION_REQUIRED');

  const profile = await call('/api/auth/me');
  assert.equal(profile.status, 401);
});

test('authentication rejects missing registration fields, bad signatures, and expired tokens', async () => {
  const invalidRegistration = await call('/api/auth/register', {
    method: 'POST', body: { name: 'Incomplete' },
  });
  assert.equal(invalidRegistration.status, 400);

  const signingSecret = randomBytes(48).toString('base64url');
  process.env.JWT_SECRET = signingSecret;
  const wrongSignature = jwt.sign({ sub: '1' }, randomBytes(48).toString('base64url'));
  const rejectedSignature = await call('/api/groups', { token: wrongSignature });
  assert.equal(rejectedSignature.status, 401);

  const expiredToken = jwt.sign({ sub: '1' }, process.env.JWT_SECRET, { expiresIn: -1 });
  const rejectedExpiry = await call('/api/groups', { token: expiredToken });
  assert.equal(rejectedExpiry.status, 401);
});

test('registration, login, and group membership flows', async (context) => {
  const db = await checkDatabaseConnection();
  if (!db.connected) {
    context.skip('MySQL is unavailable; configure DB_* and initialize schema to run API integration checks.');
    return;
  }

  process.env.JWT_SECRET ||= randomBytes(48).toString('base64url');
  const suffix = randomUUID();
  const emails = [`owner-${suffix}@example.test`, `member-${suffix}@example.test`, `outsider-${suffix}@example.test`];
  const password = 'correct-horse-battery-staple';
  let groupId;

  try {
    const owner = await call('/api/auth/register', {
      method: 'POST',
      body: { name: 'Group Owner', email: ` ${emails[0].toUpperCase()} `, password },
    });
    assert.equal(owner.status, 201);
    assert.equal(owner.body.data.user.email, emails[0]);
    assert.equal('passwordHash' in owner.body.data.user, false);

    const duplicate = await call('/api/auth/register', {
      method: 'POST',
      body: { name: 'Another Name', email: emails[0], password },
    });
    assert.equal(duplicate.status, 409);

    const [storedUsers] = await pool.execute('SELECT password_hash FROM users WHERE email = ?', [emails[0]]);
    assert.notEqual(storedUsers[0].password_hash, password);
    assert.equal(await bcrypt.compare(password, storedUsers[0].password_hash), true);

    const login = await call('/api/auth/login', {
      method: 'POST',
      body: { email: emails[0], password },
    });
    assert.equal(login.status, 200);
    const token = login.body.data.token;

    const wrongPassword = await call('/api/auth/login', {
      method: 'POST',
      body: { email: emails[0], password: 'incorrect-password' },
    });
    assert.equal(wrongPassword.status, 401);
    assert.equal(wrongPassword.body.error.code, 'INVALID_CREDENTIALS');

    const me = await call('/api/auth/me', { token });
    assert.equal(me.status, 200);
    assert.equal(me.body.data.user.email, emails[0]);

    const createdGroup = await call('/api/groups', {
      method: 'POST', token, body: { name: 'Integration Test Group' },
    });
    assert.equal(createdGroup.status, 201);
    groupId = createdGroup.body.data.id;

    const groups = await call('/api/groups', { token });
    assert.equal(groups.status, 200);
    assert.ok(groups.body.data.some((group) => group.id === groupId));

    const member = await call('/api/auth/register', {
      method: 'POST', body: { name: 'Group Member', email: emails[1], password },
    });
    assert.equal(member.status, 201);

    const addedMember = await call(`/api/groups/${groupId}/members`, {
      method: 'POST', token, body: { email: emails[1].toUpperCase() },
    });
    assert.equal(addedMember.status, 201);
    assert.equal(addedMember.body.data.email, emails[1]);

    const duplicateMember = await call(`/api/groups/${groupId}/members`, {
      method: 'POST', token, body: { email: emails[1] },
    });
    assert.equal(duplicateMember.status, 409);

    const members = await call(`/api/groups/${groupId}/members`, { token });
    assert.equal(members.status, 200);
    assert.equal(members.body.data.length, 2);

    const missingMember = await call(`/api/groups/${groupId}/members`, {
      method: 'POST', token, body: { email: `unknown-${suffix}@example.test` },
    });
    assert.equal(missingMember.status, 404);

    const outsider = await call('/api/auth/register', {
      method: 'POST', body: { name: 'Outsider', email: emails[2], password },
    });
    assert.equal(outsider.status, 201);
    const unauthorized = await call(`/api/groups/${groupId}`, {
      token: outsider.body.data.token,
    });
    assert.equal(unauthorized.status, 404);
    const unauthorizedMembers = await call(`/api/groups/${groupId}/members`, {
      token: outsider.body.data.token,
    });
    assert.equal(unauthorizedMembers.status, 404);
    const unauthorizedAdd = await call(`/api/groups/${groupId}/members`, {
      method: 'POST', token: outsider.body.data.token, body: { email: emails[0] },
    });
    assert.equal(unauthorizedAdd.status, 404);
  } finally {
    if (groupId) await pool.execute('DELETE FROM `groups` WHERE group_id = ?', [groupId]);
    await pool.execute('DELETE FROM users WHERE email IN (?, ?, ?)', emails);
  }
});

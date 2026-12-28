const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const UserModel = require('../models/userModel');
const GroupModel = require('../models/groupModel');
const app = require('../server');

// In-memory store to test routes, middleware, and controllers without requiring live MySQL.
let users = [];
let groups = [];
let memberships = [];
let nextUserId = 1;
let nextGroupId = 1;

function resetStore() {
  users = [];
  groups = [];
  memberships = [];
  nextUserId = 1;
  nextGroupId = 1;
}

UserModel.findByEmail = async (email) => users.find((u) => u.email === email) || null;
UserModel.findById = async (id) => {
  const user = users.find((u) => u.id === id);
  if (!user) return null;
  const { password_hash, ...safeUser } = user;
  return safeUser;
};
UserModel.create = async ({ name, email, passwordHash }) => {
  const user = {
    id: nextUserId++,
    name,
    email,
    password_hash: passwordHash,
    created_at: new Date().toISOString(),
  };
  users.push(user);
  return UserModel.findById(user.id);
};

GroupModel.create = async ({ name, description, createdBy }) => {
  const group = {
    id: nextGroupId++,
    name,
    description: description || null,
    created_by: createdBy,
    created_at: new Date().toISOString(),
  };
  groups.push(group);
  memberships.push({
    id: memberships.length + 1,
    group_id: group.id,
    user_id: createdBy,
    role: 'ADMIN',
    joined_at: new Date().toISOString(),
  });
  return group;
};
GroupModel.findAllForUser = async (userId) =>
  memberships
    .filter((m) => m.user_id === userId)
    .map((m) => {
      const g = groups.find((grp) => grp.id === m.group_id);
      return {
        ...g,
        my_role: m.role,
        member_count: memberships.filter((x) => x.group_id === g.id).length,
      };
    });
GroupModel.findById = async (groupId) => groups.find((g) => g.id === groupId) || null;
GroupModel.getMembership = async (groupId, userId) =>
  memberships.find((m) => m.group_id === groupId && m.user_id === userId) || null;
GroupModel.getMembers = async (groupId) =>
  memberships
    .filter((m) => m.group_id === groupId)
    .map((m) => {
      const u = users.find((usr) => usr.id === m.user_id);
      return { id: u.id, name: u.name, email: u.email, role: m.role, joined_at: m.joined_at };
    });
GroupModel.addMember = async (groupId, userId, role = 'MEMBER') => {
  memberships.push({
    id: memberships.length + 1,
    group_id: groupId,
    user_id: userId,
    role,
    joined_at: new Date().toISOString(),
  });
  return GroupModel.getMembers(groupId);
};
GroupModel.removeMember = async (groupId, userId) => {
  const beforeLen = memberships.length;
  memberships = memberships.filter((m) => !(m.group_id === groupId && m.user_id === userId));
  return memberships.length < beforeLen;
};

describe('Week 1 Auth & Group Management API', () => {
  let server;
  let baseUrl;

  before(async () => {
    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, '127.0.0.1', () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}/api`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  beforeEach(() => {
    resetStore();
  });

  async function request(path, { method = 'GET', token, body } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json();
    return { status: res.status, data };
  }

  it('registers, logs in, and fetches current user', async () => {
    const reg = await request('/auth/register', {
      method: 'POST',
      body: { name: 'Aarav', email: 'aarav@example.com', password: 'secret123' },
    });
    assert.equal(reg.status, 201);
    assert.ok(reg.data.token);
    assert.equal(reg.data.user.email, 'aarav@example.com');

    const dup = await request('/auth/register', {
      method: 'POST',
      body: { name: 'Aarav 2', email: 'aarav@example.com', password: 'secret123' },
    });
    assert.equal(dup.status, 409);

    const loginRes = await request('/auth/login', {
      method: 'POST',
      body: { email: 'aarav@example.com', password: 'secret123' },
    });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.data.token);

    const meRes = await request('/auth/me', { token: loginRes.data.token });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.data.user.name, 'Aarav');
  });

  it('creates a group and manages members with role & auth checks', async () => {
    const u1 = await request('/auth/register', {
      method: 'POST',
      body: { name: 'Riya', email: 'riya@example.com', password: 'password1' },
    });
    const u2 = await request('/auth/register', {
      method: 'POST',
      body: { name: 'Kabir', email: 'kabir@example.com', password: 'password2' },
    });

    const unauth = await request('/groups');
    assert.equal(unauth.status, 401);

    const createRes = await request('/groups', {
      method: 'POST',
      token: u1.data.token,
      body: { name: 'Hostel Room 304', description: 'Monthly mess & wifi' },
    });
    assert.equal(createRes.status, 201);
    const groupId = createRes.data.group.id;
    assert.equal(createRes.data.group.member_count, 1);

    const addRes = await request(`/groups/${groupId}/members`, {
      method: 'POST',
      token: u1.data.token,
      body: { email: 'kabir@example.com' },
    });
    assert.equal(addRes.status, 201);
    assert.equal(addRes.data.members.length, 2);

    // Non-admin Kabir cannot remove Riya
    const forbiddenRemove = await request(`/groups/${groupId}/members/${u1.data.user.id}`, {
      method: 'DELETE',
      token: u2.data.token,
    });
    assert.equal(forbiddenRemove.status, 403);

    // Admin Riya cannot leave while she is the only admin and Kabir remains
    const lastAdmin = await request(`/groups/${groupId}/members/${u1.data.user.id}`, {
      method: 'DELETE',
      token: u1.data.token,
    });
    assert.equal(lastAdmin.status, 400);

    // Admin Riya can remove Kabir
    const removeRes = await request(`/groups/${groupId}/members/${u2.data.user.id}`, {
      method: 'DELETE',
      token: u1.data.token,
    });
    assert.equal(removeRes.status, 200);
    assert.equal(removeRes.data.members.length, 1);
  });
});

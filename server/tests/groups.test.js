const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const app = require('../server');
const pool = require('../config/db');

const creator = {
    name: 'Group Test Creator',
    email: `group.creator.${Date.now()}@example.com`,
    password: 'TestPassword123'
};

const member = {
    name: 'Group Test Member',
    email: `group.member.${Date.now()}@example.com`,
    password: 'TestPassword123'
};

let creatorToken;
let memberToken;
let creatorId;
let memberId;
let groupId;

before(async () => {
    // Register both test users.
    const creatorRegistration = await request(app)
        .post('/api/auth/register')
        .send(creator);

    const memberRegistration = await request(app)
        .post('/api/auth/register')
        .send(member);

    assert.equal(creatorRegistration.status, 201);
    assert.equal(memberRegistration.status, 201);

    creatorId = creatorRegistration.body.user.id;
    memberId = memberRegistration.body.user.id;

    // Log in to obtain authentication tokens.
    const creatorLogin = await request(app)
        .post('/api/auth/login')
        .send({
            email: creator.email,
            password: creator.password
        });

    const memberLogin = await request(app)
        .post('/api/auth/login')
        .send({
            email: member.email,
            password: member.password
        });

    assert.equal(creatorLogin.status, 200);
    assert.equal(memberLogin.status, 200);

    creatorToken = creatorLogin.body.token;
    memberToken = memberLogin.body.token;
});

test('Group routes should reject unauthenticated requests', async () => {
    const response = await request(app)
        .get('/api/groups');

    assert.equal(response.status, 401);
});

test('POST /api/groups should create a group', async () => {
    const response = await request(app)
        .post('/api/groups')
        .set('Authorization', `Bearer ${creatorToken}`)
        .send({ name: 'Integration Test Group' });

    assert.equal(response.status, 201);
    assert.equal(response.body.success, true);
    assert.equal(response.body.group.name, 'Integration Test Group');
    assert.equal(response.body.group.created_by, creatorId);

    groupId = response.body.group.id;
});

test('GET /api/groups should return the user groups', async () => {
    const response = await request(app)
        .get('/api/groups')
        .set('Authorization', `Bearer ${creatorToken}`);

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.ok(
        response.body.groups.some(group => group.id === groupId)
    );
});

test('GET /api/groups/:groupId should return group details', async () => {
    const response = await request(app)
        .get(`/api/groups/${groupId}`)
        .set('Authorization', `Bearer ${creatorToken}`);

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
});

test('GET /api/groups/:groupId should reject non-members', async () => {
    const response = await request(app)
        .get(`/api/groups/${groupId}`)
        .set('Authorization', `Bearer ${memberToken}`);

    assert.equal(response.status, 403);
});

test('POST /api/groups/:groupId/members should add a member', async () => {
    const response = await request(app)
        .post(`/api/groups/${groupId}/members`)
        .set('Authorization', `Bearer ${creatorToken}`)
        .send({ email: member.email });

    assert.equal(response.status, 201);
    assert.equal(response.body.success, true);
});

test('Adding an existing member should be rejected', async () => {
    const response = await request(app)
        .post(`/api/groups/${groupId}/members`)
        .set('Authorization', `Bearer ${creatorToken}`)
        .send({ email: member.email });

    assert.equal(response.status, 409);
});

test('Non-creators should not be allowed to add members', async () => {
    const response = await request(app)
        .post(`/api/groups/${groupId}/members`)
        .set('Authorization', `Bearer ${memberToken}`)
        .send({ email: creator.email });

    assert.equal(response.status, 403);
});

test('DELETE /api/groups/:groupId/members/:userId should remove a member', async () => {
    const response = await request(app)
        .delete(`/api/groups/${groupId}/members/${memberId}`)
        .set('Authorization', `Bearer ${creatorToken}`);

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
});

test('Group creator should not be allowed to remove themselves', async () => {
    const response = await request(app)
        .delete(`/api/groups/${groupId}/members/${creatorId}`)
        .set('Authorization', `Bearer ${creatorToken}`);

    assert.equal(response.status, 400);
});

after(async () => {
    if (groupId) {
        await pool.execute(
            'DELETE FROM group_members WHERE group_id = ?',
            [groupId]
        );

        await pool.execute(
            'DELETE FROM expense_groups WHERE id = ?',
            [groupId]
        );
    }

    if (creatorId && memberId) {
        await pool.execute(
            'DELETE FROM users WHERE id IN (?, ?)',
            [creatorId, memberId]
        );
    }

    await pool.end();
});
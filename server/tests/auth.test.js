const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const app = require('../server');
const pool = require('../config/db');

const testUser = {
    name: 'Expense Splitter Test',
    email: 'expense.splitter.test@example.com',
    password: 'TestPassword123'
};

test('POST /api/auth/register should register a new user', async () => {
    const response = await request(app)
        .post('/api/auth/register')
        .send(testUser);

    assert.equal(response.status, 201);
    assert.equal(response.body.success, true);
    assert.equal(response.body.user.name, testUser.name);
    assert.equal(response.body.user.email, testUser.email);
    assert.equal('password' in response.body.user, false);
});

test('POST /api/auth/register should reject duplicate email', async () => {
    const response = await request(app)
        .post('/api/auth/register')
        .send(testUser);

    assert.equal(response.status, 409);
    assert.equal(response.body.success, false);
});

test('POST /api/auth/login should log in with correct credentials', async () => {
    const response = await request(app)
        .post('/api/auth/login')
        .send({
            email: testUser.email,
            password: testUser.password
        });

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.ok(response.body.token);
    assert.equal(response.body.user.email, testUser.email);
});

test('POST /api/auth/login should reject incorrect password', async () => {
    const response = await request(app)
        .post('/api/auth/login')
        .send({
            email: testUser.email,
            password: 'WrongPassword123'
        });

    assert.equal(response.status, 401);
    assert.equal(response.body.success, false);
});

test('POST /api/auth/register should reject invalid input', async () => {
    const response = await request(app)
        .post('/api/auth/register')
        .send({
            name: '',
            email: 'invalid-email',
            password: '123'
        });

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
});

test('POST /api/auth/login should reject missing credentials', async () => {
    const response = await request(app)
        .post('/api/auth/login')
        .send({
            email: '',
            password: ''
        });

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
});

after(async () => {
    await pool.execute(
        'DELETE FROM users WHERE email = ?',
        [testUser.email]
    );

    await pool.end();
});
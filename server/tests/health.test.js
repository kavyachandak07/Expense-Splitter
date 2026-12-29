const { test, after } = require('node:test');
const pool = require('../config/db');
const assert = require('node:assert/strict');
const request = require('supertest');

const app = require('../server');

test('GET /api/health should return successful response when database is connected', async () => {
    const response = await request(app)
        .get('/api/health');

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.database, 'connected');
    assert.equal(
        response.body.message,
        'Expense Splitter API is running!'
    );
});

after(async () => {
    await pool.end();
});
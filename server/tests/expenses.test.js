const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const app = require('../server');
const pool = require('../config/db');

const creator = {
    name: 'Expense Test Creator',
    email: `expense.creator.${Date.now()}@example.com`,
    password: 'TestPassword123'
};

const member = {
    name: 'Expense Test Member',
    email: `expense.member.${Date.now()}@example.com`,
    password: 'TestPassword123'
};

let creatorToken;
let memberToken;
let creatorId;
let memberId;
let groupId;
let expenseId;

before(async () => {
    // Register test users.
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

    // Create a test group.
    const groupResponse = await request(app)
        .post('/api/groups')
        .set('Authorization', `Bearer ${creatorToken}`)
        .send({ name: 'Expense Integration Test Group' });

    assert.equal(groupResponse.status, 201);
    groupId = groupResponse.body.group.id;

    // Add the second user to the group.
    const memberResponse = await request(app)
        .post(`/api/groups/${groupId}/members`)
        .set('Authorization', `Bearer ${creatorToken}`)
        .send({ email: member.email });

    assert.equal(memberResponse.status, 201);
});

test('POST /api/groups/:groupId/expenses should reject unauthenticated requests', async () => {
    const response = await request(app)
        .post(`/api/groups/${groupId}/expenses`);

    assert.equal(response.status, 401);
});

test('POST /api/groups/:groupId/expenses should create an equally split expense', async () => {
    const response = await request(app)
        .post(`/api/groups/${groupId}/expenses`)
        .set('Authorization', `Bearer ${creatorToken}`)
        .send({
            description: 'Test Dinner',
            totalAmount: 1001,
            splitType: 'equal',
            payers: [
                { userId: creatorId, amountPaid: 1001 }
            ],
            splits: [
                { userId: creatorId },
                { userId: memberId }
            ]
        });

    assert.equal(response.status, 201);
    assert.equal(response.body.success, true);
    assert.equal(response.body.expense.totalAmount, 1001);
    assert.equal(response.body.expense.splitType, 'equal');

    const splits = response.body.expense.splits;

    assert.equal(splits.length, 2);
    assert.deepEqual(
        splits.map(split => split.amountOwed),
        [501, 500]
    );
    expenseId = response.body.expense.id;
});

test('POST /api/groups/:groupId/expenses should create an exactly split expense', async () => {
    const response = await request(app)
        .post(`/api/groups/${groupId}/expenses`)
        .set('Authorization', `Bearer ${creatorToken}`)
        .send({
            description: 'Test Exact Split',
            totalAmount: 1500,
            splitType: 'exact',
            payers: [
                { userId: creatorId, amountPaid: 1500 }
            ],
            splits: [
                { userId: creatorId, amountOwed: 1000 },
                { userId: memberId, amountOwed: 500 }
            ]
        });

    assert.equal(response.status, 201);
    assert.equal(response.body.success, true);
    assert.equal(response.body.expense.totalAmount, 1500);
    assert.equal(response.body.expense.splitType, 'exact');

    const splits = response.body.expense.splits;

    assert.equal(splits.length, 2);
    assert.deepEqual(
        splits.map(split => split.amountOwed),
        [1000, 500]
    );
});

test('POST /api/groups/:groupId/expenses should create a percentage split expense', async () => {
    const response = await request(app)
        .post(`/api/groups/${groupId}/expenses`)
        .set('Authorization', `Bearer ${creatorToken}`)
        .send({
            description: 'Test Percentage Split',
            totalAmount: 1001,
            splitType: 'percentage',
            payers: [
                { userId: creatorId, amountPaid: 1001 }
            ],
            splits: [
                { userId: creatorId, percentage: 60 },
                { userId: memberId, percentage: 40 }
            ]
        });

    assert.equal(response.status, 201);
    assert.equal(response.body.success, true);
    assert.equal(response.body.expense.totalAmount, 1001);
    assert.equal(response.body.expense.splitType, 'percentage');

    const splits = response.body.expense.splits;

    assert.equal(splits.length, 2);
    assert.deepEqual(
        splits.map(split => split.amountOwed),
        [601, 400]
    );
});

test('POST /api/groups/:groupId/expenses should support multiple payers', async () => {
    const response = await request(app)
        .post(`/api/groups/${groupId}/expenses`)
        .set('Authorization', `Bearer ${creatorToken}`)
        .send({
            description: 'Test Multiple Payers',
            totalAmount: 1000,
            splitType: 'equal',
            payers: [
                { userId: creatorId, amountPaid: 600 },
                { userId: memberId, amountPaid: 400 }
            ],
            splits: [
                { userId: creatorId },
                { userId: memberId }
            ]
        });

    assert.equal(response.status, 201);
    assert.equal(response.body.success, true);

    const payers = response.body.expense.payers;
    const splits = response.body.expense.splits;

    assert.equal(payers.length, 2);
    assert.deepEqual(
        payers.map(payer => payer.amountPaid),
        [600, 400]
    );

    assert.deepEqual(
        splits.map(split => split.amountOwed),
        [500, 500]
    );
});

test('POST /api/groups/:groupId/expenses should reject payer amounts that do not match total amount', async () => {
    const response = await request(app)
        .post(`/api/groups/${groupId}/expenses`)
        .set('Authorization', `Bearer ${creatorToken}`)
        .send({
            description: 'Invalid Payer Total',
            totalAmount: 1000,
            splitType: 'equal',
            payers: [
                { userId: creatorId, amountPaid: 600 },
                { userId: memberId, amountPaid: 300 }
            ],
            splits: [
                { userId: creatorId },
                { userId: memberId }
            ]
        });

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
});

test('POST /api/groups/:groupId/expenses should reject exact splits that do not match total amount', async () => {
    const response = await request(app)
        .post(`/api/groups/${groupId}/expenses`)
        .set('Authorization', `Bearer ${creatorToken}`)
        .send({
            description: 'Invalid Exact Split',
            totalAmount: 1000,
            splitType: 'exact',
            payers: [
                { userId: creatorId, amountPaid: 1000 }
            ],
            splits: [
                { userId: creatorId, amountOwed: 600 },
                { userId: memberId, amountOwed: 300 }
            ]
        });

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
});

test('POST /api/groups/:groupId/expenses should reject percentage splits that do not total 100', async () => {
    const response = await request(app)
        .post(`/api/groups/${groupId}/expenses`)
        .set('Authorization', `Bearer ${creatorToken}`)
        .send({
            description: 'Invalid Percentage Split',
            totalAmount: 1000,
            splitType: 'percentage',
            payers: [
                { userId: creatorId, amountPaid: 1000 }
            ],
            splits: [
                { userId: creatorId, percentage: 60 },
                { userId: memberId, percentage: 30 }
            ]
        });

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
});

test('POST /api/groups/:groupId/expenses should reject non-members', async () => {
    const nonMember = {
        name: 'Expense Test Non Member',
        email: `expense.nonmember.${Date.now()}@example.com`,
        password: 'TestPassword123'
    };

    const registration = await request(app)
        .post('/api/auth/register')
        .send(nonMember);

    assert.equal(registration.status, 201);

    const login = await request(app)
        .post('/api/auth/login')
        .send({
            email: nonMember.email,
            password: nonMember.password
        });

    assert.equal(login.status, 200);

    const response = await request(app)
        .post(`/api/groups/${groupId}/expenses`)
        .set('Authorization', `Bearer ${login.body.token}`)
        .send({
            description: 'Non Member Expense',
            totalAmount: 1000,
            splitType: 'equal',
            payers: [
                { userId: registration.body.user.id, amountPaid: 1000 }
            ],
            splits: [
                { userId: registration.body.user.id }
            ]
        });

    assert.equal(response.status, 403);
    assert.equal(response.body.success, false);

    await pool.execute(
        'DELETE FROM users WHERE id = ?',
        [registration.body.user.id]
    );
});

test('GET /api/groups/:groupId/expenses should return all group expenses', async () => {
    const response = await request(app)
        .get(`/api/groups/${groupId}/expenses`)
        .set('Authorization', `Bearer ${creatorToken}`);

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.ok(response.body.count >= 1);
    assert.ok(
        response.body.expenses.some(expense => expense.id === expenseId)
    );
});

test('GET /api/groups/:groupId/expenses/:expenseId should return expense details', async () => {
    const response = await request(app)
        .get(`/api/groups/${groupId}/expenses/${expenseId}`)
        .set('Authorization', `Bearer ${creatorToken}`);

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.expense.id, expenseId);
    assert.equal(response.body.expense.description, 'Test Dinner');
});

test('PUT /api/groups/:groupId/expenses/:expenseId should update an expense', async () => {
    const response = await request(app)
        .put(`/api/groups/${groupId}/expenses/${expenseId}`)
        .set('Authorization', `Bearer ${creatorToken}`)
        .send({
            description: 'Updated Test Dinner',
            totalAmount: 2000,
            splitType: 'exact',
            payers: [
                { userId: creatorId, amountPaid: 2000 }
            ],
            splits: [
                { userId: creatorId, amountOwed: 1200 },
                { userId: memberId, amountOwed: 800 }
            ]
        });

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.expense.description, 'Updated Test Dinner');
    assert.equal(response.body.expense.totalAmount, 2000);
    assert.equal(response.body.expense.splitType, 'exact');

    assert.deepEqual(
        response.body.expense.splits.map(split => split.amountOwed),
        [1200, 800]
    );
});

test('DELETE /api/groups/:groupId/expenses/:expenseId should delete an expense', async () => {
    const response = await request(app)
        .delete(`/api/groups/${groupId}/expenses/${expenseId}`)
        .set('Authorization', `Bearer ${creatorToken}`);

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
});

test('GET /api/groups/:groupId/expenses/:expenseId should return 404 for a deleted expense', async () => {
    const response = await request(app)
        .get(`/api/groups/${groupId}/expenses/${expenseId}`)
        .set('Authorization', `Bearer ${creatorToken}`);

    assert.equal(response.status, 404);
    assert.equal(response.body.success, false);
});

after(async () => {
    if (groupId) {
        await pool.execute(
            `DELETE ep FROM expense_payers ep
             JOIN expenses e ON ep.expense_id = e.id
             WHERE e.group_id = ?`,
            [groupId]
        );

        await pool.execute(
            `DELETE es FROM expense_splits es
             JOIN expenses e ON es.expense_id = e.id
             WHERE e.group_id = ?`,
            [groupId]
        );

        await pool.execute(
            'DELETE FROM expenses WHERE group_id = ?',
            [groupId]
        );

        await pool.execute(
            'DELETE FROM group_members WHERE group_id = ?',
            [groupId]
        );

        await pool.execute(
            'DELETE FROM expense_groups WHERE id = ?',
            [groupId]
        );
    }

    await pool.execute(
        'DELETE FROM users WHERE email IN (?, ?)',
        [creator.email, member.email]
    );

    await pool.end();
});
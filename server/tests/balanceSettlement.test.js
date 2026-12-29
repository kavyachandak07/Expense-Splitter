const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const app = require('../server');
const pool = require('../config/db');

const creator = {
    name: 'Balance Test Creator',
    email: `balance.creator.${Date.now()}@example.com`,
    password: 'TestPassword123'
};

const member = {
    name: 'Balance Test Member',
    email: `balance.member.${Date.now()}@example.com`,
    password: 'TestPassword123'
};

let creatorToken;
let memberToken;
let creatorId;
let memberId;
let groupId;

before(async () => {
    // Register both users.
    const creatorRegistration = await request(app)
        .post('/api/auth/register')
        .send(creator);

    const memberRegistration = await request(app)
        .post('/api/auth/register')
        .send(member);

    creatorId = creatorRegistration.body.user.id;
    memberId = memberRegistration.body.user.id;

    // Log in both users.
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

    creatorToken = creatorLogin.body.token;
    memberToken = memberLogin.body.token;

    // Create a group.
    const groupResponse = await request(app)
        .post('/api/groups')
        .set('Authorization', `Bearer ${creatorToken}`)
        .send({
            name: 'Balance Test Group'
        });

    groupId = groupResponse.body.group.id;

    // Add the second user to the group.
    await request(app)
        .post(`/api/groups/${groupId}/members`)
        .set('Authorization', `Bearer ${creatorToken}`)
        .send({
            email: member.email
        });

    // Create an expense: creator pays 1000 paise,
    // split equally between both members.
    await request(app)
        .post(`/api/groups/${groupId}/expenses`)
        .set('Authorization', `Bearer ${creatorToken}`)
        .send({
            description: 'Balance Test Expense',
            totalAmount: 1000,
            splitType: 'equal',
            payers: [
                {
                    userId: creatorId,
                    amountPaid: 1000
                }
            ],
            splits: [
                { userId: creatorId },
                { userId: memberId }
            ]
        });
});

test('GET /api/groups/:groupId/balances should return correct member balances', async () => {
    const response = await request(app)
        .get(`/api/groups/${groupId}/balances`)
        .set('Authorization', `Bearer ${creatorToken}`);

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.count, 2);

    const creatorBalance = response.body.balances.find(
        balance => balance.userId === creatorId
    );

    const memberBalance = response.body.balances.find(
        balance => balance.userId === memberId
    );

    assert.ok(creatorBalance);
    assert.ok(memberBalance);

    assert.equal(creatorBalance.totalPaid, 1000);
    assert.equal(creatorBalance.totalOwed, 500);
    assert.equal(creatorBalance.netBalance, 500);

    assert.equal(memberBalance.totalPaid, 0);
    assert.equal(memberBalance.totalOwed, 500);
    assert.equal(memberBalance.netBalance, -500);
});

test('GET /api/groups/:groupId/settlement-plan should return the correct settlement', async () => {
    const response = await request(app)
        .get(`/api/groups/${groupId}/settlement-plan`)
        .set('Authorization', `Bearer ${creatorToken}`);

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.transactionCount, 1);
    assert.equal(response.body.settlementPlan.length, 1);

    const settlement = response.body.settlementPlan[0];

    assert.equal(settlement.paidBy, memberId);
    assert.equal(settlement.paidTo, creatorId);
    assert.equal(settlement.amount, 500);
});

test('POST /api/groups/:groupId/settlements should record a settlement', async () => {
    const response = await request(app)
        .post(`/api/groups/${groupId}/settlements`)
        .set('Authorization', `Bearer ${memberToken}`)
        .send({
            paidBy: memberId,
            paidTo: creatorId,
            amount: 500
        });

    assert.equal(response.status, 201);
    assert.equal(response.body.success, true);
    assert.equal(response.body.settlement.paidBy, memberId);
    assert.equal(response.body.settlement.paidTo, creatorId);
    assert.equal(response.body.settlement.amount, 500);
});

test('Balances should become zero after recording the settlement', async () => {
    const response = await request(app)
        .get(`/api/groups/${groupId}/balances`)
        .set('Authorization', `Bearer ${creatorToken}`);

    assert.equal(response.status, 200);

    for (const balance of response.body.balances) {
        assert.equal(balance.netBalance, 0);
    }
});

test('Settlement plan should be empty after settling all debts', async () => {
    const response = await request(app)
        .get(`/api/groups/${groupId}/settlement-plan`)
        .set('Authorization', `Bearer ${creatorToken}`);

    assert.equal(response.status, 200);
    assert.equal(response.body.transactionCount, 0);
    assert.equal(response.body.settlementPlan.length, 0);
});

test('Settlement endpoint should reject unauthenticated requests', async () => {
    const response = await request(app)
        .post(`/api/groups/${groupId}/settlements`)
        .send({
            paidBy: memberId,
            paidTo: creatorId,
            amount: 500
        });

    assert.equal(response.status, 401);
    assert.equal(response.body.success, false);
});

test('Settlement endpoint should reject requests from someone other than the payer', async () => {
    const response = await request(app)
        .post(`/api/groups/${groupId}/settlements`)
        .set('Authorization', `Bearer ${creatorToken}`)
        .send({
            paidBy: memberId,
            paidTo: creatorId,
            amount: 500
        });

    assert.equal(response.status, 403);
    assert.equal(response.body.success, false);
});

test('Settlement endpoint should reject invalid amounts', async () => {
    const response = await request(app)
        .post(`/api/groups/${groupId}/settlements`)
        .set('Authorization', `Bearer ${memberToken}`)
        .send({
            paidBy: memberId,
            paidTo: creatorId,
            amount: 0
        });

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
});

after(async () => {
    if (groupId) {
        await pool.execute(
            'DELETE FROM settlements WHERE group_id = ?',
            [groupId]
        );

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
const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const { rupeesToPaise, percentToBps, calculateSplits } = require('../utils/splitCalculator');
const UserModel = require('../models/userModel');
const GroupModel = require('../models/groupModel');
const ExpenseModel = require('../models/expenseModel');
const app = require('../server');

let users = [];
let groups = [];
let memberships = [];
let expenses = [];
let nextUserId = 1;
let nextGroupId = 1;
let nextExpenseId = 1;

function resetStore() {
  users = [];
  groups = [];
  memberships = [];
  expenses = [];
  nextUserId = 1;
  nextGroupId = 1;
  nextExpenseId = 1;
}

UserModel.findByEmail = async (email) => users.find((u) => u.email === email) || null;
UserModel.findById = async (id) => {
  const u = users.find((x) => x.id === id);
  if (!u) return null;
  const { password_hash, ...safe } = u;
  return safe;
};
UserModel.create = async ({ name, email, passwordHash }) => {
  const u = {
    id: nextUserId++,
    name,
    email,
    password_hash: passwordHash,
    created_at: new Date().toISOString(),
  };
  users.push(u);
  return UserModel.findById(u.id);
};

GroupModel.create = async ({ name, description, createdBy }) => {
  const g = {
    id: nextGroupId++,
    name,
    description: description || null,
    created_by: createdBy,
    created_at: new Date().toISOString(),
  };
  groups.push(g);
  memberships.push({
    id: memberships.length + 1,
    group_id: g.id,
    user_id: createdBy,
    role: 'ADMIN',
    joined_at: new Date().toISOString(),
  });
  return g;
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
GroupModel.findById = async (id) => groups.find((g) => g.id === id) || null;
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

function enrichExpense(exp) {
  const payer = users.find((u) => u.id === exp.paid_by);
  return {
    ...exp,
    paid_by_name: payer.name,
    paid_by_email: payer.email,
    splits: exp.splits.map((s) => {
      const u = users.find((usr) => usr.id === s.user_id);
      return {
        ...s,
        user_name: u.name,
        user_email: u.email,
      };
    }),
  };
}

ExpenseModel.create = async ({ groupId, paidBy, description, amountPaise, splitType, expenseDate, splits }) => {
  const exp = {
    id: nextExpenseId++,
    group_id: groupId,
    paid_by: paidBy,
    description,
    amount_paise: amountPaise,
    split_type: splitType,
    expense_date: expenseDate,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    splits: splits.map((s, idx) => ({ id: idx + 1, ...s })),
  };
  expenses.push(exp);
  return enrichExpense(exp);
};
ExpenseModel.findByGroupId = async (groupId) =>
  expenses
    .filter((e) => e.group_id === groupId)
    .sort((a, b) => (b.expense_date.localeCompare(a.expense_date) || b.id - a.id))
    .map(enrichExpense);
ExpenseModel.findById = async (id) => {
  const exp = expenses.find((e) => e.id === id);
  return exp ? enrichExpense(exp) : null;
};
ExpenseModel.update = async (id, { paidBy, description, amountPaise, splitType, expenseDate, splits }) => {
  const exp = expenses.find((e) => e.id === id);
  exp.paid_by = paidBy;
  exp.description = description;
  exp.amount_paise = amountPaise;
  exp.split_type = splitType;
  exp.expense_date = expenseDate;
  exp.updated_at = new Date().toISOString();
  exp.splits = splits.map((s, idx) => ({ id: idx + 1, ...s }));
  return enrichExpense(exp);
};
ExpenseModel.remove = async (id) => {
  const prev = expenses.length;
  expenses = expenses.filter((e) => e.id !== id);
  return expenses.length < prev;
};

describe('splitCalculator unit tests', () => {
  it('converts rupees and percentages into exact integers', () => {
    assert.equal(rupeesToPaise('100'), 10000);
    assert.equal(rupeesToPaise('19.99'), 1999);
    assert.equal(rupeesToPaise(45.5), 4550);
    assert.throws(() => rupeesToPaise('12.345'));
    assert.throws(() => rupeesToPaise(12.345));
    assert.throws(() => rupeesToPaise(-10));

    assert.equal(percentToBps('33.33'), 3333);
    assert.equal(percentToBps(100), 10000);
    assert.throws(() => percentToBps('33.335'));
    assert.throws(() => percentToBps(33.335));
    assert.throws(() => percentToBps('101'));
  });

  it('distributes EQUAL remainder paise deterministically', () => {
    const validMemberIds = new Set([1, 2, 3]);
    const result = calculateSplits({
      amountPaise: 10000,
      splitType: 'EQUAL',
      participantIds: [1, 2, 3],
      validMemberIds,
    });
    assert.deepEqual(
      result.map((s) => s.share_paise),
      [3334, 3333, 3333]
    );
    assert.equal(
      result.reduce((acc, s) => acc + s.share_paise, 0),
      10000
    );
  });

  it('validates EXACT split sums and rejects mismatches', () => {
    const validMemberIds = new Set([1, 2]);
    const ok = calculateSplits({
      amountPaise: 5000,
      splitType: 'EXACT',
      splits: [
        { user_id: 1, amount_paise: 3200 },
        { user_id: 2, amount_paise: 1800 },
      ],
      validMemberIds,
    });
    assert.equal(ok[0].share_paise, 3200);
    assert.equal(ok[1].share_paise, 1800);

    assert.throws(
      () =>
        calculateSplits({
          amountPaise: 5000,
          splitType: 'EXACT',
          splits: [
            { user_id: 1, amount_paise: 3000 },
            { user_id: 2, amount_paise: 1800 },
          ],
          validMemberIds,
        }),
      /must equal total amount/
    );
  });

  it('computes PERCENTAGE splits with Largest Remainder rounding', () => {
    const validMemberIds = new Set([1, 2, 3]);
    const result = calculateSplits({
      amountPaise: 10001, // ₹100.01 split 50%, 25%, 25% -> 5000.5, 2500.25, 2500.25 -> 5001, 2500, 2500
      splitType: 'PERCENTAGE',
      splits: [
        { user_id: 1, percentage: '50' },
        { user_id: 2, percentage: '25' },
        { user_id: 3, percentage: '25' },
      ],
      validMemberIds,
    });
    assert.deepEqual(
      result.map((s) => s.share_paise),
      [5001, 2500, 2500]
    );
    assert.equal(
      result.reduce((acc, s) => acc + s.share_paise, 0),
      10001
    );

    assert.throws(
      () =>
        calculateSplits({
          amountPaise: 10000,
          splitType: 'PERCENTAGE',
          splits: [
            { user_id: 1, percentage: 60 },
            { user_id: 2, percentage: 30 },
          ],
          validMemberIds,
        }),
      /must total 100%/
    );
  });

  it('maintains exact BigInt precision for large safe-integer PERCENTAGE splits', () => {
    const validMemberIds = new Set([1, 2, 3]);
    const largeAmount = 9007199254740001; // amount * bps exceeds Number.MAX_SAFE_INTEGER
    const result = calculateSplits({
      amountPaise: largeAmount,
      splitType: 'PERCENTAGE',
      splits: [
        { user_id: 1, percentage: '33.33' },
        { user_id: 2, percentage: '33.33' },
        { user_id: 3, percentage: '33.34' },
      ],
      validMemberIds,
    });
    const total = result.reduce((acc, s) => acc + s.share_paise, 0);
    assert.equal(total, largeAmount);
    assert.equal(result[2].share_paise > result[0].share_paise, true);
  });
});

describe('Week 2 Expense CRUD & Splitting API', () => {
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

  it('creates EQUAL, EXACT, PERCENTAGE expenses, lists history, edits, and deletes', async () => {
    const u1 = await request('/auth/register', {
      method: 'POST',
      body: { name: 'Aarav', email: 'aarav@test.com', password: 'password1' },
    });
    const u2 = await request('/auth/register', {
      method: 'POST',
      body: { name: 'Riya', email: 'riya@test.com', password: 'password2' },
    });
    const outsider = await request('/auth/register', {
      method: 'POST',
      body: { name: 'Outsider', email: 'out@test.com', password: 'password3' },
    });

    const grp = await request('/groups', {
      method: 'POST',
      token: u1.data.token,
      body: { name: 'Hostel Room' },
    });
    const groupId = grp.data.group.id;

    await request(`/groups/${groupId}/members`, {
      method: 'POST',
      token: u1.data.token,
      body: { email: 'riya@test.com' },
    });

    // 1. Add EQUAL expense (₹100.01 = 10001 paise)
    const eqRes = await request(`/groups/${groupId}/expenses`, {
      method: 'POST',
      token: u1.data.token,
      body: {
        description: 'WiFi Bill',
        amount_paise: 10001,
        split_type: 'EQUAL',
        expense_date: '2026-12-27',
      },
    });
    assert.equal(eqRes.status, 201);
    assert.equal(eqRes.data.expense.splits.length, 2);
    assert.equal(eqRes.data.expense.splits[0].share_paise, 5001);
    assert.equal(eqRes.data.expense.splits[1].share_paise, 5000);

    // 2. Add EXACT expense
    const exRes = await request(`/groups/${groupId}/expenses`, {
      method: 'POST',
      token: u2.data.token,
      body: {
        description: 'Groceries',
        amount_paise: 4500,
        paid_by: u2.data.user.id,
        split_type: 'EXACT',
        splits: [
          { user_id: u1.data.user.id, amount_paise: 1500 },
          { user_id: u2.data.user.id, amount_paise: 3000 },
        ],
      },
    });
    assert.equal(exRes.status, 201);
    assert.equal(exRes.data.expense.paid_by, u2.data.user.id);

    // 3. Add PERCENTAGE expense
    const pctRes = await request(`/groups/${groupId}/expenses`, {
      method: 'POST',
      token: u1.data.token,
      body: {
        description: 'Electricity',
        amount_paise: 20000,
        split_type: 'PERCENTAGE',
        splits: [
          { user_id: u1.data.user.id, percentage: 60 },
          { user_id: u2.data.user.id, percentage: 40 },
        ],
      },
    });
    assert.equal(pctRes.status, 201);
    assert.equal(pctRes.data.expense.splits[0].share_paise, 12000);
    assert.equal(pctRes.data.expense.splits[1].share_paise, 8000);

    // 4. Outsider cannot view group expenses
    const outsiderRes = await request(`/groups/${groupId}/expenses`, {
      token: outsider.data.token,
    });
    assert.equal(outsiderRes.status, 403);

    // 5. List expense history
    const listRes = await request(`/groups/${groupId}/expenses`, {
      token: u1.data.token,
    });
    assert.equal(listRes.status, 200);
    assert.equal(listRes.data.expenses.length, 3);

    // 6. Edit expense (switch WiFi Bill to EXACT ₹120.00)
    const editRes = await request(`/expenses/${eqRes.data.expense.id}`, {
      method: 'PUT',
      token: u2.data.token,
      body: {
        description: 'WiFi + Router',
        amount_paise: 12000,
        paid_by: u1.data.user.id,
        split_type: 'EXACT',
        expense_date: '2026-12-27',
        splits: [
          { user_id: u1.data.user.id, amount_paise: 7000 },
          { user_id: u2.data.user.id, amount_paise: 5000 },
        ],
      },
    });
    assert.equal(editRes.status, 200);
    assert.equal(editRes.data.expense.description, 'WiFi + Router');
    assert.equal(editRes.data.expense.splits[0].share_paise, 7000);

    // 7. Delete expense
    const delRes = await request(`/expenses/${exRes.data.expense.id}`, {
      method: 'DELETE',
      token: u1.data.token,
    });
    assert.equal(delRes.status, 200);

    const afterList = await request(`/groups/${groupId}/expenses`, {
      token: u1.data.token,
    });
    assert.equal(afterList.data.expenses.length, 2);
  });

  it('enforces strict calendar and leap-year date validation', async () => {
    const u1 = await request('/auth/register', {
      method: 'POST',
      body: { name: 'Aarav', email: 'date@test.com', password: 'password1' },
    });
    const grp = await request('/groups', {
      method: 'POST',
      token: u1.data.token,
      body: { name: 'Date Group' },
    });
    const groupId = grp.data.group.id;

    for (const invalidDate of ['2026-02-30', '2025-02-29', '1900-02-29', '2026-04-31', '2026-13-01']) {
      const badRes = await request(`/groups/${groupId}/expenses`, {
        method: 'POST',
        token: u1.data.token,
        body: {
          description: 'Invalid date check',
          amount_paise: 1000,
          split_type: 'EQUAL',
          expense_date: invalidDate,
        },
      });
      assert.equal(badRes.status, 400, `Expected 400 for ${invalidDate}`);
    }

    for (const leapDate of ['2024-02-29', '2000-02-29']) {
      const okRes = await request(`/groups/${groupId}/expenses`, {
        method: 'POST',
        token: u1.data.token,
        body: {
          description: 'Leap year check',
          amount_paise: 1000,
          split_type: 'EQUAL',
          expense_date: leapDate,
        },
      });
      assert.equal(okRes.status, 201, `Expected 201 for ${leapDate}`);
    }
  });
});

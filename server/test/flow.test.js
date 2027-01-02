const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const U1 = "11111111-1111-4111-8111-111111111111", U2 = "22222222-2222-4222-8222-222222222222", U3 = "33333333-3333-4333-8333-333333333333";
const M1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", M2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", M3 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const G = "99999999-9999-4999-8999-999999999999";
const members = [{ id: M1, name: "Hemant", userId: U1 }, { id: M2, name: "Rahul", userId: U2 }, { id: M3, name: "Priya", userId: U3 }];
let db = [];
let n = 0;
const fake = {
  group: { findFirst: async ({ where }) => members.some((m) => m.userId === where.members.some.userId) ? { id: G, name: "Trip", ownerId: U1, members } : null },
  expense: {
    create: async ({ data }) => { const e = { id: "e" + ++n, ...data, createdAt: new Date(), updatedAt: new Date(), paidBy: members.find((m) => m.id === data.paidById), splits: data.splits.create.map((s) => ({ ...s, member: members.find((m) => m.id === s.memberId) })) }; db.push(e); return e; },
    findFirst: async ({ where }) => db.find((e) => e.id === where.id && e.groupId === where.groupId) || null,
    findMany: async () => db, count: async () => db.length,
    update: async ({ where, data }) => { const e = db.find((x) => x.id === where.id); const { splits, ...rest } = data; Object.assign(e, rest); if (splits) e.splits = splits.create.map((s) => ({ ...s, member: members.find((m) => m.id === s.memberId) })); if (rest.paidById) e.paidBy = members.find((m) => m.id === rest.paidById); return e; },
    delete: async ({ where }) => { db = db.filter((e) => e.id !== where.id); },
  },
  expenseSplit: { deleteMany: async () => {} },
  settlement: { findMany: async () => [] },
  $transaction: async (ops) => Promise.all(ops),
};
require.cache[path.resolve(__dirname, "../src/config/db.js")] = { id: "x", filename: "x", loaded: true, exports: fake };
const svc = require("../src/services/expense.service");
const v = require("../src/validators/expense.validator");

test("full flow: add, edit, balances, permissions, delete", async () => {
  const e1 = await svc.createExpense(U1, G, v.validateCreateExpense({ description: " Dinner  ", amount: 30000, splitType: "equal", category: "food" }));
  assert.equal(e1.splits.reduce((s, x) => s + x.amount, 0), 30000);
  assert.equal(e1.paidBy.name, "Hemant");

  const e2 = await svc.createExpense(U2, G, v.validateCreateExpense({ description: "Cab", amount: 10000, splitType: "EXACT", splits: [{ memberId: M1, amount: 2500 }, { memberId: M3, amount: 7500 }] }));
  const e3 = await svc.createExpense(U3, G, v.validateCreateExpense({ description: "Tickets", amount: 9999, splitType: "PERCENTAGE", paidById: M3, splits: [{ memberId: M1, percent: 33.33 }, { memberId: M2, percent: 33.33 }, { memberId: M3, percent: 33.34 }] }));

  const bal = await svc.getBalances(U1, G);
  assert.equal(bal.members.reduce((s, m) => s + m.net, 0), 0);
  assert.equal(bal.totalSpent, 49999);

  await assert.rejects(svc.updateExpense(U3, G, e1.id, { description: "x" }), /Only the person/);
  const edited = await svc.updateExpense(U1, G, e2.id, v.validateUpdateExpense({ amount: 12000, splitType: "EQUAL", memberIds: [M1, M2] }));
  assert.equal(edited.splits.reduce((s, x) => s + x.amount, 0), 12000);
  assert.equal((await svc.getBalances(U2, G)).members.reduce((s, m) => s + m.net, 0), 0);

  const list = await svc.listExpenses(U1, G, v.validateListQuery({ limit: "2" }));
  assert.equal(list.limit, 2);
  const sum = await svc.getSummary(U1, G);
  assert.equal(sum.expenseCount, 3);

  await assert.rejects(svc.createExpense("44444444-4444-4444-8444-444444444444", G, v.validateCreateExpense({ description: "x", amount: 100 })), /not found/);
  await svc.deleteExpense(U3, G, e3.id);
  assert.equal(db.length, 2);
});

test("validator rejects bad input", () => {
  assert.throws(() => v.validateCreateExpense({ description: "", amount: 100 }));
  assert.throws(() => v.validateCreateExpense({ description: "a", amount: "100" }));
  assert.throws(() => v.validateCreateExpense({ description: "a", amount: 100, category: "weird" }));
  assert.throws(() => v.validateCreateExpense({ description: "a", amount: 100, splitType: "EXACT" }), /splits/);
  assert.throws(() => v.validateUpdateExpense({}));
  assert.throws(() => v.validateListQuery({ limit: "1000" }));
  assert.throws(() => v.parseId("1"));
});

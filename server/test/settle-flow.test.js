const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const U1 = "11111111-1111-4111-8111-111111111111", U2 = "22222222-2222-4222-8222-222222222222", U3 = "33333333-3333-4333-8333-333333333333", U9 = "99999999-0000-4000-8000-000000000009";
const M1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", M2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", M3 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const G = "99999999-9999-4999-8999-999999999999";
const members = [{ id: M1, name: "Hemant", userId: U1 }, { id: M2, name: "Rahul", userId: U2 }, { id: M3, name: "Priya", userId: U3 }];
const nm = (id) => members.find((m) => m.id === id);
let sdb = [], n = 0;
const expenses = [
  { paidById: M1, amount: 3000, category: "food", description: "Dinner", splits: [{ memberId: M1, amount: 1000 }, { memberId: M2, amount: 1000 }, { memberId: M3, amount: 1000 }] },
];
const fake = {
  group: { findFirst: async ({ where }) => members.some((m) => m.userId === where.members.some.userId) ? { id: G, name: "Trip", ownerId: U1, members } : null },
  expense: { findMany: async () => expenses },
  settlement: {
    findMany: async (args = {}) => { const rows = sdb.map((s) => ({ ...s, fromMember: nm(s.fromMemberId), toMember: nm(s.toMemberId) })); return args.skip !== undefined ? rows.slice(args.skip, args.skip + args.take) : rows; },
    count: async () => sdb.length,
    create: async ({ data }) => { const s = { id: "s" + ++n, ...data, createdAt: new Date() }; sdb.push(s); return { ...s, fromMember: nm(s.fromMemberId), toMember: nm(s.toMemberId) }; },
    findFirst: async ({ where }) => {
      const row = sdb.find(s => s.id === where.id && s.groupId === where.groupId);
      return row ? { ...row, fromMember: nm(row.fromMemberId), toMember: nm(row.toMemberId) } : null;
    },
    delete: async ({ where }) => { sdb = sdb.filter((s) => s.id !== where.id); },
  },
};
require.cache[path.resolve(__dirname, "../src/config/db.js")] = { id: "x", filename: "x", loaded: true, exports: fake };
const svc = require("../src/services/settlement.service");
const exp = require("../src/services/expense.service");
const v = require("../src/validators/settlement.validator");

test("plan, record, undo and permissions", async () => {
  let plan = await svc.getSettlePlan(U1, G);
  assert.equal(plan.afterCount, 2);
  assert.equal(plan.allSettled, false);
  assert.equal(plan.mine.length, 2);

  const s1 = await svc.recordSettlement(U2, G, v.validateCreateSettlement({ toMemberId: M1, amount: 1000, note: "UPI" }));
  assert.equal(s1.from.name, "Rahul");
  assert.equal(s1.canModify, true);
  plan = await svc.getSettlePlan(U1, G);
  assert.equal(plan.afterCount, 1);
  assert.equal((await exp.getBalances(U1, G)).members.reduce((s, m) => s + m.net, 0), 0);
  assert.equal((await exp.getBalances(U2, G)).me.net, 0);

  await assert.rejects(svc.recordSettlement(U3, G, v.validateCreateSettlement({ fromMemberId: M2, toMemberId: M1, amount: 5 })), /only record/);

  const s2 = await svc.recordSettlement(U1, G, v.validateCreateSettlement({ fromMemberId: M3, toMemberId: M1, amount: 1000 }));
  assert.equal((await svc.getSettlePlan(U1, G)).allSettled, true);

  await assert.rejects(svc.recordSettlement(U1, G, v.validateCreateSettlement({ toMemberId: M1, amount: 100 })), /two different/);
  await assert.rejects(svc.recordSettlement(U2, G, v.validateCreateSettlement({ toMemberId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", amount: 100 })), /members/);
  await assert.rejects(svc.recordSettlement(U2, G, v.validateCreateSettlement({ toMemberId: M1, amount: 0 })), /greater than 0/);
  await assert.rejects(svc.recordSettlement(U2, G, v.validateCreateSettlement({ toMemberId: M1, amount: 10.5 })), /whole number/);
  assert.throws(() => v.validateCreateSettlement({ amount: 5 }), /toMemberId/);
  assert.throws(() => v.validateCreateSettlement({ toMemberId: M1, amount: "5" }), /amount/);
  await assert.rejects(svc.getSettlePlan(U9, G), /not found/);

  const list = await svc.listSettlements(U1, G, v.validateSettlementList({}));
  assert.equal(list.total, 2);

  await assert.rejects(svc.deleteSettlement(U3, G, s1.id), /Only the person/);
  await svc.deleteSettlement(U2, G, s1.id);
  await assert.rejects(svc.deleteSettlement(U2, G, s1.id), /not found/);
  assert.equal((await svc.getSettlePlan(U1, G)).afterCount, 1);
  await svc.deleteSettlement(U1, G, s2.id);
  assert.equal((await svc.getSettlePlan(U1, G)).afterCount, 2);
});

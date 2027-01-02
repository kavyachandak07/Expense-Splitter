const test = require("node:test");
const assert = require("node:assert/strict");
const { computeSplits, computeBalances, pairwiseDebts, simplifyDebts } = require("../src/services/split.service");

const ids = ["a", "b", "c", "d", "e", "f"];
const members = ids.map((id) => ({ id, name: id.toUpperCase() }));
const set = new Set(ids);

function applyAll(balances, transfers) {
  const net = new Map(balances.map((b) => [b.memberId, b.net]));
  for (const t of transfers) {
    net.set(t.fromMemberId, net.get(t.fromMemberId) + t.amount);
    net.set(t.toMemberId, net.get(t.toMemberId) - t.amount);
  }
  return [...net.values()];
}

test("6 messy debts simplify to 3 or fewer payments", () => {
  const group = new Set(["a", "b", "c", "d"]);
  const expenses = [
    { paidById: "a", amount: 1000, splits: computeSplits({ splitType: "EQUAL", amount: 1000 }, group) },
    { paidById: "b", amount: 800, splits: computeSplits({ splitType: "EQUAL", amount: 800, memberIds: ["b", "c", "d"] }, group) },
    { paidById: "c", amount: 600, splits: computeSplits({ splitType: "EQUAL", amount: 600, memberIds: ["a", "c", "d"] }, group) },
    { paidById: "d", amount: 400, splits: computeSplits({ splitType: "EQUAL", amount: 400, memberIds: ["a", "b", "d"] }, group) },
  ];
  const bal = computeBalances(members.slice(0, 4), expenses);
  const before = pairwiseDebts(expenses);
  const plan = simplifyDebts(bal);
  assert.ok(before.length >= 5, `expected several debts, got ${before.length}`);
  assert.ok(plan.length <= 3, `expected <= 3 payments, got ${plan.length}`);
  assert.ok(plan.length < before.length);
  assert.ok(applyAll(bal, plan).every((n) => n === 0));
});

test("a simple chain A owes B owes C becomes one payment", () => {
  const bal = [{ memberId: "a", net: -500 }, { memberId: "b", net: 0 }, { memberId: "c", net: 500 }];
  assert.deepEqual(simplifyDebts(bal), [{ fromMemberId: "a", toMemberId: "c", amount: 500 }]);
});

test("exact matches are paired first", () => {
  const bal = [{ memberId: "a", net: -300 }, { memberId: "b", net: -700 }, { memberId: "c", net: 300 }, { memberId: "d", net: 700 }];
  const plan = simplifyDebts(bal);
  assert.equal(plan.length, 2);
});

test("already settled -> no payments", () => {
  assert.deepEqual(simplifyDebts([{ memberId: "a", net: 0 }, { memberId: "b", net: 0 }]), []);
});

test("fuzz: always clears every balance with at most n-1 payments, whole paise only", () => {
  let seed = 12345;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  for (let round = 0; round < 500; round++) {
    const n = 2 + rnd(5);
    const nets = Array.from({ length: n - 1 }, () => rnd(20001) - 10000);
    nets.push(-nets.reduce((s, x) => s + x, 0));
    const bal = nets.map((net, i) => ({ memberId: ids[i], net }));
    const plan = simplifyDebts(bal);
    assert.ok(plan.length <= n - 1);
    assert.ok(plan.every((t) => Number.isInteger(t.amount) && t.amount > 0 && t.fromMemberId !== t.toMemberId));
    assert.ok(applyAll(bal, plan).every((x) => x === 0));
  }
});

test("settlements reduce balances and keep the total at zero", () => {
  const group = new Set(["a", "b", "c"]);
  const exp = [{ paidById: "a", amount: 3000, splits: computeSplits({ splitType: "EQUAL", amount: 3000 }, group) }];
  const m3 = members.slice(0, 3);
  const before = computeBalances(m3, exp);
  assert.equal(before.find((r) => r.memberId === "b").net, -1000);
  const settle = [{ fromMemberId: "b", toMemberId: "a", amount: 1000 }];
  const after = computeBalances(m3, exp, settle);
  assert.equal(after.find((r) => r.memberId === "b").net, 0);
  assert.equal(after.find((r) => r.memberId === "a").net, 1000);
  assert.equal(after.reduce((s, r) => s + r.net, 0), 0);
  assert.equal(simplifyDebts(after).length, 1);
  assert.equal(pairwiseDebts(exp, settle).length, 1);
  const full = [...settle, { fromMemberId: "c", toMemberId: "a", amount: 1000 }];
  assert.equal(simplifyDebts(computeBalances(m3, exp, full)).length, 0);
  assert.equal(pairwiseDebts(exp, full).length, 0);
});

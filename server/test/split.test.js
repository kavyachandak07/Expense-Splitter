const test = require("node:test");
const assert = require("node:assert/strict");
const { computeSplits, computeBalances, MAX_AMOUNT } = require("../src/services/split.service");

const group = new Set(["a", "b", "c"]);
const sum = (rows) => rows.reduce((s, r) => s + r.amount, 0);

test("equal: 100 paise among 3 -> 34, 33, 33 and sums to 100", () => {
  const r = computeSplits({ splitType: "EQUAL", amount: 100 }, group);
  assert.deepEqual(r.map((x) => x.amount), [34, 33, 33]);
  assert.equal(sum(r), 100);
});

test("equal: subset of members", () => {
  const r = computeSplits({ splitType: "EQUAL", amount: 1001, memberIds: ["a", "c"] }, group);
  assert.equal(r.length, 2);
  assert.equal(sum(r), 1001);
});

test("equal: always sums to the total (many amounts)", () => {
  for (let amount = 1; amount < 2000; amount++) {
    assert.equal(sum(computeSplits({ splitType: "EQUAL", amount }, group)), amount);
  }
});

test("exact: must add up", () => {
  const ok = computeSplits({ splitType: "EXACT", amount: 500, splits: [{ memberId: "a", amount: 200 }, { memberId: "b", amount: 300 }] }, group);
  assert.equal(sum(ok), 500);
  assert.throws(() => computeSplits({ splitType: "EXACT", amount: 500, splits: [{ memberId: "a", amount: 200 }, { memberId: "b", amount: 200 }] }, group), /add up/);
});

test("exact: rejects floats and negatives", () => {
  assert.throws(() => computeSplits({ splitType: "EXACT", amount: 100, splits: [{ memberId: "a", amount: 10.5 }, { memberId: "b", amount: 89.5 }] }, group));
  assert.throws(() => computeSplits({ splitType: "EXACT", amount: 100, splits: [{ memberId: "a", amount: -10 }, { memberId: "b", amount: 110 }] }, group));
});

test("percentage: 33.33 / 33.33 / 33.34 of 100 paise sums to 100", () => {
  const r = computeSplits({ splitType: "PERCENTAGE", amount: 100, splits: [{ memberId: "a", percent: 33.33 }, { memberId: "b", percent: 33.33 }, { memberId: "c", percent: 33.34 }] }, group);
  assert.equal(sum(r), 100);
});

test("percentage: awkward amounts always sum to the total", () => {
  for (let amount = 1; amount < 3000; amount += 7) {
    const r = computeSplits({ splitType: "PERCENTAGE", amount, splits: [{ memberId: "a", percent: 12.5 }, { memberId: "b", percent: 37.5 }, { memberId: "c", percent: 50 }] }, group);
    assert.equal(sum(r), amount);
  }
});

test("percentage: must be 100 and max 2 decimals", () => {
  assert.throws(() => computeSplits({ splitType: "PERCENTAGE", amount: 100, splits: [{ memberId: "a", percent: 50 }, { memberId: "b", percent: 40 }] }, group), /100/);
  assert.throws(() => computeSplits({ splitType: "PERCENTAGE", amount: 100, splits: [{ memberId: "a", percent: 33.333 }, { memberId: "b", percent: 66.667 }] }, group), /decimal/);
});

test("rejects outsiders, duplicates, bad totals", () => {
  assert.throws(() => computeSplits({ splitType: "EQUAL", amount: 100, memberIds: ["a", "zzz"] }, group), /belong/);
  assert.throws(() => computeSplits({ splitType: "EQUAL", amount: 100, memberIds: ["a", "a"] }, group), /twice/);
  assert.throws(() => computeSplits({ splitType: "EQUAL", amount: 0 }, group));
  assert.throws(() => computeSplits({ splitType: "EQUAL", amount: 12.5 }, group));
  assert.throws(() => computeSplits({ splitType: "EQUAL", amount: MAX_AMOUNT + 1 }, group));
});

test("balances always net to zero", () => {
  const members = [{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "c", name: "C" }];
  const expenses = [
    { paidById: "a", amount: 1000, splits: computeSplits({ splitType: "EQUAL", amount: 1000 }, group) },
    { paidById: "b", amount: 333, splits: computeSplits({ splitType: "EQUAL", amount: 333, memberIds: ["a", "b"] }, group) },
  ];
  const rows = computeBalances(members, expenses);
  assert.equal(rows.reduce((s, r) => s + r.net, 0), 0);
  assert.equal(rows.find((r) => r.memberId === "a").paid, 1000);
});

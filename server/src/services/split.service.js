const { badRequest } = require("../utils/HttpError");

const MAX_AMOUNT = 1_000_000_000;

function assertTotal(amount) {
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw badRequest("amount must be a whole number of paise greater than 0");
  }
  if (amount > MAX_AMOUNT) throw badRequest("amount is too large (max 1 crore rupees)");
}

function assertNoDuplicates(ids, label) {
  if (new Set(ids).size !== ids.length) throw badRequest(`${label} contains the same member twice`);
}

function assertInGroup(ids, groupMemberIds) {
  for (const id of ids) {
    if (!groupMemberIds.has(id)) throw badRequest("Every member in the split must belong to this group");
  }
}

function equalSplit(total, memberIds) {
  if (memberIds.length === 0) throw badRequest("Pick at least one member to split with");
  const sorted = [...memberIds].sort();
  const base = Math.floor(total / sorted.length);
  const extra = total - base * sorted.length;
  return sorted.map((memberId, i) => ({ memberId, amount: base + (i < extra ? 1 : 0) }));
}

function exactSplit(total, entries) {
  const kept = [];
  for (const e of entries) {
    if (!Number.isSafeInteger(e.amount) || e.amount < 0) {
      throw badRequest("Each exact amount must be a whole number of paise (0 or more)");
    }
    if (e.amount > 0) kept.push({ memberId: e.memberId, amount: e.amount });
  }
  if (kept.length === 0) throw badRequest("At least one person must owe something");
  const sum = kept.reduce((s, e) => s + e.amount, 0);
  if (sum !== total) {
    throw badRequest(`Exact amounts add up to ${sum} paise but the expense is ${total} paise`);
  }
  return kept;
}

function percentageSplit(total, entries) {
  const withBp = [];
  for (const e of entries) {
    const p = e.percent;
    if (typeof p !== "number" || !Number.isFinite(p) || p < 0 || p > 100) {
      throw badRequest("Each percent must be a number between 0 and 100");
    }
    const bp = Math.round(p * 100);
    if (Math.abs(p * 100 - bp) > 1e-6) throw badRequest("Percent can have at most 2 decimal places");
    if (bp > 0) withBp.push({ memberId: e.memberId, bp });
  }
  if (withBp.length === 0) throw badRequest("At least one person must have a share");
  const totalBp = withBp.reduce((s, e) => s + e.bp, 0);
  if (totalBp !== 10000) throw badRequest("Percentages must add up to exactly 100");

  const rows = withBp.map((e, index) => {
    const product = total * e.bp;
    return { memberId: e.memberId, index, amount: Math.floor(product / 10000), rem: product % 10000 };
  });
  let leftover = total - rows.reduce((s, r) => s + r.amount, 0);
  const byRemainder = [...rows].sort((a, b) => b.rem - a.rem || a.index - b.index);
  for (let i = 0; leftover > 0; i++, leftover--) byRemainder[i % byRemainder.length].amount += 1;
  return rows.map(({ memberId, amount }) => ({ memberId, amount }));
}

function computeSplits(input, groupMemberIds) {
  const { splitType, amount } = input;
  assertTotal(amount);

  let result;
  if (splitType === "EQUAL") {
    const ids = input.memberIds && input.memberIds.length ? input.memberIds : [...groupMemberIds];
    assertNoDuplicates(ids, "memberIds");
    assertInGroup(ids, groupMemberIds);
    result = equalSplit(amount, ids);
  } else if (splitType === "EXACT" || splitType === "PERCENTAGE") {
    const entries = input.splits || [];
    if (entries.length === 0) throw badRequest("splits is required for this split type");
    const ids = entries.map((e) => e.memberId);
    assertNoDuplicates(ids, "splits");
    assertInGroup(ids, groupMemberIds);
    result = splitType === "EXACT" ? exactSplit(amount, entries) : percentageSplit(amount, entries);
  } else {
    throw badRequest("splitType must be EQUAL, EXACT or PERCENTAGE");
  }

  const check = result.reduce((s, r) => s + r.amount, 0);
  if (check !== amount) throw new Error("Internal error: split does not add up");
  return result;
}

function computeBalances(members, expenses, settlements = []) {
  const map = new Map(members.map((m) => [m.id, { memberId: m.id, name: m.name, paid: 0, owed: 0, sent: 0, received: 0, net: 0 }]));
  for (const exp of expenses) {
    const payer = map.get(exp.paidById);
    if (payer) payer.paid += exp.amount;
    for (const s of exp.splits) {
      const row = map.get(s.memberId);
      if (row) row.owed += s.amount;
    }
  }
  for (const st of settlements) {
    const from = map.get(st.fromMemberId);
    const to = map.get(st.toMemberId);
    if (from) from.sent += st.amount;
    if (to) to.received += st.amount;
  }
  for (const row of map.values()) row.net = row.paid - row.owed + row.sent - row.received;
  return [...map.values()];
}

function pairwiseDebts(expenses, settlements = []) {
  const map = new Map();
  const add = (debtor, creditor, amount) => {
    if (debtor === creditor) return;
    const flip = debtor > creditor;
    const [a, b] = flip ? [creditor, debtor] : [debtor, creditor];
    const key = `${a}|${b}`;
    map.set(key, (map.get(key) || 0) + (flip ? -amount : amount));
  };
  for (const exp of expenses) for (const s of exp.splits) add(s.memberId, exp.paidById, s.amount);
  for (const st of settlements) add(st.fromMemberId, st.toMemberId, -st.amount);

  const out = [];
  for (const [key, v] of map) {
    const [a, b] = key.split("|");
    if (v > 0) out.push({ from: a, to: b, amount: v });
    else if (v < 0) out.push({ from: b, to: a, amount: -v });
  }
  return out.sort((x, y) => y.amount - x.amount || x.from.localeCompare(y.from));
}

class Heap {
  constructor(before) { this.items = []; this.before = before; }
  get size() { return this.items.length; }
  push(item) {
    const a = this.items;
    a.push(item);
    let i = a.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!this.before(a[i], a[parent])) break;
      [a[i], a[parent]] = [a[parent], a[i]];
      i = parent;
    }
  }
  pop() {
    const a = this.items;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let best = i;
        if (l < a.length && this.before(a[l], a[best])) best = l;
        if (r < a.length && this.before(a[r], a[best])) best = r;
        if (best === i) break;
        [a[i], a[best]] = [a[best], a[i]];
        i = best;
      }
    }
    return top;
  }
}

function simplifyDebts(balances) {
  const debtors = [];
  const creditors = [];
  for (const b of balances) {
    if (b.net < 0) debtors.push({ memberId: b.memberId, amount: -b.net });
    else if (b.net > 0) creditors.push({ memberId: b.memberId, amount: b.net });
  }
  const totalDebt = debtors.reduce((s, d) => s + d.amount, 0);
  const totalCredit = creditors.reduce((s, c) => s + c.amount, 0);
  if (totalDebt !== totalCredit) throw new Error("Internal error: balances do not add up to zero");

  const transfers = [];
  const byId = (a, b) => a.memberId.localeCompare(b.memberId);

  const open = new Map();
  for (const c of [...creditors].sort(byId)) {
    if (!open.has(c.amount)) open.set(c.amount, []);
    open.get(c.amount).push(c);
  }
  const leftDebtors = [];
  for (const d of [...debtors].sort(byId)) {
    const list = open.get(d.amount);
    if (list && list.length) {
      const c = list.shift();
      c.done = true;
      transfers.push({ fromMemberId: d.memberId, toMemberId: c.memberId, amount: d.amount });
    } else {
      leftDebtors.push(d);
    }
  }

  const bigger = (a, b) => a.amount > b.amount || (a.amount === b.amount && a.memberId < b.memberId);
  const debtHeap = new Heap(bigger);
  const creditHeap = new Heap(bigger);
  leftDebtors.forEach((d) => debtHeap.push(d));
  creditors.filter((c) => !c.done).forEach((c) => creditHeap.push(c));

  while (debtHeap.size && creditHeap.size) {
    const d = debtHeap.pop();
    const c = creditHeap.pop();
    const pay = Math.min(d.amount, c.amount);
    transfers.push({ fromMemberId: d.memberId, toMemberId: c.memberId, amount: pay });
    d.amount -= pay;
    c.amount -= pay;
    if (d.amount > 0) debtHeap.push(d);
    if (c.amount > 0) creditHeap.push(c);
  }
  return transfers;
}

module.exports = {
  MAX_AMOUNT, assertTotal, equalSplit, exactSplit, percentageSplit, computeSplits, computeBalances, pairwiseDebts, simplifyDebts,
};

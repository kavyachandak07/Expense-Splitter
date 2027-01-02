import { getBalances, listExpenses } from "./expenses";

export async function loadAllExpenses(groupId) {
  const all = [];
  for (let page = 1; page <= 10; page++) {
    const r = await listExpenses(groupId, { page, limit: 100, sort: "date_asc" });
    all.push(...r.expenses);
    if (page >= r.totalPages) break;
  }
  return all;
}

export async function loadInsightData(groupId) {
  const [expenses, balances] = await Promise.all([loadAllExpenses(groupId), getBalances(groupId)]);
  return { expenses, balances };
}

const monthKey = (iso) => String(iso).slice(0, 7);

export function monthly(expenses, maxMonths = 24) {
  const map = new Map();
  expenses.forEach((e) => map.set(monthKey(e.expenseDate), (map.get(monthKey(e.expenseDate)) || 0) + e.amount));
  return [...map.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .slice(-maxMonths)
    .map(([key, amount]) => ({ key, amount }));
}

export function dailyInMonth(expenses, month) {
  const map = new Map();
  expenses.forEach((e) => {
    const day = String(e.expenseDate).slice(0, 10);
    if (day.slice(0, 7) !== month) return;
    if (!map.has(day)) map.set(day, { day, amount: 0, items: [] });
    const entry = map.get(day);
    entry.amount += e.amount;
    entry.items.push(e);
  });
  return [...map.values()].sort((a, b) => (a.day < b.day ? -1 : 1));
}

export function dayLabel(day) {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
}

export function fullMonthLabel(key) {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(undefined, { month: "long", year: "numeric", timeZone: "UTC" });
}

export function monthLabel(key) {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(undefined, { month: "short", year: "2-digit", timeZone: "UTC" });
}

export function highlights(expenses, members) {
  const out = [];
  if (expenses.length === 0) return out;
  const byPaid = [...members].sort((a, b) => b.paid - a.paid);
  if (byPaid[0] && byPaid[0].paid > 0) out.push({ icon: "💳", title: "Biggest spender", text: byPaid[0].name, sub: "paid the most in total", amount: byPaid[0].paid });

  const byNet = [...members].sort((a, b) => b.net - a.net);
  if (byNet[0] && byNet[0].net > 0) out.push({ icon: "🏦", title: "The group’s banker", text: byNet[0].name, sub: "will receive the most", amount: byNet[0].net });
  const last = byNet[byNet.length - 1];
  if (last && last.net < 0) out.push({ icon: "🍽️", title: "Next round is on", text: last.name, sub: "has the most to pay", amount: -last.net });

  const big = [...expenses].sort((a, b) => b.amount - a.amount)[0];
  out.push({ icon: "🧾", title: "Biggest bill", text: big.description, sub: `paid by ${big.paidBy.name}`, amount: big.amount });

  const cats = new Map();
  expenses.forEach((e) => cats.set(e.category, (cats.get(e.category) || 0) + e.amount));
  const topCat = [...cats.entries()].sort((a, b) => b[1] - a[1])[0];
  out.push({ icon: "⭐", title: "Favourite category", category: topCat[0], sub: "where most money went", amount: topCat[1] });

  const days = new Map();
  expenses.forEach((e) => days.set(String(e.expenseDate).slice(0, 10), (days.get(String(e.expenseDate).slice(0, 10)) || 0) + 1));
  const busy = [...days.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? 1 : -1))[0];
  if (busy[1] >= 2) out.push({ icon: "🔥", title: "Busiest day", date: busy[0], sub: `${busy[1]} expenses in one day` });
  return out;
}

export function perDay(expenses, total) {
  if (expenses.length === 0) return 0;
  const times = expenses.map((e) => new Date(e.expenseDate).getTime());
  const span = Math.round((Math.max(...times) - Math.min(...times)) / 86400000) + 1;
  return Math.round(total / Math.max(1, span));
}

const key = (groupId) => `expense-splitter:budget:${groupId}`;
export function getBudget(groupId) {
  try {
    const n = Number(localStorage.getItem(key(groupId)));
    return Number.isSafeInteger(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}
export function setBudget(groupId, paise) {
  try {
    if (paise > 0) localStorage.setItem(key(groupId), String(paise));
    else localStorage.removeItem(key(groupId));
  } catch {

  }
}
import { useMemo, useState } from "react";
import { createExpense, updateExpense } from "../../api/expenses";
import { CATEGORIES } from "../../api/contract";
import { formatMoney, paiseToText, parsePercent, parseRupees, todayText } from "../../api/money";
import { useAction } from "../../hooks/useLoad";
import { Dialog } from "../Dialog";
import { Alert } from "../Fields";

const TYPES = [
  ["EQUAL", "Equally"],
  ["EXACT", "Exact amounts"],
  ["PERCENTAGE", "Percentages"],
];

function percentsFromAmounts(splits, total) {
  const out = {};
  let sum = 0;
  let biggest = null;
  for (const s of splits) {
    const p = Math.round((s.amount / total) * 10000) / 100;
    out[s.memberId] = p;
    sum = Math.round((sum + p) * 100) / 100;
    if (!biggest || s.amount > biggest.amount) biggest = s;
  }
  if (biggest) out[biggest.memberId] = Math.round((out[biggest.memberId] + (100 - sum)) * 100) / 100;
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, String(v)]));
}

function initial(expense, members, myMemberId) {
  if (!expense) {
    return {
      description: "",
      amount: "",
      paidById: myMemberId || members[0]?.id || "",
      date: todayText(),
      category: "general",
      note: "",
      splitType: "EQUAL",
      included: new Set(members.map((m) => m.id)),
      exact: {},
      percent: {},
    };
  }
  const exact = {};
  expense.splits.forEach((s) => (exact[s.memberId] = paiseToText(s.amount)));
  return {
    description: expense.description,
    amount: paiseToText(expense.amount),
    paidById: expense.paidBy.id,
    date: String(expense.expenseDate).slice(0, 10),
    category: expense.category,
    note: expense.note || "",
    splitType: expense.splitType,
    included: new Set(expense.splits.map((s) => s.memberId)),
    exact,
    percent: expense.splitType === "PERCENTAGE" ? percentsFromAmounts(expense.splits, expense.amount) : {},
  };
}

function Form({ group, myMemberId, expense, onClose, onSaved }) {
  const members = group.members;
  const [f, setF] = useState(() => initial(expense, members, myMemberId));
  const [localError, setLocalError] = useState("");
  const { busy, error, run, setError } = useAction();
  const set = (patch) => setF((s) => ({ ...s, ...patch }));

  const total = parseRupees(f.amount);

  const stats = useMemo(() => {
    const exactSum = members.reduce((s, m) => s + (parseRupees(f.exact[m.id]) || 0), 0);
    const bpSum = members.reduce((s, m) => s + Math.round((parsePercent(f.percent[m.id]) || 0) * 100), 0);
    return { exactSum, bpSum, count: f.included.size };
  }, [f, members]);

  function toggle(id) {
    const next = new Set(f.included);
    next.has(id) ? next.delete(id) : next.add(id);
    set({ included: next });
  }

  function fillEvenly() {
    if (f.splitType === "EXACT" && total) {
      const ids = members.map((m) => m.id);
      const base = Math.floor(total / ids.length);
      const extra = total - base * ids.length;
      set({ exact: Object.fromEntries(ids.map((id, i) => [id, paiseToText(base + (i < extra ? 1 : 0))])) });
    }
    if (f.splitType === "PERCENTAGE") {
      const n = members.length;
      const base = Math.floor(10000 / n);
      const extra = 10000 - base * n;
      set({ percent: Object.fromEntries(members.map((m, i) => [m.id, String((base + (i < extra ? 1 : 0)) / 100)])) });
    }
  }

  async function onSubmit(e) {
    e.preventDefault();
    setLocalError("");
    setError("");

    const description = f.description.replace(/\s+/g, " ").trim();
    if (!description) return setLocalError("Enter a description, like “Dinner”.");
    if (description.length > 120) return setLocalError("The description can be at most 120 characters.");
    if (!total || total <= 0) return setLocalError("Enter the amount, for example 450 or 450.50.");
    if (total > 1_000_000_000) return setLocalError("That amount is too large (the limit is ₹1 crore).");
    if (!f.paidById) return setLocalError("Choose who paid.");

    const body = {
      description,
      amount: total,
      splitType: f.splitType,
      category: f.category,
      note: f.note.trim() || null,
      expenseDate: f.date,
      paidById: f.paidById,
    };

    if (f.splitType === "EQUAL") {
      if (f.included.size === 0) return setLocalError("Pick at least one person to split with.");
      body.memberIds = members.filter((m) => f.included.has(m.id)).map((m) => m.id);
    } else if (f.splitType === "EXACT") {
      const splits = [];
      for (const m of members) {
        const text = (f.exact[m.id] || "").trim();
        if (!text) continue;
        const amount = parseRupees(text);
        if (amount === null) return setLocalError(`${m.name}: enter a valid amount.`);
        if (amount > 0) splits.push({ memberId: m.id, amount });
      }
      if (splits.length === 0) return setLocalError("Enter how much each person owes.");
      if (stats.exactSum !== total) {
        return setLocalError(`The amounts add up to ${formatMoney(stats.exactSum)}, but the expense is ${formatMoney(total)}.`);
      }
      body.splits = splits;
    } else {
      const splits = [];
      for (const m of members) {
        const text = (f.percent[m.id] || "").trim();
        if (!text) continue;
        const percent = parsePercent(text);
        if (percent === null) return setLocalError(`${m.name}: enter a percentage like 33.33 (at most 2 decimals).`);
        if (percent > 0) splits.push({ memberId: m.id, percent });
      }
      if (splits.length === 0) return setLocalError("Enter a percentage for each person.");
      if (stats.bpSum !== 10000) return setLocalError(`The percentages add up to ${stats.bpSum / 100}%, but they must add up to 100%.`);
      body.splits = splits;
    }

    const ok = await run(() => (expense ? updateExpense(group.id, expense.id, body) : createExpense(group.id, body)));
    if (ok) {
      onSaved(expense ? "Expense updated." : "Expense added.");
      onClose();
    }
  }

  const remaining = total ? total - stats.exactSum : null;
  const pctLeft = (10000 - stats.bpSum) / 100;
  const share = total && stats.count ? formatMoney(Math.round(total / stats.count)) : null;

  return (
    <form onSubmit={onSubmit} noValidate>
      <div className="field">
        <label htmlFor="ex-desc">What was it for?</label>
        <input id="ex-desc" value={f.description} onChange={(e) => set({ description: e.target.value })} maxLength={120} placeholder="Dinner, cab, groceries…" autoFocus={!expense} />
      </div>

      <div className="two-col">
        <div className="field">
          <label htmlFor="ex-amount">Amount (₹)</label>
          <input id="ex-amount" inputMode="decimal" value={f.amount} onChange={(e) => set({ amount: e.target.value })} placeholder="0.00" />
        </div>
        <div className="field">
          <label htmlFor="ex-date">Date</label>
          <input id="ex-date" type="date" value={f.date} max={todayText()} onChange={(e) => set({ date: e.target.value })} />
        </div>
      </div>

      <div className="two-col">
        <div className="field">
          <label htmlFor="ex-paid">Paid by</label>
          <select id="ex-paid" value={f.paidById} onChange={(e) => set({ paidById: e.target.value })}>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
                {m.id === myMemberId ? " (you)" : ""}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="ex-cat">Category</label>
          <select id="ex-cat" value={f.category} onChange={(e) => set({ category: e.target.value })}>
            {CATEGORIES.map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <fieldset className="split-box">
        <legend>Split</legend>
        <div className="seg" role="tablist" aria-label="How to split">
          {TYPES.map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={f.splitType === key} className={f.splitType === key ? "on" : ""} onClick={() => set({ splitType: key })}>
              {label}
            </button>
          ))}
        </div>

        <ul className="split-list">
          {members.map((m) => (
            <li key={m.id} className="split-row">
              {f.splitType === "EQUAL" ? (
                <label className="check">
                  <input type="checkbox" checked={f.included.has(m.id)} onChange={() => toggle(m.id)} />
                  <span>{m.name}</span>
                </label>
              ) : (
                <>
                  <label htmlFor={`sp-${m.id}`} className="split-name">
                    {m.name}
                  </label>
                  <div className="split-input">
                    {f.splitType === "EXACT" && <span aria-hidden="true">₹</span>}
                    <input
                      id={`sp-${m.id}`}
                      inputMode="decimal"
                      placeholder="0"
                      value={(f.splitType === "EXACT" ? f.exact : f.percent)[m.id] || ""}
                      onChange={(e) => set(f.splitType === "EXACT" ? { exact: { ...f.exact, [m.id]: e.target.value } } : { percent: { ...f.percent, [m.id]: e.target.value } })}
                    />
                    {f.splitType === "PERCENTAGE" && <span aria-hidden="true">%</span>}
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>

        {f.splitType === "EQUAL" && (
          <p className="hint">{stats.count === 0 ? "Pick at least one person." : share ? `${stats.count} ${stats.count === 1 ? "person" : "people"} · about ${share} each` : `${stats.count} selected`}</p>
        )}
        {f.splitType === "EXACT" && (
          <p className={`hint ${remaining === 0 ? "ok" : ""}`}>
            {remaining === null ? "Enter the amount first." : remaining === 0 ? "Adds up exactly." : remaining > 0 ? `${formatMoney(remaining)} left to assign.` : `${formatMoney(-remaining)} too much.`}{" "}
            <button type="button" className="btn link" onClick={fillEvenly}>
              Fill evenly
            </button>
          </p>
        )}
        {f.splitType === "PERCENTAGE" && (
          <p className={`hint ${stats.bpSum === 10000 ? "ok" : ""}`}>
            {stats.bpSum === 10000 ? "Adds up to 100%." : pctLeft > 0 ? `${pctLeft}% left to assign.` : `${-pctLeft}% too much.`}{" "}
            <button type="button" className="btn link" onClick={fillEvenly}>
              Fill evenly
            </button>
          </p>
        )}
      </fieldset>

      <div className="field">
        <label htmlFor="ex-note">
          Note <span className="optional">(optional)</span>
        </label>
        <textarea id="ex-note" rows={2} maxLength={500} value={f.note} onChange={(e) => set({ note: e.target.value })} />
      </div>

      <Alert message={localError || error} />
      <div className="dialog-actions">
        <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button type="submit" className="btn primary" disabled={busy}>
          {busy ? "Saving…" : expense ? "Save changes" : "Add expense"}
        </button>
      </div>
    </form>
  );
}

export default function ExpenseDialog({ open, onClose, ...props }) {
  return (
    <Dialog open={open} onClose={onClose} title={props.expense ? "Edit expense" : "Add expense"} wide>
      <Form {...props} onClose={onClose} />
    </Dialog>
  );
}
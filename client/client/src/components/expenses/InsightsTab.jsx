import { useState } from "react";
import { categoryLabel } from "../../api/contract";
import { formatDay, formatMoney, paiseToText, parseRupees } from "../../api/money";
import { dailyInMonth, dayLabel, fullMonthLabel, getBudget, highlights, loadInsightData, monthly, perDay, setBudget } from "../../api/insights";
import { downloadReportPdf } from "../../api/reportPdf";
import useLoad, { useAction } from "../../hooks/useLoad";
import useLive from "../../hooks/useLive";
import { Alert } from "../Fields";
import { Avatar, LoadError, Spinner } from "../Bits";
import MonthDates from "./MonthDates";

function BudgetCard({ groupId, spent }) {
  const [budget, setBudgetState] = useState(() => getBudget(groupId));
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");

  function save(e) {
    e.preventDefault();
    if (text.trim() === "") {
      setBudget(groupId, 0);
      setBudgetState(0);
      setEditing(false);
      return;
    }
    const paise = parseRupees(text);
    if (!paise) return setErr("Enter an amount like 5000.");
    setBudget(groupId, paise);
    setBudgetState(paise);
    setErr("");
    setEditing(false);
  }

  const pct = budget ? Math.min(100, Math.round((spent / budget) * 100)) : 0;
  const over = budget && spent > budget;
  const tone = over ? "bad" : pct >= 80 ? "warn" : "good";

  return (
    <section className="panel no-print" aria-labelledby="bud-h">
      <h2 id="bud-h">Group budget</h2>
      {editing ? (
        <form onSubmit={save} noValidate>
          <div className="field">
            <label htmlFor="bud-in">Budget (₹)</label>
            <input id="bud-in" inputMode="decimal" autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. 10000 (empty removes it)" />
            <p className="hint">Saved on this device only.</p>
          </div>
          {err && <p className="field-error">{err}</p>}
          <div className="actions-row">
            <button type="submit" className="btn primary small">
              Save
            </button>
            <button type="button" className="btn ghost small" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : budget ? (
        <>
          <div className="meter" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Budget used">
            <span className={`meter-fill ${tone}`} style={{ width: `${Math.max(pct, 3)}%` }} />
          </div>
          <p className="subtitle">
            {over ? (
              <>
                <strong className="neg">{formatMoney(spent - budget)} over budget</strong> ({formatMoney(spent)} of {formatMoney(budget)})
              </>
            ) : (
              <>
                <strong>{formatMoney(budget - spent)} left</strong> · {formatMoney(spent)} of {formatMoney(budget)} used ({pct}%)
              </>
            )}
          </p>
          <button
            className="btn ghost small"
            onClick={() => {
              setText(paiseToText(budget));
              setEditing(true);
            }}
          >
            Change budget
          </button>
        </>
      ) : (
        <>
          <p className="subtitle">Set a budget for the trip or month and watch it fill up as expenses are added.</p>
          <button
            className="btn ghost small"
            onClick={() => {
              setText("");
              setEditing(true);
            }}
          >
            Set a budget
          </button>
        </>
      )}
    </section>
  );
}

function DayBars({ days }) {
  const max = Math.max(1, ...days.map((d) => d.amount));
  return (
    <ul className="month-bars" aria-label="Spending by payment day">
      {days.map((d) => {
        const names = d.items.map((e) => e.description).join(", ");
        const tip = `${dayLabel(d.day)}: ${formatMoney(d.amount)} (${d.items.length} ${d.items.length === 1 ? "payment" : "payments"}: ${names})`;
        return (
          <li key={d.day} title={tip}>
            <span className="month-amount">{formatMoney(d.amount)}</span>
            <span className="month-col" aria-hidden="true">
              <span className="month-fill" style={{ height: `${Math.max(6, (d.amount / max) * 100)}%` }} />
            </span>
            <span className="month-name">{dayLabel(d.day)}</span>
          </li>
        );
      })}
    </ul>
  );
}

export default function InsightsTab({ group, myMemberId }) {
  const { data, error, loading, reload } = useLoad(() => loadInsightData(group.id), [group.id]);
  useLive(reload, { groupId: group.id });
  const pdf = useAction();
  const [selectedMonth, setSelectedMonth] = useState("");
  if (loading && !data) return <Spinner />;
  if (error) return <LoadError error={error} onRetry={reload} />;

  const { expenses, balances } = data;
  const total = balances.totalSpent;
  const members = balances.members;

  if (expenses.length === 0) {
    return (
      <div className="panel empty">
        <h2>Nothing to show yet</h2>
        <p className="subtitle">Add a few expenses and this page fills up with charts, fun facts and a printable report.</p>
      </div>
    );
  }

  const months = monthly(expenses);
  const activeMonth = months.some((m) => m.key === selectedMonth) ? selectedMonth : months[months.length - 1]?.key || "";
  const activeDays = activeMonth ? dailyInMonth(expenses, activeMonth) : [];
  const activeMonthTotal = activeDays.reduce((s, d) => s + d.amount, 0);
  const activePaymentCount = activeDays.reduce((s, d) => s + d.items.length, 0);
  const facts = highlights(expenses, members);
  const maxBar = Math.max(1, ...members.map((m) => Math.max(m.paid, m.owed)));

  return (
    <>
      <div className="print-only print-title">
        <h1>{group.name}: trip report</h1>
        <p>Created on {new Date().toLocaleDateString()} with Kharcha Club — Apna group, apna hisaab.</p>
      </div>

      <section className="stat-grid" aria-label="Totals">
        <div className="stat">
          <small>Total spent</small>
          <strong>{formatMoney(total)}</strong>
        </div>
        <div className="stat">
          <small>Expenses</small>
          <strong>{expenses.length}</strong>
        </div>
        <div className="stat">
          <small>Per day</small>
          <strong>{formatMoney(perDay(expenses, total))}</strong>
        </div>
      </section>

      <BudgetCard groupId={group.id} spent={total} />

      {months.length > 0 && (
        <section className="panel" aria-labelledby="mon-h">
          <div className="month-head">
            <div>
              <h2 id="mon-h">Month by month</h2>
              <p className="subtitle">
                Total in {fullMonthLabel(activeMonth)}: <strong>{formatMoney(activeMonthTotal)}</strong> · {activeDays.length}{" "}
                {activeDays.length === 1 ? "day" : "days"} · {activePaymentCount}{" "}
                {activePaymentCount === 1 ? "payment" : "payments"}
              </p>
            </div>
            <label className="sr-only" htmlFor="insight-month">
              Choose month
            </label>
            <select
              id="insight-month"
              className="month-select"
              value={activeMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
            >
              {[...months].reverse().map((m) => (
                <option key={m.key} value={m.key}>
                  {fullMonthLabel(m.key)}
                </option>
              ))}
            </select>
          </div>
          <DayBars days={activeDays} />
          <MonthDates expenses={expenses} months={months.filter((m) => m.key === activeMonth)} />
        </section>
      )}

      <section className="panel" aria-labelledby="fun-h">
        <h2 id="fun-h">Group highlights</h2>
        <ul className="facts">
          {facts.map((f) => (
            <li key={f.title} className="fact">
              <span className="fact-icon" aria-hidden="true">
                {f.icon}
              </span>
              <span className="fact-main">
                <small>{f.title}</small>
                <strong>{f.text || (f.category ? categoryLabel(f.category) : formatDay(f.date))}</strong>
                <span className="row-sub">{f.sub}</span>
              </span>
              {f.amount !== undefined && <span className="fact-amount">{formatMoney(f.amount)}</span>}
            </li>
          ))}
        </ul>
      </section>

      <section className="panel" aria-labelledby="pp-h">
        <h2 id="pp-h">Paid vs share</h2>
        <p className="subtitle">
          <span className="legend paid" /> what they paid <span className="legend share" /> their share of the costs
        </p>
        <ul className="list">
          {members.map((m) => (
            <li key={m.memberId} className="pp-row">
              <span className="pp-name">
                <Avatar name={m.name} /> {m.name}
                {m.memberId === myMemberId && <span className="you"> (you)</span>}
              </span>
              <span className="pp-bars" aria-hidden="true">
                <span className="pp-bar paid" style={{ width: `${(m.paid / maxBar) * 100}%` }} />
                <span className="pp-bar share" style={{ width: `${(m.owed / maxBar) * 100}%` }} />
              </span>
              <span className="row-sub">
                paid {formatMoney(m.paid)} · share {formatMoney(m.owed)}
              </span>
            </li>
          ))}
        </ul>
      </section>

        <section className="panel no-print" aria-labelledby="rep-h">
        <h2 id="rep-h">Report</h2>
        <p className="subtitle">Choose how you want the trip report.</p>
        <div className="actions-row">
          <button className="btn ghost small" onClick={() => window.print()}>
            Print
          </button>
          <button className="btn primary small" onClick={() => pdf.run(() => downloadReportPdf({ group, expenses, balances }))} disabled={pdf.busy}>
            {pdf.busy ? "Preparing PDF…" : "Download PDF"}
          </button>
        </div>
        <Alert message={pdf.error} />
      </section>
    </>
  );
}
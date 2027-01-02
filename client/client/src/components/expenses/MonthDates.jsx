import { formatMoney } from "../../api/money";
import "./monthdates.css";

const fullMonth = (key) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(undefined, { month: "long", year: "numeric", timeZone: "UTC" });
};
const keyOf = (iso) => String(iso).slice(0, 10);
const weekday = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, { weekday: "short", timeZone: "UTC" });
const dayNumber = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, { day: "numeric", timeZone: "UTC" });

export default function MonthDates({ expenses, months }) {
  const wanted = new Set(months.map((m) => m.key));
  const byMonth = new Map();
  expenses.forEach((e) => {
    const day = keyOf(e.expenseDate);
    const month = day.slice(0, 7);
    if (!wanted.has(month)) return;
    if (!byMonth.has(month)) byMonth.set(month, new Map());
    const days = byMonth.get(month);
    if (!days.has(day)) days.set(day, []);
    days.get(day).push(e);
  });

  const list = [...byMonth.keys()].sort().reverse();

  return (
    <div className="md" aria-label="Payment dates by month">
      {list.map((month, i) => {
        const days = [...byMonth.get(month).entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
        const monthTotal = days.reduce((s, [, items]) => s + items.reduce((t, e) => t + e.amount, 0), 0);
        const count = days.reduce((s, [, items]) => s + items.length, 0);
        return (
          <details key={month} className="md-month" open={i === 0}>
            <summary>
              <span className="md-month-name">{fullMonth(month)}</span>
              <span className="md-month-meta">
                {days.length} {days.length === 1 ? "day" : "days"} · {count} {count === 1 ? "payment" : "payments"}
              </span>
              <strong className="md-month-total">{formatMoney(monthTotal)}</strong>
            </summary>
            <ul className="md-days">
              {days.map(([day, items]) => (
                <li key={day} className="md-day">
                  <div className="md-date" aria-label={`${weekday(day)} ${dayNumber(day)}`}>
                    <strong>{dayNumber(day)}</strong>
                    <small>{weekday(day)}</small>
                  </div>
                  <ul className="md-items">
                    {items.map((e) => (
                      <li key={e.id}>
                        <span className="md-what">
                          {e.description}
                          <small>paid by {e.paidBy?.name}</small>
                        </span>
                        <span className="md-amt">{formatMoney(e.amount)}</span>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </details>
        );
      })}
    </div>
  );
}
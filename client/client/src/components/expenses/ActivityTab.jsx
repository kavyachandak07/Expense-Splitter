import { listExpenses, listSettlements } from "../../api/expenses";
import { categoryLabel } from "../../api/contract";
import { formatMoney } from "../../api/money";
import { timeAgo } from "../../api/time";
import useLoad from "../../hooks/useLoad";
import useLive from "../../hooks/useLive";
import { LoadError, Spinner } from "../Bits";

export default function ActivityTab({ group, myMemberId }) {
  const { data, error, loading, reload } = useLoad(async () => {
    const [ex, st] = await Promise.all([listExpenses(group.id, { limit: 25 }), listSettlements(group.id, { limit: 25 })]);
    const items = [
      ...ex.expenses.map((e) => ({
        key: `e-${e.id}`,
        kind: "expense",
        at: e.createdAt,
        title: e.description,
        sub: `${e.paidBy.id === myMemberId ? "You" : e.paidBy.name} paid · ${categoryLabel(e.category)}`,
        amount: e.amount,
      })),
      ...st.settlements.map((s) => ({
        key: `s-${s.id}`,
        kind: "payment",
        at: s.createdAt || s.settledAt,
        title: `${s.from.id === myMemberId ? "You" : s.from.name} paid ${s.to.id === myMemberId ? "you" : s.to.name}`,
        sub: s.note || "Payment recorded",
        amount: s.amount,
      })),
    ];
    return items.sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 30);
  }, [group.id]);
  useLive(reload, { groupId: group.id });

  if (loading && !data) return <Spinner />;
  if (error) return <LoadError error={error} onRetry={reload} />;

  return (
    <section className="panel" aria-labelledby="act-h">
      <h2 id="act-h">Recent activity</h2>
      {data.length === 0 ? (
        <p className="subtitle">Nothing yet. Expenses and payments will show up here.</p>
      ) : (
        <ul className="list">
          {data.map((i) => (
            <li key={i.key} className="row">
              <span className={`kind ${i.kind}`} aria-hidden="true">
                {i.kind === "expense" ? "₹" : "✓"}
              </span>
              <span className="row-main">
                <span className="row-title">{i.title}</span>
                <span className="row-sub">
                  {i.sub} · {timeAgo(i.at)}
                </span>
              </span>
              <strong>{formatMoney(i.amount)}</strong>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
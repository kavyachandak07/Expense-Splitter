import { useState } from "react";
import { downloadCsv, getBalances, getSummary } from "../../api/expenses";
import { categoryLabel } from "../../api/contract";
import { formatMoney } from "../../api/money";
import useLoad, { useAction } from "../../hooks/useLoad";
import { Alert } from "../Fields";
import { Avatar, LoadError, Spinner } from "../Bits";
import useLive from "../../hooks/useLive";

function netText(net) {
  if (net > 0) return <span className="pos">gets back {formatMoney(net)}</span>;
  if (net < 0) return <span className="neg">owes {formatMoney(-net)}</span>;
  return <span className="muted">settled up</span>;
}

export default function BalancesTab({ group, myMemberId }) {
  const { data, error, loading, reload } = useLoad(async () => {
    const [balances, summary] = await Promise.all([getBalances(group.id), getSummary(group.id)]);
    return { balances, summary };
  }, [group.id]);
  useLive(reload, { groupId: group.id });
  const exp = useAction();
  const [downloading, setDownloading] = useState("");

  if (loading && !data) return <Spinner />;
  if (error) return <LoadError error={error} onRetry={reload} />;

  const { balances, summary } = data;
  const me = balances.me;
  const maxCat = Math.max(1, ...summary.byCategory.map((c) => c.amount));

  async function download(type) {
    setDownloading(type);
    await exp.run(() => downloadCsv(group.id, type));
    setDownloading("");
  }

  return (
    <>
      <section className="stat-grid" aria-label="Summary">
        <div className="stat">
          <small>Total spent</small>
          <strong>{formatMoney(balances.totalSpent)}</strong>
        </div>
        <div className="stat">
          <small>Your balance</small>
          <strong className={me?.net > 0 ? "pos" : me?.net < 0 ? "neg" : ""}>{!me || me.net === 0 ? "All settled" : me.net > 0 ? `+${formatMoney(me.net)}` : formatMoney(me.net)}</strong>
          <small>{me?.net > 0 ? "you are owed" : me?.net < 0 ? "you owe" : ""}</small>
        </div>
        <div className="stat">
          <small>Settled so far</small>
          <strong>{formatMoney(balances.totalSettled)}</strong>
        </div>
      </section>

      <section className="panel" aria-labelledby="bal-h">
        <h2 id="bal-h">Who owes what</h2>
        {balances.members.length === 0 ? (
          <p className="subtitle">No members.</p>
        ) : (
          <ul className="list">
            {balances.members.map((m) => (
              <li key={m.memberId} className="row">
                <Avatar name={m.name} />
                <span className="row-main">
                  <span className="row-title">
                    {m.name}
                    {m.memberId === myMemberId && <span className="you"> (you)</span>}
                  </span>
                  <span className="row-sub">
                    paid {formatMoney(m.paid)} · share {formatMoney(m.owed)}
                  </span>
                </span>
                <span className="net">{netText(m.net)}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="hint">“Settle up” shows the fewest payments that clear everything.</p>
      </section>

      {summary.byCategory.length > 0 && (
        <section className="panel" aria-labelledby="cat-h">
          <h2 id="cat-h">Spending by category</h2>
          <ul className="list">
            {summary.byCategory.map((c) => (
              <li key={c.category} className="bar-row">
                <span className="bar-label">{categoryLabel(c.category)}</span>
                <span className="bar-track" aria-hidden="true">
                  <span className="bar-fill" style={{ width: `${Math.max(4, (c.amount / maxCat) * 100)}%` }} />
                </span>
                <span className="bar-value">{formatMoney(c.amount)}</span>
              </li>
            ))}
          </ul>
          <p className="hint">
            {summary.expenseCount} expenses · average {formatMoney(summary.averageExpense)}
            {summary.biggestExpense ? ` · biggest: ${summary.biggestExpense.description} (${formatMoney(summary.biggestExpense.amount)})` : ""}
          </p>
        </section>
      )}

      <section className="panel" aria-labelledby="exp-csv-h">
        <h2 id="exp-csv-h">Export</h2>
        <p className="subtitle">Download a CSV that opens in Excel or Google Sheets.</p>
        <div className="actions-row">
          {[
            ["expenses", "Expenses"],
            ["settlements", "Payments"],
            ["balances", "Balances"],
          ].map(([type, label]) => (
            <button key={type} className="btn ghost small" onClick={() => download(type)} disabled={Boolean(downloading)}>
              {downloading === type ? "Preparing…" : label}
            </button>
          ))}
        </div>
        <Alert message={exp.error} />
      </section>
    </>
  );
}
import { formatPaise } from '../utils/currency';

export default function BalanceSummary({ balances }) {
  return (
    <section className="card">
      <h2>Group balances</h2>

      {balances.length === 0 ? (
        <p className="muted">No members in this group yet.</p>
      ) : (
        <ul className="balance-list">
          {balances.map((item) => {
            const isCreditor = item.netPaise > 0;
            const isDebtor = item.netPaise < 0;
            const statusClass = isCreditor
              ? 'status-ok'
              : isDebtor
                ? 'status-warn'
                : 'muted';
            const initial = (item.name || '?').trim().charAt(0).toUpperCase();

            return (
              <li key={item.userId} className="balance-item">
                <div className="avatar-row">
                  <span className="avatar" aria-hidden="true">
                    {initial}
                  </span>
                  <div>
                    <strong>{item.name}</strong>
                    <div className="muted small">
                      Paid {formatPaise(item.paidPaise)} &middot; Share{' '}
                      {formatPaise(item.owedPaise)}
                    </div>
                  </div>
                </div>

                <span className={`balance-pill ${statusClass}`}>
                  {isCreditor
                    ? `Gets back ${formatPaise(item.netPaise)}`
                    : isDebtor
                      ? `Owes ${formatPaise(-item.netPaise)}`
                      : 'Settled up'}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

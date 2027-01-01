import { useEffect, useState } from 'react';
import { formatPaise, parseRupeesToPaise } from '../utils/currency';

export default function SettleUpCard({
  members,
  plan,
  directDebtCount,
  simplifiedCount,
  settlements,
  onRecordSettlement,
  onDeleteSettlement,
}) {
  const [recordingKey, setRecordingKey] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [showCustomForm, setShowCustomForm] = useState(false);

  const [fromUserId, setFromUserId] = useState('');
  const [toUserId, setToUserId] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [customError, setCustomError] = useState('');
  const [submittingCustom, setSubmittingCustom] = useState(false);

  useEffect(() => {
    if (members.length >= 2) {
      const firstId = String(members[0].id);
      const secondId = String(members[1].id);
      setFromUserId((prev) =>
        members.some((m) => String(m.id) === prev) ? prev : firstId
      );
      setToUserId((prev) => {
        const exists = members.some((m) => String(m.id) === prev);
        return exists && prev !== firstId ? prev : secondId;
      });
    } else if (members.length === 1) {
      const onlyId = String(members[0].id);
      setFromUserId(onlyId);
      setToUserId(onlyId);
    }
  }, [members]);

  async function handleQuickRecord(transfer) {
    const key = `${transfer.fromUserId}-${transfer.toUserId}`;
    setRecordingKey(key);
    try {
      await onRecordSettlement({
        fromUserId: transfer.fromUserId,
        toUserId: transfer.toUserId,
        amountPaise: transfer.amountPaise,
      });
    } catch {
      // Error banner is handled by GroupDetailPage.
    } finally {
      setRecordingKey(null);
    }
  }

  async function handleCustomSubmit(e) {
    e.preventDefault();
    setCustomError('');

    const paise = parseRupeesToPaise(amountInput, { allowZero: false });
    if (!paise) {
      setCustomError('Enter a valid amount greater than ₹0 (up to 2 decimal places)');
      return;
    }
    if (!fromUserId || !toUserId || fromUserId === toUserId) {
      setCustomError('Select two different group members');
      return;
    }

    setSubmittingCustom(true);
    try {
      await onRecordSettlement({
        fromUserId: Number(fromUserId),
        toUserId: Number(toUserId),
        amountPaise: paise,
      });
      setAmountInput('');
      setShowCustomForm(false);
    } catch (err) {
      setCustomError(err.message);
    } finally {
      setSubmittingCustom(false);
    }
  }

  async function handleDelete(settlementId) {
    setDeletingId(settlementId);
    try {
      await onDeleteSettlement(settlementId);
    } catch {
      // Error banner is handled by GroupDetailPage.
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section className="card stack">
      <div className="row-between">
        <h2>Settle-Up plan</h2>
        {directDebtCount > simplifiedCount && simplifiedCount > 0 && (
          <span className="badge">
            {directDebtCount} debts &rarr; {simplifiedCount}{' '}
            {simplifiedCount === 1 ? 'payment' : 'payments'}
          </span>
        )}
      </div>

      {plan.length === 0 ? (
        <p className="status-ok small">All settled up! No payments needed.</p>
      ) : (
        <ul className="transfer-list">
          {plan.map((transfer) => {
            const key = `${transfer.fromUserId}-${transfer.toUserId}`;
            return (
              <li key={key} className="transfer-item">
                <div>
                  <strong>{transfer.fromName}</strong> pays{' '}
                  <strong>{transfer.toName}</strong>
                  <div className="transfer-amount">
                    {formatPaise(transfer.amountPaise)}
                  </div>
                </div>

                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={recordingKey === key}
                  onClick={() => handleQuickRecord(transfer)}
                >
                  {recordingKey === key ? 'Recording...' : 'Record Settlement'}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {members.length >= 2 && (
        <div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              setCustomError('');
              setShowCustomForm((prev) => !prev);
            }}
          >
            {showCustomForm ? 'Hide custom payment' : 'Record custom payment'}
          </button>

          {showCustomForm && (
            <form onSubmit={handleCustomSubmit} className="stack custom-settle-form">
              {customError && <div className="alert-error">{customError}</div>}

              <div className="form-row-2">
                <label className="field">
                  <span>From (payer)</span>
                  <select
                    value={fromUserId}
                    onChange={(e) => setFromUserId(e.target.value)}
                  >
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span>To (receiver)</span>
                  <select
                    value={toUserId}
                    onChange={(e) => setToUserId(e.target.value)}
                  >
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="inline-form">
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  placeholder="Amount in ₹ (e.g., 150.00)"
                />
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={submittingCustom}
                >
                  {submittingCustom ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {settlements.length > 0 && (
        <>
          <hr className="divider" />
          <div>
            <h3>Recorded settlements ({settlements.length})</h3>
            <ul className="settlement-history">
              {settlements.map((s) => (
                <li key={s.id} className="settlement-row">
                  <div className="small">
                    <strong>{s.from_user_name}</strong> paid{' '}
                    <strong>{s.to_user_name}</strong>{' '}
                    <strong>{formatPaise(s.amount_paise)}</strong>
                    <span className="muted">
                      {' '}
                      &middot;{' '}
                      {new Date(s.settled_at).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                      })}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    disabled={deletingId === s.id}
                    onClick={() => handleDelete(s.id)}
                  >
                    {deletingId === s.id ? '...' : 'Undo'}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </section>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { formatPaise, parseRupeesToPaise } from '../utils/currency';

const SPLIT_MODES = [
  { id: 'EQUAL', label: 'Equal' },
  { id: 'EXACT', label: 'Exact (₹)' },
  { id: 'PERCENTAGE', label: 'Percentage (%)' },
];

export default function ExpenseForm({
  members,
  currentUser,
  initialExpense,
  onSubmit,
  onCancelEdit,
}) {
  const isEditing = Boolean(initialExpense);

  const [description, setDescription] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [paidBy, setPaidBy] = useState('');
  const [splitType, setSplitType] = useState('EQUAL');
  const [selectedIds, setSelectedIds] = useState([]);
  const [exactInputs, setExactInputs] = useState({});
  const [percentInputs, setPercentInputs] = useState({});
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setError('');
    if (initialExpense) {
      setDescription(initialExpense.description);
      setAmountInput((initialExpense.amount_paise / 100).toFixed(2));
      setPaidBy(String(initialExpense.paid_by));
      setSplitType(initialExpense.split_type);

      const splitIds = initialExpense.splits.map((s) => s.user_id);
      setSelectedIds(splitIds.length > 0 ? splitIds : members.map((m) => m.id));

      const nextExact = {};
      const nextPercent = {};
      for (const m of members) {
        const match = initialExpense.splits.find((s) => s.user_id === m.id);
        nextExact[m.id] = match ? (match.amount_paise / 100).toFixed(2) : '0';
        nextPercent[m.id] =
          match && match.percentage !== null ? String(match.percentage) : '0';
      }
      setExactInputs(nextExact);
      setPercentInputs(nextPercent);
      return;
    }

    setDescription('');
    setAmountInput('');
    const defaultPayer =
      members.find((m) => m.id === currentUser?.id)?.id ?? members[0]?.id ?? '';
    setPaidBy(String(defaultPayer));
    setSplitType('EQUAL');
    setSelectedIds(members.map((m) => m.id));

    const emptyExact = {};
    const emptyPercent = {};
    for (const m of members) {
      emptyExact[m.id] = '';
      emptyPercent[m.id] = '';
    }
    setExactInputs(emptyExact);
    setPercentInputs(emptyPercent);
  }, [initialExpense, members, currentUser?.id]);

  const totalPaise = useMemo(
    () => parseRupeesToPaise(amountInput, { allowZero: false }),
    [amountInput]
  );

  const equalPreviewByUser = useMemo(() => {
    if (splitType !== 'EQUAL' || !totalPaise || selectedIds.length === 0) {
      return new Map();
    }
    const sorted = [...selectedIds].sort((a, b) => a - b);
    const base = Math.floor(totalPaise / sorted.length);
    const remainder = totalPaise % sorted.length;
    const map = new Map();
    sorted.forEach((userId, index) => {
      map.set(userId, base + (index < remainder ? 1 : 0));
    });
    return map;
  }, [splitType, totalPaise, selectedIds]);

  const exactSummary = useMemo(() => {
    let sumPaise = 0;
    let valid = true;
    for (const m of members) {
      const raw = String(exactInputs[m.id] ?? '').trim();
      if (!raw) continue;
      const p = parseRupeesToPaise(raw, { allowZero: true });
      if (p === null) {
        valid = false;
      } else {
        sumPaise += p;
      }
    }
    return { sumPaise, valid };
  }, [members, exactInputs]);

  const percentageSummary = useMemo(() => {
    let sumBasisPoints = 0;
    let valid = true;
    for (const m of members) {
      const raw = String(percentInputs[m.id] ?? '').trim();
      if (!raw) continue;
      const num = Number(raw);
      const bp = Math.round(num * 100);
      if (!Number.isFinite(num) || num < 0 || num > 100 || Math.abs(num * 100 - bp) > 1e-6) {
        valid = false;
      } else {
        sumBasisPoints += bp;
      }
    }
    return { sumBasisPoints, valid };
  }, [members, percentInputs]);

  function toggleParticipant(userId) {
    setSelectedIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    const trimmedDesc = description.trim();
    if (!trimmedDesc) {
      setError('Description is required');
      return;
    }
    if (!totalPaise) {
      setError('Enter a valid amount greater than ₹0 (up to 2 decimal places)');
      return;
    }
    if (!paidBy) {
      setError('Select who paid');
      return;
    }

    const payload = {
      description: trimmedDesc,
      amountPaise: totalPaise,
      paidBy: Number(paidBy),
      splitType,
    };

    if (splitType === 'EQUAL') {
      if (selectedIds.length === 0) {
        setError('Select at least one participant');
        return;
      }
      payload.participants = selectedIds;
    } else if (splitType === 'EXACT') {
      if (!exactSummary.valid || exactSummary.sumPaise !== totalPaise) {
        setError(
          `Exact shares (${formatPaise(exactSummary.sumPaise)}) must equal total (${formatPaise(totalPaise)})`
        );
        return;
      }
      payload.exactShares = members
        .map((m) => {
          const raw = String(exactInputs[m.id] ?? '').trim();
          const paise = raw ? parseRupeesToPaise(raw, { allowZero: true }) : 0;
          return { userId: m.id, amountPaise: paise };
        })
        .filter((item) => item.amountPaise > 0);
    } else if (splitType === 'PERCENTAGE') {
      if (!percentageSummary.valid || percentageSummary.sumBasisPoints !== 10000) {
        setError('Percentages must be valid numbers summing to 100%');
        return;
      }
      payload.percentages = members
        .map((m) => {
          const raw = String(percentInputs[m.id] ?? '').trim();
          const pct = raw ? Number(raw) : 0;
          return { userId: m.id, percentage: pct };
        })
        .filter((item) => item.percentage > 0);
    }

    setSubmitting(true);
    try {
      await onSubmit(payload);
      if (!isEditing) {
        setDescription('');
        setAmountInput('');
        setSelectedIds(members.map((m) => m.id));
        const resetExact = {};
        const resetPct = {};
        for (const m of members) {
          resetExact[m.id] = '';
          resetPct[m.id] = '';
        }
        setExactInputs(resetExact);
        setPercentInputs(resetPct);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="card">
      <div className="row-between">
        <h2>{isEditing ? 'Edit expense' : 'Add expense'}</h2>
        {isEditing && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={onCancelEdit}>
            Cancel
          </button>
        )}
      </div>

      {error && <div className="alert-error">{error}</div>}

      <form onSubmit={handleSubmit} className="stack">
        <label className="field">
          <span>Description</span>
          <input
            type="text"
            required
            maxLength={255}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="e.g., Mess extras, Auto to station"
          />
        </label>

        <div className="form-row-2">
          <label className="field">
            <span>Amount (₹)</span>
            <input
              type="text"
              inputMode="decimal"
              required
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="100.00"
            />
          </label>

          <label className="field">
            <span>Paid by</span>
            <select value={paidBy} onChange={(e) => setPaidBy(e.target.value)} required>
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="field">
          <span>Split type</span>
          <div className="segmented">
            {SPLIT_MODES.map((mode) => (
              <button
                key={mode.id}
                type="button"
                className={`segment-btn ${splitType === mode.id ? 'active' : ''}`}
                onClick={() => setSplitType(mode.id)}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>

        <div className="split-box">
          {splitType === 'EQUAL' && (
            <div className="stack-sm">
              {members.map((member) => {
                const checked = selectedIds.includes(member.id);
                const share = equalPreviewByUser.get(member.id);
                return (
                  <label key={member.id} className="split-row">
                    <span className="checkbox-label">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleParticipant(member.id)}
                      />
                      <span>{member.name}</span>
                    </span>
                    <span className="muted small">
                      {checked && share !== undefined ? formatPaise(share) : '—'}
                    </span>
                  </label>
                );
              })}
            </div>
          )}

          {splitType === 'EXACT' && (
            <div className="stack-sm">
              {members.map((member) => (
                <label key={member.id} className="split-row">
                  <span>{member.name}</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    className="split-input"
                    placeholder="0.00"
                    value={exactInputs[member.id] ?? ''}
                    onChange={(e) =>
                      setExactInputs((prev) => ({
                        ...prev,
                        [member.id]: e.target.value,
                      }))
                    }
                  />
                </label>
              ))}
              <div className="split-total small">
                <span>
                  Entered: <strong>{formatPaise(exactSummary.sumPaise)}</strong>
                </span>
                {totalPaise ? (
                  <span
                    className={
                      exactSummary.sumPaise === totalPaise ? 'status-ok' : 'status-warn'
                    }
                  >
                    Target: {formatPaise(totalPaise)}
                  </span>
                ) : null}
              </div>
            </div>
          )}

          {splitType === 'PERCENTAGE' && (
            <div className="stack-sm">
              {members.map((member) => (
                <label key={member.id} className="split-row">
                  <span>{member.name}</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    className="split-input"
                    placeholder="0"
                    value={percentInputs[member.id] ?? ''}
                    onChange={(e) =>
                      setPercentInputs((prev) => ({
                        ...prev,
                        [member.id]: e.target.value,
                      }))
                    }
                  />
                </label>
              ))}
              <div className="split-total small">
                <span>
                  Total:{' '}
                  <strong>{(percentageSummary.sumBasisPoints / 100).toFixed(2)}%</strong>
                </span>
                <span
                  className={
                    percentageSummary.sumBasisPoints === 10000
                      ? 'status-ok'
                      : 'status-warn'
                  }
                >
                  Target: 100.00%
                </span>
              </div>
            </div>
          )}
        </div>

        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting
            ? isEditing
              ? 'Saving...'
              : 'Adding...'
            : isEditing
              ? 'Save changes'
              : 'Add expense'}
        </button>
      </form>
    </section>
  );
}

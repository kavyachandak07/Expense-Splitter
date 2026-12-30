import React, { useEffect, useMemo, useState } from 'react';
import {
  formatPaise,
  paiseToInput,
  parsePercentToBps,
  parseRupeesToPaise,
} from '../utils/money';

function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

export default function ExpenseForm({
  members,
  currentUserId,
  editingExpense,
  onCancelEdit,
  onSave,
}) {
  const [description, setDescription] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [paidBy, setPaidBy] = useState(currentUserId || '');
  const [expenseDate, setExpenseDate] = useState(todayIsoDate());
  const [splitType, setSplitType] = useState('EQUAL');
  const [selectedIds, setSelectedIds] = useState([]);
  const [exactInputs, setExactInputs] = useState({});
  const [percentInputs, setPercentInputs] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const memberIds = members.map((m) => m.id);
    if (editingExpense) {
      setDescription(editingExpense.description || '');
      setAmountInput(paiseToInput(editingExpense.amount_paise));
      setPaidBy(editingExpense.paid_by);
      setExpenseDate(editingExpense.expense_date || todayIsoDate());
      setSplitType(editingExpense.split_type || 'EQUAL');

      const splitMap = new Map((editingExpense.splits || []).map((s) => [s.user_id, s]));
      setSelectedIds(
        editingExpense.splits?.length
          ? editingExpense.splits.map((s) => s.user_id).filter((id) => memberIds.includes(id))
          : memberIds
      );

      const nextExact = {};
      const nextPercent = {};
      for (const m of members) {
        const sp = splitMap.get(m.id);
        nextExact[m.id] = sp ? paiseToInput(sp.share_paise) : '0.00';
        nextPercent[m.id] =
          sp && sp.percentage_bps !== null ? (sp.percentage_bps / 100).toFixed(2) : '0';
      }
      setExactInputs(nextExact);
      setPercentInputs(nextPercent);
      setError('');
      return;
    }

    setDescription('');
    setAmountInput('');
    setPaidBy(memberIds.includes(currentUserId) ? currentUserId : memberIds[0] || '');
    setExpenseDate(todayIsoDate());
    setSplitType('EQUAL');
    setSelectedIds(memberIds);

    const defaultExact = {};
    const defaultPct = {};
    const equalPct = members.length > 0 ? (100 / members.length).toFixed(2) : '0';
    members.forEach((m, idx) => {
      defaultExact[m.id] = '';
      if (members.length > 0 && idx === 0) {
        const others = Number(equalPct) * (members.length - 1);
        defaultPct[m.id] = (100 - others).toFixed(2);
      } else {
        defaultPct[m.id] = equalPct;
      }
    });
    setExactInputs(defaultExact);
    setPercentInputs(defaultPct);
    setError('');
  }, [editingExpense, members, currentUserId]);

  const totalPaise = useMemo(() => parseRupeesToPaise(amountInput), [amountInput]);

  const exactSumPaise = useMemo(() => {
    let sum = 0;
    for (const m of members) {
      const val = exactInputs[m.id] ?? '';
      if (val.trim() === '') continue;
      const parsed = parseRupeesToPaise(val);
      if (parsed === null) return null;
      sum += parsed;
    }
    return sum;
  }, [members, exactInputs]);

  const totalBps = useMemo(() => {
    let sum = 0;
    for (const m of members) {
      const val = percentInputs[m.id] ?? '';
      if (val.trim() === '') continue;
      const parsed = parsePercentToBps(val);
      if (parsed === null) return null;
      sum += parsed;
    }
    return sum;
  }, [members, percentInputs]);

  const toggleParticipant = (userId) => {
    setSelectedIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!description.trim()) {
      setError('Please enter an expense description.');
      return;
    }
    if (totalPaise === null || totalPaise <= 0) {
      setError('Please enter a valid positive amount (up to 2 decimal places).');
      return;
    }

    const payload = {
      description: description.trim(),
      amount_paise: totalPaise,
      paid_by: Number(paidBy),
      expense_date: expenseDate,
      split_type: splitType,
    };

    if (splitType === 'EQUAL') {
      if (selectedIds.length === 0) {
        setError('Select at least one member for an equal split.');
        return;
      }
      payload.participant_ids = selectedIds;
    } else if (splitType === 'EXACT') {
      const splits = [];
      let sum = 0;
      for (const m of members) {
        const raw = (exactInputs[m.id] ?? '').trim();
        const paise = raw === '' ? 0 : parseRupeesToPaise(raw);
        if (paise === null) {
          setError(`Enter a valid exact amount for ${m.name}.`);
          return;
        }
        if (paise > 0) {
          splits.push({ user_id: m.id, amount_paise: paise });
          sum += paise;
        }
      }
      if (splits.length === 0 || sum !== totalPaise) {
        setError(
          `Exact amounts must sum to ${formatPaise(totalPaise)} (currently ${formatPaise(sum)}).`
        );
        return;
      }
      payload.splits = splits;
    } else if (splitType === 'PERCENTAGE') {
      const splits = [];
      let bpsSum = 0;
      for (const m of members) {
        const raw = (percentInputs[m.id] ?? '').trim();
        const bps = raw === '' ? 0 : parsePercentToBps(raw);
        if (bps === null) {
          setError(`Enter a valid percentage (0–100) for ${m.name}.`);
          return;
        }
        if (bps > 0) {
          splits.push({ user_id: m.id, percentage_bps: bps });
          bpsSum += bps;
        }
      }
      if (splits.length === 0 || bpsSum !== 10000) {
        setError(`Percentages must total 100.00% (currently ${(bpsSum / 100).toFixed(2)}%).`);
        return;
      }
      payload.splits = splits;
    }

    setSubmitting(true);
    try {
      await onSave(payload, editingExpense?.id || null);
      if (!editingExpense) {
        setDescription('');
        setAmountInput('');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="card">
      <div className="card-header-row">
        <h3>{editingExpense ? 'Edit Expense' : 'Add Expense'}</h3>
        {editingExpense && (
          <button type="button" className="btn btn-secondary" onClick={onCancelEdit}>
            Cancel Edit
          </button>
        )}
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <form onSubmit={handleSubmit}>
        <div className="form-row-two">
          <div className="form-group">
            <label htmlFor="exp-desc">Description</label>
            <input
              id="exp-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g., Mess bill, Wi-Fi, Groceries"
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="exp-amount">Amount (₹)</label>
            <input
              id="exp-amount"
              type="text"
              inputMode="decimal"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="e.g., 450.00"
              required
            />
          </div>
        </div>

        <div className="form-row-two">
          <div className="form-group">
            <label htmlFor="exp-paid-by">Paid By</label>
            <select
              id="exp-paid-by"
              value={paidBy}
              onChange={(e) => setPaidBy(Number(e.target.value))}
            >
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} {m.id === currentUserId ? '(You)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="exp-date">Date</label>
            <input
              id="exp-date"
              type="date"
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="form-group">
          <label>Split Method</label>
          <div className="split-tabs" role="tablist">
            {['EQUAL', 'EXACT', 'PERCENTAGE'].map((mode) => (
              <button
                key={mode}
                type="button"
                className={`split-tab ${splitType === mode ? 'active' : ''}`}
                onClick={() => setSplitType(mode)}
              >
                {mode === 'EQUAL' ? 'Equal' : mode === 'EXACT' ? 'Exact (₹)' : 'Percentage (%)'}
              </button>
            ))}
          </div>
        </div>

        {splitType === 'EQUAL' && (
          <div className="split-box">
            <div className="muted" style={{ marginBottom: '0.5rem' }}>
              Select participants ({selectedIds.length} selected
              {totalPaise && selectedIds.length > 0
                ? ` · ~${formatPaise(Math.floor(totalPaise / selectedIds.length))} each`
                : ''}
              ):
            </div>
            <div className="checkbox-grid">
              {members.map((m) => (
                <label key={m.id} className="checkbox-chip">
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(m.id)}
                    onChange={() => toggleParticipant(m.id)}
                  />
                  <span>{m.name}</span>
                </label>
              ))}
            </div>
          </div>
        )}

        {splitType === 'EXACT' && (
          <div className="split-box">
            <div className="split-status-bar">
              <span>Enter exact rupee share per member:</span>
              <strong>
                {exactSumPaise === null ? 'Invalid input' : formatPaise(exactSumPaise)} /{' '}
                {totalPaise ? formatPaise(totalPaise) : '₹0.00'}
              </strong>
            </div>
            {members.map((m) => (
              <div key={m.id} className="split-input-row">
                <span>{m.name}</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={exactInputs[m.id] ?? ''}
                  onChange={(e) =>
                    setExactInputs((prev) => ({ ...prev, [m.id]: e.target.value }))
                  }
                  placeholder="0.00"
                />
              </div>
            ))}
          </div>
        )}

        {splitType === 'PERCENTAGE' && (
          <div className="split-box">
            <div className="split-status-bar">
              <span>Enter percentage share per member:</span>
              <strong>
                {totalBps === null ? 'Invalid input' : `${(totalBps / 100).toFixed(2)}%`} / 100.00%
              </strong>
            </div>
            {members.map((m) => (
              <div key={m.id} className="split-input-row">
                <span>{m.name}</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={percentInputs[m.id] ?? ''}
                  onChange={(e) =>
                    setPercentInputs((prev) => ({ ...prev, [m.id]: e.target.value }))
                  }
                  placeholder="0"
                />
              </div>
            ))}
          </div>
        )}

        <button
          type="submit"
          className="btn btn-primary"
          style={{ marginTop: '1rem' }}
          disabled={submitting || members.length === 0}
        >
          {submitting
            ? 'Saving...'
            : editingExpense
              ? 'Update Expense'
              : 'Add Expense'}
        </button>
      </form>
    </div>
  );
}

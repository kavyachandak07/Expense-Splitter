import { useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../lib/api';
import { formatPaise, paiseToRupeesInput, rupeesToPaise } from '../lib/money';

const QUICK_CHIPS = ['Canteen', 'Late-Night Order', 'Trip', 'Printouts', 'Mess Extras'];

export default function AddExpenseForm({
  groupId,
  members,
  currentUserId,
  editingExpense,
  onSaved,
  onCancelEdit,
}) {
  const [description, setDescription] = useState('');
  const [amountRupees, setAmountRupees] = useState('');
  const [paidBy, setPaidBy] = useState(currentUserId || members[0]?.id || '');
  const [splitType, setSplitType] = useState('equal');
  const [selectedIds, setSelectedIds] = useState(() => members.map((m) => m.id));
  const [exactByUser, setExactByUser] = useState({});
  const [pctByUser, setPctByUser] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (editingExpense) {
      setDescription(editingExpense.description || '');
      setAmountRupees(paiseToRupeesInput(editingExpense.amount_paise));
      setPaidBy(editingExpense.paid_by);
      setSplitType(editingExpense.split_type || 'equal');

      const splits = editingExpense.splits || [];
      if (editingExpense.split_type === 'equal') {
        setSelectedIds(splits.map((s) => s.user_id));
      } else if (editingExpense.split_type === 'exact') {
        const nextExact = {};
        for (const s of splits) {
          nextExact[s.user_id] = paiseToRupeesInput(s.owed_paise);
        }
        setExactByUser(nextExact);
      } else if (editingExpense.split_type === 'percentage') {
        const nextPct = {};
        for (const s of splits) {
          nextPct[s.user_id] = ((s.owed_paise / editingExpense.amount_paise) * 100).toFixed(2);
        }
        setPctByUser(nextPct);
      }
      setError('');
    } else {
      resetForm();
    }
  }, [editingExpense, members]);

  function resetForm() {
    setDescription('');
    setAmountRupees('');
    setPaidBy(currentUserId || members[0]?.id || '');
    setSplitType('equal');
    setSelectedIds(members.map((m) => m.id));
    setExactByUser({});
    setPctByUser({});
    setError('');
  }

  function toggleParticipant(userId) {
    setSelectedIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  }

  const totalPaise = useMemo(() => rupeesToPaise(amountRupees), [amountRupees]);

  const exactSumPaise = useMemo(
    () =>
      members.reduce((sum, m) => {
        const val = rupeesToPaise(exactByUser[m.id] || '0');
        return sum + (Number.isNaN(val) ? 0 : val);
      }, 0),
    [members, exactByUser]
  );

  const pctSum = useMemo(
    () =>
      members.reduce((sum, m) => {
        const val = Number(pctByUser[m.id] || 0);
        return sum + (Number.isFinite(val) ? val : 0);
      }, 0),
    [members, pctByUser]
  );

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (!description.trim()) {
      setError('Please enter a description.');
      return;
    }

    if (!Number.isInteger(totalPaise) || totalPaise <= 0) {
      setError('Please enter a valid positive amount.');
      return;
    }

    let participants;
    if (splitType === 'equal') {
      if (selectedIds.length === 0) {
        setError('Select at least one participant.');
        return;
      }
      participants = selectedIds;
    } else if (splitType === 'exact') {
      participants = members.map((m) => ({
        user_id: m.id,
        owed_paise: rupeesToPaise(exactByUser[m.id] || '0'),
      }));
      if (participants.some((p) => !Number.isInteger(p.owed_paise) || p.owed_paise < 0)) {
        setError('Exact shares must be valid non-negative amounts.');
        return;
      }
      if (exactSumPaise !== totalPaise) {
        setError(
          `Exact shares sum to ${formatPaise(exactSumPaise)}, must equal ${formatPaise(totalPaise)}.`
        );
        return;
      }
    } else {
      participants = members.map((m) => ({
        user_id: m.id,
        percentage: Number(pctByUser[m.id] || 0),
      }));
      if (Math.abs(pctSum - 100) > 0.01) {
        setError(`Percentages sum to ${pctSum.toFixed(2)}%, must equal 100%.`);
        return;
      }
    }

    setSubmitting(true);
    try {
      const payload = {
        description: description.trim(),
        amount_paise: totalPaise,
        paid_by: paidBy,
        split_type: splitType,
        participants,
      };

      if (editingExpense) {
        await apiRequest(`/groups/${groupId}/expenses/${editingExpense.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest(`/groups/${groupId}/expenses`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }

      resetForm();
      onSaved();
    } catch (err) {
      setError(err.message || 'Could not save expense.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-900">
          {editingExpense ? 'Edit Expense' : 'Add Expense'}
        </h2>
        {editingExpense && (
          <button
            type="button"
            onClick={onCancelEdit}
            className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            Cancel edit
          </button>
        )}
      </div>

      {/* Quick hostel chips */}
      <div className="flex flex-wrap gap-1.5">
        {QUICK_CHIPS.map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={() => setDescription(chip)}
            className="text-xs px-2.5 py-1 rounded-full bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-slate-600 transition cursor-pointer"
          >
            {chip}
          </button>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <label className="block text-xs font-medium text-slate-600 mb-1">Description</label>
          <input
            type="text"
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="e.g. Canteen chai & samosa"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Amount (₹)</label>
          <input
            type="number"
            step="0.01"
            min="0.01"
            required
            value={amountRupees}
            onChange={(e) => setAmountRupees(e.target.value)}
            placeholder="100.00"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Paid by</label>
          <select
            value={paidBy}
            onChange={(e) => setPaidBy(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} {m.id === currentUserId ? '(You)' : ''}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Split Type</label>
          <div className="flex rounded-lg bg-slate-100 p-1">
            {['equal', 'exact', 'percentage'].map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setSplitType(type)}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md capitalize transition cursor-pointer ${
                  splitType === type ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {type}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Split inputs */}
      <div className="border-t border-slate-100 pt-3 space-y-2">
        {splitType === 'equal' && (
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-slate-600">Split equally between:</p>
            <div className="flex flex-wrap gap-2">
              {members.map((m) => {
                const checked = selectedIds.includes(m.id);
                return (
                  <label
                    key={m.id}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs cursor-pointer ${
                      checked
                        ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleParticipant(m.id)}
                      className="accent-indigo-600"
                    />
                    {m.name}
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {splitType === 'exact' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-600">Exact amounts (₹)</span>
              {Number.isInteger(totalPaise) && totalPaise > 0 && (
                <span
                  className={
                    exactSumPaise === totalPaise
                      ? 'text-emerald-600 font-medium'
                      : 'text-amber-600 font-medium'
                  }
                >
                  {exactSumPaise === totalPaise
                    ? 'Matched ✓'
                    : `Remaining: ${formatPaise(totalPaise - exactSumPaise)}`}
                </span>
              )}
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {members.map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-700 truncate">{m.name}</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={exactByUser[m.id] ?? ''}
                    onChange={(e) =>
                      setExactByUser((prev) => ({ ...prev, [m.id]: e.target.value }))
                    }
                    placeholder="0.00"
                    className="w-28 rounded-lg border border-slate-300 px-2.5 py-1 text-xs text-right"
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {splitType === 'percentage' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-600">Percentage shares (%)</span>
              <span
                className={
                  Math.abs(pctSum - 100) <= 0.01
                    ? 'text-emerald-600 font-medium'
                    : 'text-amber-600 font-medium'
                }
              >
                {Math.abs(pctSum - 100) <= 0.01
                  ? '100% ✓'
                  : `Remaining: ${(100 - pctSum).toFixed(2)}%`}
              </span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {members.map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-700 truncate">{m.name}</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    value={pctByUser[m.id] ?? ''}
                    onChange={(e) =>
                      setPctByUser((prev) => ({ ...prev, [m.id]: e.target.value }))
                    }
                    placeholder="0"
                    className="w-24 rounded-lg border border-slate-300 px-2.5 py-1 text-xs text-right"
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {error && (
        <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={submitting}
        className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-medium py-2.5 rounded-lg text-sm transition cursor-pointer"
      >
        {submitting ? 'Saving...' : editingExpense ? 'Update Expense' : 'Add Expense'}
      </button>
    </form>
  );
}

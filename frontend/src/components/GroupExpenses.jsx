import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../api';

function toPaise(rupees) {
  const str = String(rupees ?? '').trim();
  if (!str) return 0;
  const match = /^(\d+)(?:\.(\d{0,2}))?$/.exec(str);
  if (match) {
    return Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0'));
  }
  const num = Number(str);
  if (!Number.isFinite(num) || num < 0) return NaN;
  return Math.round(num * 100);
}

const toRupees = (paise) => (Number(paise || 0) / 100).toFixed(2);

function inferPercentages(splits, amountPaise) {
  const total = Number(amountPaise);
  if (!total || !splits.length) return {};
  const result = {};
  let running = 0;
  splits.forEach((s, idx) => {
    if (idx === splits.length - 1) {
      result[s.user_id] = (100 - running).toFixed(2);
    } else {
      const pct = Math.round((Number(s.share_paise) / total) * 10000) / 100;
      running += pct;
      result[s.user_id] = pct.toFixed(2);
    }
  });
  return result;
}

export default function GroupExpenses({ group, currentUser, onBack, onUnauthorized }) {
  const [members, setMembers] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');

  const [editId, setEditId] = useState(null);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [paidBy, setPaidBy] = useState(currentUser.id);
  const [splitType, setSplitType] = useState('EQUAL');
  const [picked, setPicked] = useState([]);
  const [shares, setShares] = useState({});

  const handleApiError = useCallback(
    (err) => {
      if (err.status === 401 && onUnauthorized) {
        onUnauthorized();
      } else {
        setError(err.message);
      }
    },
    [onUnauthorized]
  );

  const refresh = useCallback(async () => {
    setError('');
    try {
      const [m, e] = await Promise.all([
        apiRequest(`/groups/${group.id}/members`),
        apiRequest(`/groups/${group.id}/expenses`),
      ]);
      setMembers(m);
      setExpenses(e);
      setPicked((prev) => {
        const validIds = new Set(m.map((u) => u.id));
        const kept = prev.filter((id) => validIds.has(id));
        return kept.length ? kept : m.map((u) => u.id);
      });
    } catch (err) {
      handleApiError(err);
    } finally {
      setLoading(false);
    }
  }, [group.id, handleApiError]);

  useEffect(() => {
    setLoading(true);
    setEditId(null);
    setTitle('');
    setAmount('');
    setPaidBy(currentUser.id);
    setSplitType('EQUAL');
    setPicked([]);
    setShares({});
    refresh();
  }, [group.id, currentUser.id, refresh]);

  function resetForm() {
    setEditId(null);
    setTitle('');
    setAmount('');
    setPaidBy(currentUser.id);
    setSplitType('EQUAL');
    setPicked(members.map((u) => u.id));
    setShares({});
  }

  async function addMember(e) {
    e.preventDefault();
    setError('');
    try {
      const user = await apiRequest(`/groups/${group.id}/members`, {
        method: 'POST',
        body: JSON.stringify({ email: email.trim() }),
      });
      setMembers((prev) => (prev.some((u) => u.id === user.id) ? prev : [...prev, user]));
      setPicked((prev) => (prev.includes(user.id) ? prev : [...prev, user.id]));
      setEmail('');
    } catch (err) {
      handleApiError(err);
    }
  }

  async function saveExpense(e) {
    e.preventDefault();
    setError('');

    const cleanTitle = title.trim();
    const amountPaise = toPaise(amount);
    if (!cleanTitle) {
      setError('Expense title is required');
      return;
    }
    if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
      setError('Enter a valid positive amount (up to 2 decimal places)');
      return;
    }
    if (!picked.length) {
      setError('Select at least one member to split with');
      return;
    }

    const sharePayload = {};
    for (const id of picked) {
      if (splitType === 'EXACT') sharePayload[id] = toPaise(shares[id] || 0);
      if (splitType === 'PERCENTAGE') sharePayload[id] = Number(shares[id] || 0);
    }

    const payload = {
      title: cleanTitle,
      amountPaise,
      paidBy: Number(paidBy),
      splitType,
      memberIds: picked,
      shares: sharePayload,
    };

    setSaving(true);
    try {
      const path = editId ? `/expenses/${editId}` : `/groups/${group.id}/expenses`;
      const method = editId ? 'PUT' : 'POST';
      await apiRequest(path, { method, body: JSON.stringify(payload) });
      resetForm();
      await refresh();
    } catch (err) {
      handleApiError(err);
    } finally {
      setSaving(false);
    }
  }

  function startEdit(exp) {
    setError('');
    setEditId(exp.id);
    setTitle(exp.title);
    setAmount(toRupees(exp.amount_paise));
    setPaidBy(exp.paid_by);
    setSplitType(exp.split_type);
    setPicked(exp.splits.map((s) => s.user_id));

    if (exp.split_type === 'EXACT') {
      const next = {};
      for (const s of exp.splits) next[s.user_id] = toRupees(s.share_paise);
      setShares(next);
    } else if (exp.split_type === 'PERCENTAGE') {
      setShares(inferPercentages(exp.splits, exp.amount_paise));
    } else {
      setShares({});
    }
  }

  async function removeExpense(id) {
    if (!window.confirm('Delete this expense?')) return;
    setError('');
    try {
      await apiRequest(`/expenses/${id}`, { method: 'DELETE' });
      if (editId === id) resetForm();
      await refresh();
    } catch (err) {
      handleApiError(err);
    }
  }

  const totalPaise = toPaise(amount);
  const exactSum = picked.reduce((sum, id) => {
    const val = toPaise(shares[id] || 0);
    return Number.isInteger(val) ? sum + val : NaN;
  }, 0);
  const pctSum = picked.reduce((sum, id) => sum + Number(shares[id] || 0), 0);

  let splitHint = null;
  if (picked.length > 0 && Number.isInteger(totalPaise) && totalPaise > 0) {
    if (splitType === 'EQUAL') {
      const each = Math.floor(totalPaise / picked.length);
      const rem = totalPaise % picked.length;
      splitHint = `₹${toRupees(each)} each${rem ? ` (+₹0.01 to first ${rem})` : ''}`;
    } else if (splitType === 'EXACT') {
      const diff = totalPaise - exactSum;
      splitHint = Number.isNaN(diff)
        ? 'Enter valid exact amounts'
        : diff === 0
          ? 'Exact shares match total'
          : diff > 0
            ? `Remaining to assign: ₹${toRupees(diff)}`
            : `Over total by: ₹${toRupees(-diff)}`;
    } else if (splitType === 'PERCENTAGE') {
      const diff = 100 - pctSum;
      splitHint =
        Math.abs(diff) <= 1e-6
          ? 'Percentages total 100%'
          : `Total: ${pctSum.toFixed(2)}% (need 100%)`;
    }
  }

  const hintColor =
    splitType === 'EQUAL' ||
    (splitType === 'EXACT' && exactSum === totalPaise && totalPaise > 0) ||
    (splitType === 'PERCENTAGE' && Math.abs(pctSum - 100) <= 1e-6)
      ? 'var(--success)'
      : 'var(--muted)';

  return (
    <div style={{ maxWidth: 740, margin: '2rem auto', padding: '0 1rem' }}>
      <button type="button" onClick={onBack}>Back to groups</button>
      <div style={{ marginTop: 12, marginBottom: 16 }}>
        <h2>{group.name}</h2>
        <p style={{ margin: 0, color: 'var(--muted)', fontSize: 14 }}>
          {members.length} {members.length === 1 ? 'member' : 'members'}
          {members.length > 0 ? `: ${members.map((m) => m.name).join(', ')}` : ''}
        </p>
      </div>
      {error && <p style={{ color: 'var(--danger)', marginBottom: 12 }}>{error}</p>}

      <form onSubmit={addMember} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        <input
          type="email"
          placeholder="Friend's email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          style={{ flex: '1 1 220px' }}
        />
        <button type="submit">Add to group</button>
      </form>

      <form
        onSubmit={saveExpense}
        style={{
          border: '1px solid var(--border)',
          background: 'var(--surface)',
          padding: 16,
          borderRadius: 8,
          marginBottom: 24,
        }}
      >
        <h3>{editId ? 'Edit expense' : 'Add expense'}</h3>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          <input
            placeholder="What was it for?"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            style={{ flex: '1 1 180px' }}
          />
          <input
            type="number"
            step="0.01"
            min="0.01"
            placeholder="Amount (₹)"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
            style={{ width: 140 }}
          />
          <select value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
            {members.map((m) => (
              <option key={m.id} value={m.id}>Paid by {m.name}</option>
            ))}
          </select>
          <select value={splitType} onChange={(e) => setSplitType(e.target.value)}>
            <option value="EQUAL">Equal</option>
            <option value="EXACT">Exact (₹)</option>
            <option value="PERCENTAGE">Percentage (%)</option>
          </select>
        </div>

        <div style={{ marginBottom: 12 }}>
          {members.map((m) => {
            const active = picked.includes(m.id);
            return (
              <div key={m.id} style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={(e) =>
                      setPicked((prev) =>
                        e.target.checked ? [...prev, m.id] : prev.filter((id) => id !== m.id)
                      )
                    }
                  />
                  {m.name}
                </label>
                {active && splitType !== 'EQUAL' && (
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder={splitType === 'EXACT' ? '₹ share' : '% share'}
                    value={shares[m.id] ?? ''}
                    onChange={(e) => setShares((prev) => ({ ...prev, [m.id]: e.target.value }))}
                    style={{ width: 110 }}
                  />
                )}
              </div>
            );
          })}
          {splitHint && (
            <p style={{ margin: '10px 0 0', fontSize: 13, color: hintColor }}>
              {splitHint}
            </p>
          )}
        </div>

        <button type="submit" disabled={saving}>
          {saving ? 'Saving...' : editId ? 'Update' : 'Save expense'}
        </button>
        {editId && (
          <button type="button" onClick={resetForm} style={{ marginLeft: 8 }}>
            Cancel
          </button>
        )}
      </form>

      <h3>History</h3>
      {loading ? (
        <p style={{ color: 'var(--muted)' }}>Loading expenses...</p>
      ) : !expenses.length ? (
        <p style={{ color: 'var(--muted)' }}>Nothing logged here yet.</p>
      ) : (
        expenses.map((exp) => (
          <div
            key={exp.id}
            style={{
              border: '1px solid var(--border)',
              background: 'var(--surface)',
              borderRadius: 8,
              padding: 12,
              marginBottom: 10,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <strong>
                {exp.title}
                {exp.is_settlement ? ' (Settlement)' : ''}
              </strong>
              <span>₹{toRupees(exp.amount_paise)} ({exp.split_type})</span>
            </div>
            <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 4 }}>
              Paid by {exp.paid_by_name} · {exp.splits.map((s) => `${s.name} ₹${toRupees(s.share_paise)}`).join(', ')}
            </div>
            <div style={{ marginTop: 8, display: 'flex', gap: 8 }}>
              <button type="button" onClick={() => startEdit(exp)}>Edit</button>
              <button type="button" onClick={() => removeExpense(exp.id)}>Delete</button>
            </div>
          </div>
        ))
      )}
    </div>
  );
}

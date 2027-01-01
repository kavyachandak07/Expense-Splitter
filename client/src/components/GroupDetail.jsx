import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import { formatPaise } from '../lib/money';
import AddExpenseForm from './AddExpenseForm';

export default function GroupDetail({ groupId, currentUser, onBack }) {
  const [group, setGroup] = useState(null);
  const [members, setMembers] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [balances, setBalances] = useState([]);
  const [editingExpense, setEditingExpense] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadGroup = useCallback(async () => {
    setError('');
    try {
      const data = await apiRequest(`/groups/${groupId}`);
      setGroup(data.group);
      setMembers(data.members || []);
      setExpenses(data.expenses || []);
      setBalances(data.balances || []);
    } catch (err) {
      setError(err.message || 'Could not load group details.');
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => {
    loadGroup();
  }, [loadGroup]);

  async function handleDeleteExpense(expenseId) {
    setError('');
    try {
      await apiRequest(`/groups/${groupId}/expenses/${expenseId}`, {
        method: 'DELETE',
      });
      if (editingExpense?.id === expenseId) {
        setEditingExpense(null);
      }
      await loadGroup();
    } catch (err) {
      setError(err.message || 'Could not delete expense.');
    }
  }

  const memberNameById = Object.fromEntries(members.map((m) => [m.id, m.name]));

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">
        Loading group...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-3xl mx-auto px-4 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="text-sm font-medium text-slate-600 hover:text-slate-900 border border-slate-300 rounded-lg px-2.5 py-1 cursor-pointer"
            >
              ← Back
            </button>
            <div className="min-w-0">
              <h1 className="text-lg font-bold text-slate-900 truncate">
                {group?.name || 'Group'}
              </h1>
              {group?.invite_code && (
                <p className="text-xs text-slate-500">
                  Invite Code: <span className="font-mono font-semibold">{group.invite_code}</span>
                </p>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-6 space-y-6">
        {error && (
          <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
            {error}
          </div>
        )}

        {/* Member Balances */}
        <section className="bg-white rounded-xl border border-slate-200 p-4">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">Member Balances</h2>
          <ul className="divide-y divide-slate-100">
            {balances.map((b) => {
              const isYou = b.user_id === currentUser.id;
              return (
                <li key={b.user_id} className="py-2.5 flex items-center justify-between gap-4">
                  <span className="text-sm text-slate-800">
                    {b.name} {isYou && <span className="text-xs text-slate-400">(You)</span>}
                  </span>
                  {b.net_paise > 0 ? (
                    <span className="text-sm font-semibold text-emerald-600">
                      +{formatPaise(b.net_paise)}
                    </span>
                  ) : b.net_paise < 0 ? (
                    <span className="text-sm font-semibold text-red-600">
                      -{formatPaise(b.net_paise)}
                    </span>
                  ) : (
                    <span className="text-xs text-slate-400">Settled up</span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        {/* Add / Edit Expense Form */}
        {members.length > 0 && (
          <AddExpenseForm
            groupId={groupId}
            members={members}
            currentUserId={currentUser.id}
            editingExpense={editingExpense}
            onSaved={() => {
              setEditingExpense(null);
              loadGroup();
            }}
            onCancelEdit={() => setEditingExpense(null)}
          />
        )}

        {/* Expense History */}
        <section className="bg-white rounded-xl border border-slate-200 p-4">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">Expense History</h2>

          {expenses.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">
              No expenses yet. Add your first hostel bill above!
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {expenses.map((exp) => {
                const payerName = memberNameById[exp.paid_by] || 'Someone';
                const mySplit = (exp.splits || []).find((s) => s.user_id === currentUser.id);
                const myNet =
                  (exp.paid_by === currentUser.id ? Number(exp.amount_paise) : 0) -
                  (mySplit ? Number(mySplit.owed_paise) : 0);

                return (
                  <li key={exp.id} className="py-3 flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="font-medium text-slate-900 truncate">{exp.description}</p>
                        <span className="text-[11px] uppercase tracking-wide px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                          {exp.split_type}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {payerName} paid {formatPaise(exp.amount_paise)}
                      </p>
                      <p className="text-xs mt-1">
                        {myNet > 0 ? (
                          <span className="text-emerald-600 font-medium">
                            You lent {formatPaise(myNet)}
                          </span>
                        ) : myNet < 0 ? (
                          <span className="text-red-600 font-medium">
                            You owe {formatPaise(myNet)}
                          </span>
                        ) : (
                          <span className="text-slate-400">Not involved / settled</span>
                        )}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingExpense(exp);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="text-xs text-indigo-600 hover:underline cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteExpense(exp.id)}
                        className="text-xs text-red-600 hover:underline cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}

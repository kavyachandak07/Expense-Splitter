import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { expenseApi, groupApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import ExpenseForm from '../components/ExpenseForm';
import ExpenseList from '../components/ExpenseList';
import { formatPaise } from '../utils/money';

export default function GroupDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [group, setGroup] = useState(null);
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expensesLoading, setExpensesLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [adding, setAdding] = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);

  useEffect(() => {
    setLoading(true);
    setExpensesLoading(true);
    setError('');

    Promise.all([groupApi.getById(id), expenseApi.listByGroup(id)])
      .then(([groupData, expenseData]) => {
        setGroup(groupData.group);
        setExpenses(expenseData.expenses || []);
      })
      .catch((err) => setError(err.message))
      .finally(() => {
        setLoading(false);
        setExpensesLoading(false);
      });
  }, [id]);

  const totalSpendPaise = useMemo(
    () => expenses.reduce((sum, exp) => sum + Number(exp.amount_paise || 0), 0),
    [expenses]
  );

  const handleAddMember = async (e) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    setAdding(true);
    try {
      const data = await groupApi.addMember(id, memberEmail);
      setGroup((prev) => ({ ...prev, members: data.members }));
      setFeedback(data.message);
      setMemberEmail('');
    } catch (err) {
      setError(err.message);
    } finally {
      setAdding(false);
    }
  };

  const handleRemoveMember = async (targetUserId) => {
    setError('');
    setFeedback('');
    try {
      const data = await groupApi.removeMember(id, targetUserId);
      if (targetUserId === user.id) {
        navigate('/dashboard');
        return;
      }
      setGroup((prev) => ({ ...prev, members: data.members }));
      setFeedback(data.message);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSaveExpense = async (payload, expenseId) => {
    setError('');
    setFeedback('');
    if (expenseId) {
      const data = await expenseApi.update(expenseId, payload);
      setExpenses((prev) => prev.map((e) => (e.id === expenseId ? data.expense : e)));
      setEditingExpense(null);
      setFeedback(data.message);
    } else {
      const data = await expenseApi.create(id, payload);
      setExpenses((prev) => [data.expense, ...prev]);
      setFeedback(data.message);
    }
  };

  const handleDeleteExpense = async (expense) => {
    if (!window.confirm(`Delete "${expense.description}" (${formatPaise(expense.amount_paise)})?`)) {
      return;
    }
    setError('');
    setFeedback('');
    try {
      const data = await expenseApi.remove(expense.id);
      setExpenses((prev) => prev.filter((e) => e.id !== expense.id));
      if (editingExpense?.id === expense.id) {
        setEditingExpense(null);
      }
      setFeedback(data.message);
    } catch (err) {
      setError(err.message);
    }
  };

  if (loading) {
    return (
      <div className="container">
        <p className="muted">Loading group...</p>
      </div>
    );
  }

  if (!group) {
    return (
      <div className="container">
        <div className="alert alert-error">{error || 'Group not found.'}</div>
        <Link to="/dashboard" className="btn btn-secondary">
          Back to Dashboard
        </Link>
      </div>
    );
  }

  const isAdmin = group.my_role === 'ADMIN';

  return (
    <div className="container">
      <p style={{ marginBottom: '1rem' }}>
        <Link to="/dashboard">← Back to Dashboard</Link>
      </p>

      <div className="card">
        <div className="card-header-row">
          <div>
            <h2 style={{ marginBottom: '0.25rem' }}>{group.name}</h2>
            {group.description && <p className="muted" style={{ margin: 0 }}>{group.description}</p>}
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="muted">Total Group Spend</div>
            <strong style={{ fontSize: '1.25rem', color: 'var(--primary)' }}>
              {formatPaise(totalSpendPaise)}
            </strong>
          </div>
        </div>
        <div style={{ marginTop: '0.75rem' }}>
          <span className="badge">Your Role: {group.my_role}</span>
        </div>
      </div>

      {error && <div className="alert alert-error" style={{ marginTop: '1rem' }}>{error}</div>}
      {feedback && <div className="alert alert-success" style={{ marginTop: '1rem' }}>{feedback}</div>}

      <ExpenseForm
        members={group.members}
        currentUserId={user.id}
        editingExpense={editingExpense}
        onCancelEdit={() => setEditingExpense(null)}
        onSave={handleSaveExpense}
      />

      <ExpenseList
        expenses={expenses}
        loading={expensesLoading}
        onEdit={(exp) => {
          setEditingExpense(exp);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onDelete={handleDeleteExpense}
      />

      <div className="card">
        <h3>Add Member</h3>
        <p className="muted">Enter the email address of a registered user.</p>

        <form onSubmit={handleAddMember} className="inline-form">
          <input
            type="email"
            value={memberEmail}
            onChange={(e) => setMemberEmail(e.target.value)}
            placeholder="friend@example.com"
            required
          />
          <button type="submit" className="btn btn-primary" disabled={adding}>
            {adding ? 'Adding...' : 'Add Member'}
          </button>
        </form>
      </div>

      <div className="card">
        <h3>Members ({group.members.length})</h3>
        {group.members.map((member) => {
          const isSelf = member.id === user.id;
          const canRemove = isAdmin || isSelf;
          return (
            <div key={member.id} className="member-row">
              <div>
                <strong>
                  {member.name} {isSelf ? '(You)' : ''}
                </strong>
                <div className="muted">{member.email}</div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <span className="badge">{member.role}</span>
                {canRemove && (
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => handleRemoveMember(member.id)}
                  >
                    {isSelf ? 'Leave' : 'Remove'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="card">
        <h3>Balances & Settle-Up</h3>
        <p className="muted">
          Balance calculation and the greedy Settle-Up transaction minimizer are scheduled for Week 3.
        </p>
      </div>
    </div>
  );
}

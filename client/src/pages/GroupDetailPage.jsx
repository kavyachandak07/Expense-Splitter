import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import ExpenseForm from '../components/ExpenseForm';
import ExpenseList from '../components/ExpenseList';
import { expensesApi, groupsApi } from '../services/api';

export default function GroupDetailPage({ currentUser }) {
  const { id } = useParams();
  const [group, setGroup] = useState(null);
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [memberEmail, setMemberEmail] = useState('');
  const [adding, setAdding] = useState(false);
  const [memberError, setMemberError] = useState('');

  const [editingExpense, setEditingExpense] = useState(null);
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    let active = true;
    async function loadGroupData() {
      setLoading(true);
      setError('');
      setEditingExpense(null);
      try {
        const [groupData, expensesData] = await Promise.all([
          groupsApi.getById(id),
          expensesApi.list(id),
        ]);
        if (active) {
          setGroup(groupData.group);
          setExpenses(expensesData.expenses);
        }
      } catch (err) {
        if (active) {
          setError(err.message);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }
    loadGroupData();
    return () => {
      active = false;
    };
  }, [id]);

  async function handleAddMember(e) {
    e.preventDefault();
    setMemberError('');
    setAdding(true);
    try {
      const data = await groupsApi.addMember(id, memberEmail);
      setGroup((prev) => ({ ...prev, members: data.members }));
      setMemberEmail('');
    } catch (err) {
      setMemberError(err.message);
    } finally {
      setAdding(false);
    }
  }

  async function handleSaveExpense(payload) {
    setActionError('');
    if (editingExpense) {
      const data = await expensesApi.update(id, editingExpense.id, payload);
      setExpenses((prev) =>
        prev.map((item) => (item.id === editingExpense.id ? data.expense : item))
      );
      setEditingExpense(null);
      return;
    }

    const data = await expensesApi.create(id, payload);
    setExpenses((prev) => [data.expense, ...prev]);
  }

  async function handleDeleteExpense(expenseId) {
    setActionError('');
    try {
      await expensesApi.remove(id, expenseId);
      setExpenses((prev) => prev.filter((item) => item.id !== expenseId));
      if (editingExpense?.id === expenseId) {
        setEditingExpense(null);
      }
    } catch (err) {
      setActionError(err.message);
    }
  }

  if (loading) {
    return <p className="muted">Loading group...</p>;
  }

  if (error) {
    return (
      <div className="card stack">
        <div className="alert-error">{error}</div>
        <Link to="/" className="btn btn-secondary">
          Back to groups
        </Link>
      </div>
    );
  }

  return (
    <div className="stack-lg">
      <div className="row-between">
        <div>
          <Link to="/" className="back-link">
            &larr; All groups
          </Link>
          <h1>{group.name}</h1>
          <p className="muted">Created by {group.created_by_name}</p>
        </div>
      </div>

      {actionError && <div className="alert-error">{actionError}</div>}

      <div className="dashboard-grid">
        <div className="stack-lg">
          <ExpenseForm
            members={group.members}
            currentUser={currentUser}
            initialExpense={editingExpense}
            onSubmit={handleSaveExpense}
            onCancelEdit={() => setEditingExpense(null)}
          />

          <section className="card">
            <h2>Members ({group.members.length})</h2>
            <ul className="member-list">
              {group.members.map((member) => (
                <li key={member.id} className="member-item">
                  <strong>{member.name}</strong>
                  <span className="muted small">{member.email}</span>
                </li>
              ))}
            </ul>

            <hr className="divider" />

            <h3>Add member</h3>
            {memberError && <div className="alert-error">{memberError}</div>}
            <form onSubmit={handleAddMember} className="inline-form">
              <input
                type="email"
                required
                value={memberEmail}
                onChange={(e) => setMemberEmail(e.target.value)}
                placeholder="friend@iitr.ac.in"
              />
              <button type="submit" className="btn btn-primary" disabled={adding}>
                {adding ? 'Adding...' : 'Add'}
              </button>
            </form>
          </section>
        </div>

        <div className="stack-lg">
          <ExpenseList
            expenses={expenses}
            onEdit={setEditingExpense}
            onDelete={handleDeleteExpense}
          />

          <section className="card">
            <h3>Settle-Up Plan</h3>
            <p className="muted small">
              Live balances and minimum-transfer Settle-Up plan will be added in Week 3.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}

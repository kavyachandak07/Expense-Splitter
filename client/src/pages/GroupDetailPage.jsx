import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import BalanceSummary from '../components/BalanceSummary';
import ExpenseForm from '../components/ExpenseForm';
import ExpenseList from '../components/ExpenseList';
import SettleUpCard from '../components/SettleUpCard';
import { expensesApi, groupsApi, settleUpApi } from '../services/api';
import { formatPaise } from '../utils/currency';

const EMPTY_SETTLE_UP = {
  balances: [],
  plan: [],
  directDebtCount: 0,
  simplifiedCount: 0,
  settlements: [],
};

export default function GroupDetailPage({ currentUser }) {
  const { id } = useParams();
  const [group, setGroup] = useState(null);
  const [expenses, setExpenses] = useState([]);
  const [settleUp, setSettleUp] = useState(EMPTY_SETTLE_UP);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [memberEmail, setMemberEmail] = useState('');
  const [adding, setAdding] = useState(false);
  const [memberError, setMemberError] = useState('');

  const [editingExpense, setEditingExpense] = useState(null);
  const [actionError, setActionError] = useState('');

  const refreshSettleUp = useCallback(async () => {
    const summary = await settleUpApi.getSummary(id);
    setSettleUp(summary);
  }, [id]);

  useEffect(() => {
    let active = true;
    async function loadGroupData() {
      setLoading(true);
      setError('');
      setEditingExpense(null);
      try {
        const [groupData, expensesData, settleData] = await Promise.all([
          groupsApi.getById(id),
          expensesApi.list(id),
          settleUpApi.getSummary(id),
        ]);
        if (active) {
          setGroup(groupData.group);
          setExpenses(expensesData.expenses);
          setSettleUp(settleData);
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
      await refreshSettleUp();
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
    } else {
      const data = await expensesApi.create(id, payload);
      setExpenses((prev) => [data.expense, ...prev]);
    }
    await refreshSettleUp();
  }

  async function handleDeleteExpense(expenseId) {
    setActionError('');
    try {
      await expensesApi.remove(id, expenseId);
      setExpenses((prev) => prev.filter((item) => item.id !== expenseId));
      if (editingExpense?.id === expenseId) {
        setEditingExpense(null);
      }
      await refreshSettleUp();
    } catch (err) {
      setActionError(err.message);
    }
  }

  async function handleRecordSettlement(payload) {
    setActionError('');
    try {
      await settleUpApi.recordSettlement(id, payload);
      await refreshSettleUp();
    } catch (err) {
      setActionError(err.message);
      throw err;
    }
  }

  async function handleDeleteSettlement(settlementId) {
    setActionError('');
    try {
      await settleUpApi.deleteSettlement(id, settlementId);
      await refreshSettleUp();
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

  const totalSpentPaise = expenses.reduce(
    (sum, item) => sum + Number(item.amount_paise || 0),
    0
  );
  const myBalance = settleUp.balances.find(
    (item) => item.userId === currentUser?.id
  );
  const myNetPaise = myBalance ? myBalance.netPaise : 0;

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

      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-label">Total spent</div>
          <div className="stat-value">{formatPaise(totalSpentPaise)}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Your balance</div>
          <div
            className={`stat-value ${
              myNetPaise > 0 ? 'status-ok' : myNetPaise < 0 ? 'status-warn' : ''
            }`}
          >
            {myNetPaise > 0
              ? `+${formatPaise(myNetPaise)}`
              : myNetPaise < 0
                ? `-${formatPaise(-myNetPaise)}`
                : 'Settled up'}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Pending transfers</div>
          <div className="stat-value">{settleUp.simplifiedCount}</div>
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
          <BalanceSummary balances={settleUp.balances} />

          <SettleUpCard
            members={group.members}
            plan={settleUp.plan}
            directDebtCount={settleUp.directDebtCount}
            simplifiedCount={settleUp.simplifiedCount}
            settlements={settleUp.settlements}
            onRecordSettlement={handleRecordSettlement}
            onDeleteSettlement={handleDeleteSettlement}
          />

          <ExpenseList
            expenses={expenses}
            onEdit={setEditingExpense}
            onDelete={handleDeleteExpense}
          />
        </div>
      </div>
    </div>
  );
}

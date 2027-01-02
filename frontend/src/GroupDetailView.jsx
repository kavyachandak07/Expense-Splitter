import { useEffect, useState } from 'react'
import {
  addGroupMember,
  deleteExpense,
  getBalances,
  getExpenses,
  getGroupMembers,
} from './api'
import ExpenseForm from './ExpenseForm'
import { formatPaise } from './money'

export default function GroupDetailView({
  group,
  user,
  token,
  onBack,
  onLogout,
  onUnauthorized,
}) {
  const [members, setMembers] = useState([])
  const [expenses, setExpenses] = useState([])
  const [balances, setBalances] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadCount, setReloadCount] = useState(0)

  const [memberEmail, setMemberEmail] = useState('')
  const [memberError, setMemberError] = useState('')
  const [memberNotice, setMemberNotice] = useState('')
  const [addingMember, setAddingMember] = useState(false)

  const [editingExpense, setEditingExpense] = useState(null)
  const [expenseError, setExpenseError] = useState('')
  const [deletingId, setDeletingId] = useState(null)
  const [formNonce, setFormNonce] = useState(0)

  useEffect(() => {
    let cancelled = false

    async function loadGroupData() {
      setLoading(true)
      setLoadError('')
      try {
        const [membersData, expensesData, balancesData] = await Promise.all([
          getGroupMembers(group.id, token),
          getExpenses(group.id, token),
          getBalances(group.id, token),
        ])
        if (cancelled) return
        setMembers(membersData)
        setExpenses(expensesData)
        setBalances(balancesData)
      } catch (err) {
        if (cancelled) return
        if (err.status === 401) {
          onUnauthorized()
          return
        }
        setLoadError(err.message || 'Could not load group details.')
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    loadGroupData()
    return () => {
      cancelled = true
    }
  }, [group.id, token, reloadCount, onUnauthorized])

  async function refreshExpensesAndBalances() {
    const [expensesData, balancesData] = await Promise.all([
      getExpenses(group.id, token),
      getBalances(group.id, token),
    ])
    setExpenses(expensesData)
    setBalances(balancesData)
  }

  async function refreshMembersAndBalances() {
    const [membersData, balancesData] = await Promise.all([
      getGroupMembers(group.id, token),
      getBalances(group.id, token),
    ])
    setMembers(membersData)
    setBalances(balancesData)
  }

  async function handleAddMember(e) {
    e.preventDefault()
    if (addingMember) return

    const trimmedEmail = memberEmail.trim().toLowerCase()
    if (!trimmedEmail) {
      setMemberError('Enter a member email address.')
      return
    }

    setMemberError('')
    setMemberNotice('')
    setAddingMember(true)
    try {
      const added = await addGroupMember(group.id, trimmedEmail, token)
      await refreshMembersAndBalances()
      setMemberEmail('')
      setMemberNotice(`Added ${added.name} (${added.email}).`)
    } catch (err) {
      if (err.status === 401) {
        onUnauthorized()
        return
      }
      setMemberError(err.message || 'Could not add member.')
    } finally {
      setAddingMember(false)
    }
  }

  async function handleExpenseSaved() {
    setExpenseError('')
    setEditingExpense(null)
    setFormNonce((n) => n + 1)
    try {
      await refreshExpensesAndBalances()
    } catch (err) {
      if (err.status === 401) {
        onUnauthorized()
        return
      }
      setExpenseError(
        err.message || 'Expense saved, but failed to refresh the list.',
      )
    }
  }

  async function handleDeleteExpense(expense) {
    if (deletingId !== null) return
    if (!window.confirm(`Delete "${expense.description}"?`)) return

    setExpenseError('')
    setDeletingId(expense.id)
    try {
      await deleteExpense(group.id, expense.id, token)
      if (editingExpense?.id === expense.id) {
        setEditingExpense(null)
      }
      await refreshExpensesAndBalances()
    } catch (err) {
      if (err.status === 401) {
        onUnauthorized()
        return
      }
      setExpenseError(err.message || 'Could not delete expense.')
    } finally {
      setDeletingId(null)
    }
  }

  const memberNameById = new Map(members.map((m) => [m.id, m.name]))
  const getMemberName = (id) => memberNameById.get(id) ?? `User #${id}`
  const formKey = editingExpense
    ? `edit-${editingExpense.id}`
    : `new-${formNonce}`

  return (
    <div className="stack-lg">
      <section className="card row-between wrap">
        <div className="stack-xs">
          <button type="button" className="link-btn" onClick={onBack}>
            ← Back to Groups
          </button>
          <h2 className="group-title">{group.name}</h2>
        </div>
        <button type="button" className="secondary-btn" onClick={onLogout}>
          Log Out
        </button>
      </section>

      {loading ? (
        <section className="card">
          <p className="muted">Loading group details...</p>
        </section>
      ) : loadError ? (
        <section className="card stack">
          <p className="error" role="alert">
            {loadError}
          </p>
          <div className="row-actions">
            <button
              type="button"
              className="primary-btn"
              onClick={() => setReloadCount((c) => c + 1)}
            >
              Retry
            </button>
            <button type="button" className="secondary-btn" onClick={onBack}>
              Back
            </button>
          </div>
        </section>
      ) : (
        <>
          <section className="card stack">
            <h2>Live Balances</h2>
            {balances.length === 0 ? (
              <p className="muted">No balances yet.</p>
            ) : (
              <ul className="plain-list">
                {balances.map((item) => {
                  const net = item.net_balance_paise
                  const statusClass =
                    net > 0
                      ? 'balance-pos'
                      : net < 0
                        ? 'balance-neg'
                        : 'balance-zero'
                  const label =
                    net > 0
                      ? `Gets back ${formatPaise(net)}`
                      : net < 0
                        ? `Owes ${formatPaise(Math.abs(net))}`
                        : 'Settled up'

                  return (
                    <li key={item.user_id} className="balance-row">
                      <div>
                        <p className="item-title">{item.name}</p>
                        <p className="hint">
                          Paid {formatPaise(item.total_paid_paise)} · Owed{' '}
                          {formatPaise(item.total_owed_paise)}
                        </p>
                      </div>
                      <span className={`balance-badge ${statusClass}`}>
                        {label}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <section className="card stack">
            <h2>Members ({members.length})</h2>
            <ul className="plain-list">
              {members.map((member) => (
                <li key={member.id} className="member-row">
                  <span className="item-title">{member.name}</span>
                  <span className="muted">{member.email}</span>
                </li>
              ))}
            </ul>

            {memberNotice ? (
              <p className="notice" role="status">
                {memberNotice}
              </p>
            ) : null}
            {memberError ? (
              <p className="error" role="alert">
                {memberError}
              </p>
            ) : null}

            <form onSubmit={handleAddMember} className="inline-form">
              <input
                type="email"
                aria-label="Member email"
                placeholder="friend@iitr.ac.in"
                value={memberEmail}
                onChange={(e) => {
                  setMemberEmail(e.target.value)
                  if (memberError) setMemberError('')
                  if (memberNotice) setMemberNotice('')
                }}
                disabled={addingMember}
                required
              />
              <button
                type="submit"
                className="primary-btn"
                disabled={addingMember}
              >
                {addingMember ? 'Adding...' : 'Add Member'}
              </button>
            </form>
          </section>

          {members.length > 0 ? (
            <ExpenseForm
              key={formKey}
              groupId={group.id}
              token={token}
              members={members}
              currentUserId={user.id}
              editingExpense={editingExpense}
              onSaved={handleExpenseSaved}
              onCancelEdit={() => setEditingExpense(null)}
              onUnauthorized={onUnauthorized}
            />
          ) : null}

          <section className="card stack">
            <h2>Expense History</h2>
            {expenseError ? (
              <p className="error" role="alert">
                {expenseError}
              </p>
            ) : null}

            {expenses.length === 0 ? (
              <p className="muted">No expenses yet.</p>
            ) : (
              <ul className="plain-list">
                {expenses.map((expense) => {
                  const dateLabel = new Date(
                    expense.created_at,
                  ).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })
                  return (
                    <li key={expense.id} className="expense-item stack-sm">
                      <div className="row-between wrap">
                        <div>
                          <p className="item-title">{expense.description}</p>
                          <p className="hint">
                            Paid by {getMemberName(expense.paid_by)} ·{' '}
                            {expense.split_type} · {dateLabel}
                          </p>
                        </div>
                        <span className="expense-amount">
                          {formatPaise(expense.amount_paise)}
                        </span>
                      </div>

                      <div className="chip-list">
                        {expense.splits.map((split) => (
                          <span key={split.user_id} className="chip">
                            {getMemberName(split.user_id)}:{' '}
                            {formatPaise(split.amount_paise)}
                          </span>
                        ))}
                      </div>

                      <div className="row-actions">
                        <button
                          type="button"
                          className="secondary-btn btn-sm"
                          disabled={deletingId === expense.id}
                          onClick={() => {
                            setExpenseError('')
                            setEditingExpense(expense)
                          }}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="danger-btn btn-sm"
                          disabled={deletingId === expense.id}
                          onClick={() => handleDeleteExpense(expense)}
                        >
                          {deletingId === expense.id ? 'Deleting...' : 'Delete'}
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  )
}

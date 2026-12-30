import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import {
  getGroupById,
  addGroupMember,
  removeGroupMember,
} from '../services/groupService'
import {
  getExpenses,
  createExpense,
  updateExpense,
  deleteExpense,
} from '../services/expenseService'
import {
  getGroupBalances,
  getSettlementPlan,
  recordSettlement,
} from '../services/balanceSettlementService'

const SPLIT_TYPE_OPTIONS = [
  { value: 'equal', label: 'Equal' },
  { value: 'exact', label: 'Exact amounts' },
  { value: 'percentage', label: 'Percentage' },
]

function GroupDetails() {
  const { groupId } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const expenseSectionRef = useRef(null)
  const [splitMenuOpen, setSplitMenuOpen] = useState(false)
  const splitMenuRef = useRef(null)

  const [group, setGroup] = useState(null)
  const [members, setMembers] = useState([])
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [adding, setAdding] = useState(false)
  const [expenses, setExpenses] = useState([])
  const [expensesLoading, setExpensesLoading] = useState(true)
  const [expensesError, setExpensesError] = useState('')
  const [showExpenseForm, setShowExpenseForm] = useState(false)
  const [expenseDescription, setExpenseDescription] = useState('')
  const [expenseAmount, setExpenseAmount] = useState('')
  const [expenseSplitType, setExpenseSplitType] = useState('equal')
  const [expensePayers, setExpensePayers] = useState([])
  const [expenseSplits, setExpenseSplits] = useState([])
  const [creatingExpense, setCreatingExpense] = useState(false)
  const [editingExpenseId, setEditingExpenseId] = useState(null)
  const [updatingExpense, setUpdatingExpense] = useState(false)
  const [deletingExpenseId, setDeletingExpenseId] = useState(null)
  const [balances, setBalances] = useState([])
  const [balancesLoading, setBalancesLoading] = useState(true)
  const [balancesError, setBalancesError] = useState('')

  const [settlementPlan, setSettlementPlan] = useState([])
  const [settlementLoading, setSettlementLoading] = useState(true)
  const [settlementError, setSettlementError] = useState('')

  const [recordingSettlement, setRecordingSettlement] = useState(null)
  const [settlementSuccess, setSettlementSuccess] = useState('')

useEffect(() => {
  const loadGroup = async () => {
    try {
      setError('')
      const response = await getGroupById(groupId)
      setGroup(response.group)
      setMembers(response.members)
      setExpensePayers([
        { userId: user.id, amountPaid: '' },
      ])

      setExpenseSplits(
        response.members.map((member) => ({
          userId: member.id,
          amountOwed: '',
          percentage: '',
        }))
      )
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to fetch group details.')
    } finally {
      setLoading(false)
    }
  }

  loadGroup()
}, [groupId, user?.id])

useEffect(() => {
  const loadExpenses = async () => {
    try {
      setExpensesError('')
      const response = await getExpenses(groupId)
      setExpenses(response.expenses)
    } catch (err) {
      setExpensesError(
        err.response?.data?.message || 'Unable to fetch expenses.'
      )
    } finally {
      setExpensesLoading(false)
    }
  }

  loadExpenses()
}, [groupId])

useEffect(() => {
  const loadBalanceData = async () => {
    try {
      setBalancesError('')
      setSettlementError('')

      const [balanceResponse, settlementResponse] = await Promise.all([
        getGroupBalances(groupId),
        getSettlementPlan(groupId),
      ])

      setBalances(balanceResponse.balances)
      setSettlementPlan(settlementResponse.settlementPlan)
    } catch (err) {
      const message =
        err.response?.data?.message ||
        'Unable to fetch balance and settlement information.'

      setBalancesError(message)
      setSettlementError(message)
    } finally {
      setBalancesLoading(false)
      setSettlementLoading(false)
    }
  }

  loadBalanceData()
}, [groupId])

useEffect(() => {
  if (!splitMenuOpen) return

  const handleClickOutside = (event) => {
    if (splitMenuRef.current && !splitMenuRef.current.contains(event.target)) {
      setSplitMenuOpen(false)
    }
  }

  const handleKeyDown = (event) => {
    if (event.key === 'Escape') {
      setSplitMenuOpen(false)
    }
  }

  document.addEventListener('mousedown', handleClickOutside)
  document.addEventListener('keydown', handleKeyDown)

  return () => {
    document.removeEventListener('mousedown', handleClickOutside)
    document.removeEventListener('keydown', handleKeyDown)
  }
}, [splitMenuOpen])

const refreshBalanceData = async () => {
  setBalancesError('')
  setSettlementError('')

  const [balanceResponse, settlementResponse] = await Promise.all([
    getGroupBalances(groupId),
    getSettlementPlan(groupId),
  ])

  setBalances(balanceResponse.balances)
  setSettlementPlan(settlementResponse.settlementPlan)
}

const handleRecordSettlement = async (paidBy, paidTo, amount, receiverName) => {
  const amountInRupees = (amount / 100).toFixed(2)

  if (
    !window.confirm(
      `Confirm that you paid ₹${amountInRupees} to ${receiverName}?`
    )
  ) {
    return
  }

  try {
    setRecordingSettlement(`${paidBy}-${paidTo}`)
    setSettlementError('')
    setSettlementSuccess('')

    await recordSettlement(groupId, {
      paidBy,
      paidTo,
      amount,
    })

    await refreshBalanceData()
    setSettlementSuccess('Settlement recorded successfully.')
  } catch (err) {
    setSettlementError(
      err.response?.data?.message || 'Unable to record settlement.'
    )
  } finally {
    setRecordingSettlement(null)
  }
}

  const isCreator = group?.created_by === user?.id
  const syncMemberFormState = (updatedMembers) => {
    const memberIds = new Set(updatedMembers.map((member) => member.id))

    setExpenseSplits((current) =>
      updatedMembers.map((member) => {
        const existing = current.find((item) => item.userId === member.id)
        return existing || {
          userId: member.id,
          amountOwed: '',
          percentage: '',
        }
      })
    )

    setExpensePayers((current) =>
      current.filter((payer) => memberIds.has(payer.userId))
    )
  }

  const handleAddMember = async (event) => {
    event.preventDefault()

    try {
      setAdding(true)
      setError('')
      setSuccess('')

      await addGroupMember(groupId, email.trim())

      setEmail('')
      setSuccess('Member added successfully.')
      const response = await getGroupById(groupId)
      setGroup(response.group)
      setMembers(response.members)
      syncMemberFormState(response.members)
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to add member.')
    } finally {
      setAdding(false)
    }
  }

  const handleRemoveMember = async (userId) => {
    if (!window.confirm('Are you sure you want to remove this member?')) {
      return
    }

    try {
      setError('')
      setSuccess('')

      await removeGroupMember(groupId, userId)

      setSuccess('Member removed successfully.')
      const response = await getGroupById(groupId)
      setGroup(response.group)
      setMembers(response.members)
      syncMemberFormState(response.members)
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to remove member.')
    }
  }

  const handleTogglePayer = (userId) => {
    setExpensePayers((current) => {
      const isSelected = current.some((payer) => payer.userId === userId)

      if (isSelected) {
        return current.filter((payer) => payer.userId !== userId)
      }

      return [...current, { userId, amountPaid: '' }]
    })
  }

  const handlePayerAmountChange = (userId, amountPaid) => {
    setExpensePayers((current) =>
      current.map((payer) =>
        payer.userId === userId ? { ...payer, amountPaid } : payer
      )
    )
  }

  const resetExpenseForm = () => {
    setEditingExpenseId(null)
    setExpenseDescription('')
    setExpenseAmount('')
    setExpenseSplitType('equal')
    setExpensePayers([{ userId: user.id, amountPaid: '' }])
    setExpenseSplits(members.map((member) => ({
      userId: member.id,
      amountOwed: '',
      percentage: '',
    })))
    setExpensesError('')
  }

  const handleCreateExpense = async (event) => {
  event.preventDefault()

  try {
    if (editingExpenseId !== null) {
      setUpdatingExpense(true)
    } else {
      setCreatingExpense(true)
    }
    setExpensesError('')

    const amountPattern = /^\d+(\.\d{1,2})?$/

    if (!expenseAmount || !amountPattern.test(expenseAmount)) {
      setExpensesError('Enter a valid amount with at most two decimal places.')
      return
    }

    const totalAmount = Math.round(Number(expenseAmount) * 100)

    if (!Number.isSafeInteger(totalAmount) || totalAmount <= 0) {
      setExpensesError('Expense amount must be greater than zero.')
      return
    }

    if (expensePayers.length === 0) {
      setExpensesError('Select at least one payer.')
      return
    }

    if (expensePayers.some((payer) => !amountPattern.test(payer.amountPaid.trim()))) {
      setExpensesError('Enter a valid payer amount with at most two decimal places.')
      return
    }

    const payers = expensePayers.map((payer) => ({
      userId: Number(payer.userId),
      amountPaid: Math.round(Number(payer.amountPaid) * 100),
    }))

    if (
      payers.some(
        (payer) =>
          !Number.isSafeInteger(payer.amountPaid) ||
          payer.amountPaid <= 0
      )
    ) {
      setExpensesError('Enter a valid amount paid by each payer.')
      return
    }

    if (payers.reduce((sum, payer) => sum + payer.amountPaid, 0) !== totalAmount) {
      setExpensesError('The total paid by all payers must equal the expense amount.')
      return
    }

    if (
      expenseSplitType === 'exact' &&
      expenseSplits.some((split) => !amountPattern.test(split.amountOwed.trim()))
    ) {
      setExpensesError('Enter valid exact split amounts with at most two decimal places.')
      return
    }

    const splits = expenseSplits.map((split) => {
      const userId = Number(split.userId)

      if (expenseSplitType === 'exact') {
        return {
          userId,
          amountOwed: Math.round(Number(split.amountOwed) * 100),
        }
      }

      if (expenseSplitType === 'percentage') {
        return {
          userId,
          percentage: Number(split.percentage),
        }
      }

      return { userId }
    })

    const expenseData = {
      description: expenseDescription.trim(),
      totalAmount,
      splitType: expenseSplitType,
      payers,
      splits,
    }

    if (editingExpenseId !== null) {
      await updateExpense(groupId, editingExpenseId, expenseData)
    } else {
      await createExpense(groupId, expenseData)
    }

    resetExpenseForm()

    const [response] = await Promise.all([
      getExpenses(groupId),
      refreshBalanceData(),
    ])
    setExpenses(response.expenses)
    setEditingExpenseId(null)
    setShowExpenseForm(false)
  } catch (err) {
    setExpensesError(
      err.response?.data?.message || 'Unable to create expense.'
    )
  } finally {
    setCreatingExpense(false)
    setUpdatingExpense(false)
  }
}

const handleDeleteExpense = async (expenseId) => {
  if (!window.confirm('Are you sure you want to delete this expense?')) {
    return
  }

  try {
    setDeletingExpenseId(expenseId)
    setExpensesError('')

    await deleteExpense(groupId, expenseId)

    const [response] = await Promise.all([
      getExpenses(groupId),
      refreshBalanceData(),
    ])
    setExpenses(response.expenses)
  } catch (err) {
    setExpensesError(
      err.response?.data?.message || 'Unable to delete expense.'
    )
  } finally {
    setDeletingExpenseId(null)
  }
}

const handleEditExpense = (expense) => {
  setEditingExpenseId(expense.id)
  setExpenseDescription(expense.description)
  setExpenseSplitType(expense.splitType)
  setExpenseAmount((expense.totalAmount / 100).toFixed(2))

  setExpensePayers(
    expense.payers.map((payer) => ({
      userId: payer.userId,
      amountPaid: (payer.amountPaid / 100).toFixed(2),
    }))
  )

  setExpenseSplits(expense.splits.map((split) => ({
    userId: split.userId,
    amountOwed: (split.amountOwed / 100).toFixed(2),
    percentage: split.percentage == null ? '' : String(split.percentage),
  })))

  setExpensesError('')
  setShowExpenseForm(true)
  expenseSectionRef.current?.scrollIntoView({
    behavior: 'smooth',
    block: 'start',
  })
}

if (loading) {
    return (
      <div className="group-details-page">
        <main className="dashboard-content">
          <div className="groups-section">
            <p>Loading group details...</p>
          </div>
        </main>
      </div>
    )
  }

  if (!group) {
    return (
      <div className="dashboard-content">
        <p className="error-message">{error || 'Group not found.'}</p>
        <button onClick={() => navigate('/dashboard')}>
          Back to Dashboard
        </button>
      </div>
    )
  }

  return (
    <div className="group-details-page">
      <header className="group-details-header">
        <div className="group-details-brand">
          <div className="dashboard-brand-icon">E</div>
          <div>
            <h1>{group.name}</h1>
            <p>Group #{group.id}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => navigate('/dashboard')}
        >
          ← Back to Dashboard
        </button>
      </header>

      <main className="dashboard-content">

        <section
          ref={expenseSectionRef}
          className="create-group-section expense-section"
        >
          <h2>{editingExpenseId !== null ? 'Edit Expense' : 'Add an Expense'}</h2>

          {!showExpenseForm ? (
            <button onClick={() => setShowExpenseForm(true)}>
              Add Expense
            </button>
          ) : (
            <form className="expense-form" onSubmit={handleCreateExpense}>
              <input
                type="text"
                value={expenseDescription}
                onChange={(event) => setExpenseDescription(event.target.value)}
                placeholder="Expense description"
                maxLength={255}
                required
              />

              <input
                type="text"
                inputMode="decimal"
                value={expenseAmount}
                onChange={(event) => setExpenseAmount(event.target.value)}
                placeholder="Total amount (₹)"
                required
              />

              <div className="split-type-field">
                <span className="split-type-label" id="split-type-label">
                  Split type
                </span>
                <div className="custom-select" ref={splitMenuRef}>
                  <button
                    type="button"
                    className={`custom-select-trigger${splitMenuOpen ? ' is-open' : ''}`}
                    aria-haspopup="listbox"
                    aria-expanded={splitMenuOpen}
                    aria-labelledby="split-type-label"
                    onClick={() => setSplitMenuOpen((open) => !open)}
                  >
                    <span>
                      {SPLIT_TYPE_OPTIONS.find((opt) => opt.value === expenseSplitType)?.label}
                    </span>
                    <svg
                      className="custom-select-chevron"
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <polyline points="6 9 12 15 18 9" />
                    </svg>
                  </button>

                  {splitMenuOpen && (
                    <ul className="custom-select-menu" role="listbox" aria-labelledby="split-type-label">
                      {SPLIT_TYPE_OPTIONS.map((option) => {
                        const isSelected = option.value === expenseSplitType

                        return (
                          <li key={option.value} role="option" aria-selected={isSelected}>
                            <button
                              type="button"
                              className={`custom-select-option${isSelected ? ' is-selected' : ''}`}
                              onClick={() => {
                                setExpenseSplitType(option.value)
                                setSplitMenuOpen(false)
                              }}
                            >
                              <span>{option.label}</span>
                              {isSelected && <span className="custom-select-check">✓</span>}
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>
              </div>
              {expenseSplitType !== 'equal' && (
                <fieldset>
                  <legend>
                    {expenseSplitType === 'exact' ? 'Amount owed' : 'Percentage owed'}
                  </legend>

                  {members.map((member) => {
                    const split = expenseSplits.find(
                      (item) => item.userId === member.id
                    )
                    const field = expenseSplitType === 'exact' ? 'amountOwed' : 'percentage'

                    return (
                      <label key={member.id}>
                        {member.name}
                        <input
                          type="text"
                          inputMode="decimal"
                          value={split?.[field] ?? ''}
                          onChange={(event) => {
                            const value = event.target.value
                            setExpenseSplits((current) =>
                              current.map((item) =>
                                item.userId === member.id
                                  ? { ...item, [field]: value }
                                  : item
                              )
                            )
                          }}
                          placeholder={field === 'amountOwed' ? 'Amount (₹)' : 'Percentage (%)'}
                          required
                        />
                      </label>
                    )
                  })}
                </fieldset>
              )}

              <fieldset>
                <legend>Who paid?</legend>

                {members.map((member) => {
                  const payer = expensePayers.find(
                    (item) => item.userId === member.id
                  )

                  return (
                    <div key={member.id}>
                      <label>
                        <input
                          type="checkbox"
                          checked={Boolean(payer)}
                          onChange={() => handleTogglePayer(member.id)}
                        />
                        {member.name}
                      </label>

                      {payer && (
                        <input
                          type="text"
                          inputMode="decimal"
                          value={payer.amountPaid}
                          onChange={(event) =>
                            handlePayerAmountChange(member.id, event.target.value)
                          }
                          placeholder="Amount paid (₹)"
                          required
                        />
                      )}
                    </div>
                  )
                })}
              </fieldset>

              {expensesError && <p className="error-message">{expensesError}</p>}

              <div className="expense-form-actions">
                <button type="submit" disabled={creatingExpense || updatingExpense}>
                  {updatingExpense
                    ? 'Saving Changes...'
                    : editingExpenseId !== null
                      ? 'Save Changes'
                      : 'Save Expense'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    resetExpenseForm()
                    setShowExpenseForm(false)
                  }}
                  disabled={creatingExpense || updatingExpense}
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </section>

        <section className="groups-section">
          <h2>Group Information</h2>
          <p>Created by: {group.creator_name}</p>
          <p>Members: {members.length}</p>
        </section>

        {isCreator && (
          <section className="create-group-section">
            <h2>Add a Member</h2>

            <form onSubmit={handleAddMember}>
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="Enter member's email"
                required
              />

              <button type="submit" disabled={adding}>
                {adding ? 'Adding...' : 'Add Member'}
              </button>
            </form>

            {error && <p className="error-message">{error}</p>}
            {success && <p className="success-message">{success}</p>}
          </section>
        )}

        <section className="groups-section">
          <h2>Group Members</h2>

          <div className="groups-list">
            {members.map((member) => (
              <div className="group-card" key={member.id}>
                <h3>{member.name}</h3>
                <p>{member.email}</p>

                {member.id === group.created_by && (
                  <p>Group Creator</p>
                )}

                {isCreator && member.id !== group.created_by && (
                  <button
                    className="btn-danger"
                    onClick={() => handleRemoveMember(member.id)}
                  >
                    Remove Member
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
        <section className="groups-section">
          <h2>Group Expenses</h2>

          {expensesLoading ? (
            <p>Loading expenses...</p>
          ) : !showExpenseForm && expensesError ? (
            <p className="error-message">{expensesError}</p>
          ) : expenses.length === 0 ? (
            <p>No expenses have been added to this group yet.</p>
          ) : (
            <div className="groups-list">
              {expenses.map((expense) => (
                <div className="group-card" key={expense.id}>
                  <h3>{expense.description}</h3>

                  <p>
                    Amount: ₹{(expense.totalAmount / 100).toFixed(2)}
                  </p>

                  <p className="expense-split-row">
                    Split Type:{' '}
                    <span className="split-type-badge">
                      {expense.splitType}
                    </span>
                  </p>

                  <p>
                    Paid by:{' '}
                    {expense.payers
                      .map((payer) => payer.name)
                      .join(', ')}
                  </p>

                  <p>
                    Participants: {expense.splits.length}
                  </p>
                  <div className="expense-card-actions">
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => handleEditExpense(expense)}
                      disabled={deletingExpenseId === expense.id}
                    >
                      Edit Expense
                    </button>
                    <button
                      type="button"
                      className="btn-danger"
                      onClick={() => handleDeleteExpense(expense.id)}
                      disabled={deletingExpenseId === expense.id}
                    >
                      {deletingExpenseId === expense.id ? 'Deleting...' : 'Delete Expense'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="groups-section">
          <h2>Group Balances</h2>

          {balancesLoading ? (
            <p>Loading balances...</p>
          ) : balancesError ? (
            <p className="error-message">{balancesError}</p>
          ) : balances.length === 0 ? (
            <p>No balance information available.</p>
          ) : (
            <div className="groups-list">
              {balances.map((balance) => (
                <div className="group-card" key={balance.userId}>
                  <h3>{balance.name}</h3>

                  <p>
                    Total Paid: ₹{(balance.totalPaid / 100).toFixed(2)}
                  </p>

                  <p>
                    Total Owed: ₹{(balance.totalOwed / 100).toFixed(2)}
                  </p>

                  <p className="balance-net">
                    Net Balance:{' '}
                    <strong
                      className={
                        balance.netBalance > 0
                          ? 'balance-positive'
                          : balance.netBalance < 0
                            ? 'balance-negative'
                            : 'balance-settled'
                      }
                    >
                      {balance.netBalance > 0
                        ? `Gets back ₹${(balance.netBalance / 100).toFixed(2)}`
                        : balance.netBalance < 0
                          ? `Owes ₹${(Math.abs(balance.netBalance) / 100).toFixed(2)}`
                          : 'Settled'}
                    </strong>
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="groups-section">
          <h2>Settlement Plan</h2>

          {settlementSuccess && (
            <p className="success-message">{settlementSuccess}</p>
          )}

          {settlementLoading ? (
            <p>Loading settlement plan...</p>
          ) : settlementError ? (
            <p className="error-message">{settlementError}</p>
          ) : settlementPlan.length === 0 ? (
            <p>All balances are settled. No payments required.</p>
          ) : (
            <div className="groups-list">
              {settlementPlan.map((settlement, index) => {
                const isCurrentUserPayer = user.id === settlement.paidBy
                const settlementKey = `${settlement.paidBy}-${settlement.paidTo}`

                return (
                  <div className="group-card" key={index}>
                    <h3>
                      {settlement.payerName} → {settlement.receiverName}
                    </h3>

                    <p>
                      Amount: ₹{(settlement.amount / 100).toFixed(2)}
                    </p>

                    {isCurrentUserPayer ? (
                      <button
                        type="button"
                        onClick={() =>
                          handleRecordSettlement(
                            settlement.paidBy,
                            settlement.paidTo,
                            settlement.amount,
                            settlement.receiverName
                          )
                        }
                        disabled={recordingSettlement !== null}
                      >
                        {recordingSettlement === settlementKey
                          ? 'Recording...'
                          : 'Mark as Paid'}
                      </button>
                    ) : (
                      <p>Waiting for {settlement.payerName} to make this payment.</p>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </section>

      </main>
    </div>
  )
}

export default GroupDetails
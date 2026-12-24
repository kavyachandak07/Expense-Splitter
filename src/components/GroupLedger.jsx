import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabaseClient'
import {
  applySettlementsToBalances,
  calculateSplits,
  computeBalances,
  computeSettlements,
  formatINR,
  toPaise,
} from '../utils/splits'

function formatDate(value) {
  if (!value) return ''
  return new Date(value).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function normalizeSplitType(value) {
  const normalized = String(value ?? 'equal').trim().toLowerCase()
  if (normalized === 'percent') return 'percentage'
  if (normalized === 'equal' || normalized === 'exact' || normalized === 'percentage') {
    return normalized
  }
  return 'equal'
}

function normalizeExpenseSplits(expenseRows) {
  return (expenseRows ?? []).map((expense) => ({
    ...expense,
    split_type: normalizeSplitType(expense.split_type),
    splits: (expense.splits ?? []).map((split) => ({
      ...split,
      share_paise:
        typeof split.share_paise === 'number'
          ? split.share_paise
          : (split.owed_paise ?? 0),
    })),
  }))
}

export default function GroupLedger({ group, currentUser, onBack, friendlyError }) {
  const [members, setMembers] = useState([])
  const [expenses, setExpenses] = useState([])
  const [settlements, setSettlements] = useState([])
  const [recordingKey, setRecordingKey] = useState('')
  const [confirmModal, setConfirmModal] = useState(null)
const [confirming, setConfirming] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // Add member state
  const [memberEmail, setMemberEmail] = useState('')
  const [memberStatus, setMemberStatus] = useState('')
  const [addingMember, setAddingMember] = useState(false)

  // Expense form state
  const [editingId, setEditingId] = useState(null)
  const [description, setDescription] = useState('')
  const [amount, setAmount] = useState('')
  const [paidBy, setPaidBy] = useState(currentUser.id)
  const [splitType, setSplitType] = useState('equal')
  const [splitValues, setSplitValues] = useState({})
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  async function loadLedger() {
    setError('')
    try {
      const { data: memberRows, error: memberError } = await supabase
        .from('group_members')
        .select('user_id')
        .eq('group_id', group.id)

      if (memberError) throw memberError

      const memberIds = Array.from(
        new Set([currentUser.id, ...(memberRows ?? []).map((r) => r.user_id).filter(Boolean)]),
      )

      const { data: userRows, error: usersError } = await supabase
        .from('users')
        .select('id, name, email')
        .in('id', memberIds)

      if (usersError) throw usersError

      const map = new Map()
      map.set(currentUser.id, currentUser)
      for (const u of userRows ?? []) {
        map.set(u.id, u)
      }
      const nextMembers = Array.from(map.values())

      setMembers(nextMembers)
      setPaidBy((prev) => (map.has(prev) ? prev : currentUser.id))

      let expenseRows = null
      const primaryQuery = await supabase
        .from('expenses')
        .select(
          'id, group_id, paid_by, description, amount_paise, split_type, created_at, splits(id, user_id, share_paise, owed_paise, percentage)',
        )
        .eq('group_id', group.id)
        .order('created_at', { ascending: false })

      if (primaryQuery.error) {
        const fallbackQuery = await supabase
          .from('expenses')
          .select(
            'id, group_id, paid_by, description, amount_paise, split_type, created_at, splits(id, user_id, owed_paise)',
          )
          .eq('group_id', group.id)
          .order('created_at', { ascending: false })

        if (fallbackQuery.error) {
          console.error('expenses load failed:', primaryQuery.error, fallbackQuery.error)
          throw fallbackQuery.error
        }
        expenseRows = fallbackQuery.data
      } else {
        expenseRows = primaryQuery.data
      }

      setExpenses(normalizeExpenseSplits(expenseRows))

      const { data: settlementRows, error: settlementError } = await supabase
        .from('settlements')
        .select('id, group_id, from_user, to_user, amount_paise, note, created_at')
        .eq('group_id', group.id)
        .order('created_at', { ascending: false })

      if (settlementError) {
        console.error('settlements load failed:', settlementError)
        throw settlementError
      }
      setSettlements(settlementRows ?? [])
    } catch (loadError) {
      setError(friendlyError(loadError))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    setLoading(true)
    loadLedger()
  }, [group.id])

  const memberById = useMemo(() => {
    const map = {}
    for (const m of members) map[m.id] = m
    return map
  }, [members])

  const expenseBalances = useMemo(() => computeBalances(members, expenses), [members, expenses])
  const balances = useMemo(
    () => applySettlementsToBalances(members, expenseBalances, settlements),
    [members, expenseBalances, settlements],
  )
  const settlementsPlan = useMemo(
    () => computeSettlements(members, balances),
    [members, balances],
  )

  const totalCheck = useMemo(
    () => Object.values(balances).reduce((acc, v) => acc + v, 0),
    [balances],
  )

  async function handleRecordSettlement(transfer) {
    const key = `${transfer.from}->${transfer.to}`
    setRecordingKey(key)
    setError('')
    try {
      const { error: insertError } = await supabase.from('settlements').insert({
        group_id: group.id,
        from_user: transfer.from,
        to_user: transfer.to,
        amount_paise: transfer.amountPaise,
        note: 'Settled in app',
      })
      if (insertError) throw insertError
      await loadLedger()
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setRecordingKey('')
    }
  }

  

  function resetForm() {
    setEditingId(null)
    setDescription('')
    setAmount('')
    setPaidBy(currentUser.id)
    setSplitType('equal')
    setSplitValues({})
    setFormError('')
  }

  function startEdit(expense) {
    const normalizedType = normalizeSplitType(expense.split_type)
    setEditingId(expense.id)
    setDescription(expense.description)
    setAmount((expense.amount_paise / 100).toFixed(2))
    setPaidBy(expense.paid_by)
    setSplitType(normalizedType)

    const nextValues = {}
    for (const split of expense.splits ?? []) {
      const sharePaise =
        typeof split.share_paise === 'number'
          ? split.share_paise
          : (split.owed_paise ?? 0)
      if (normalizedType === 'exact') {
        nextValues[split.user_id] = (sharePaise / 100).toFixed(2)
      } else if (normalizedType === 'percentage') {
        nextValues[split.user_id] = split.percentage != null ? String(split.percentage) : ''
      }
    }
    setSplitValues(nextValues)
    setFormError('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function handleAddMember(event) {
    event.preventDefault()
    const email = memberEmail.trim().toLowerCase()
    if (!email) return
    setAddingMember(true)
    setMemberStatus('')
    setError('')
    try {
      const { data: foundUser, error: userError } = await supabase
        .from('users')
        .select('id, name, email')
        .eq('email', email)
        .maybeSingle()

      if (userError) throw userError
      if (!foundUser) {
        setMemberStatus('No account found with that email. Ask them to sign up first.')
        return
      }

      const { error: insertError } = await supabase.from('group_members').insert({
        group_id: group.id,
        user_id: foundUser.id,
      })

      if (insertError) {
        if (
          insertError.code === '23505' ||
          insertError.status === 409 ||
          /duplicate|conflict/i.test(insertError.message ?? '')
        ) {
          setMemberEmail('')
          setMemberStatus(`${foundUser.name} is already in this group.`)
          await loadLedger()
          return
        }
        throw insertError
      }

      setMemberEmail('')
      setMemberStatus(`Added ${foundUser.name} to the group.`)
      await loadLedger()
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setAddingMember(false)
    }
  }

  async function insertSplitsWithFallback(expenseId, splitRows) {
    const withShareCols = splitRows.map((row) => ({
      expense_id: expenseId,
      user_id: row.user_id,
      share_paise: row.share_paise,
      owed_paise: row.share_paise,
      percentage: row.percentage ?? null,
    }))

    const firstAttempt = await supabase.from('splits').insert(withShareCols)
    if (!firstAttempt.error) return

    // Fallback for schemas that only have owed_paise
    const fallbackRows = splitRows.map((row) => ({
      expense_id: expenseId,
      user_id: row.user_id,
      owed_paise: row.share_paise,
    }))
    const secondAttempt = await supabase.from('splits').insert(fallbackRows)
    if (secondAttempt.error) {
      console.error('splits insert failed:', firstAttempt.error, secondAttempt.error)
      throw secondAttempt.error
    }
  }

  async function handleSubmitExpense(event) {
    event.preventDefault()
    setFormError('')
    const trimmed = description.trim()
    if (trimmed.length < 2) {
      setFormError('Enter a short description (e.g., Maggi night or Auto fare).')
      return
    }

    const totalPaise = toPaise(amount)
    const normalizedSplitType = normalizeSplitType(splitType)

    let splitRows
    try {
      splitRows = calculateSplits(totalPaise, members, normalizedSplitType, splitValues)
    } catch (validationError) {
      setFormError(validationError.message)
      return
    }

    setSaving(true)
    try {
      if (editingId) {
        const { data: updatedRows, error: updateError } = await supabase
          .from('expenses')
          .update({
            description: trimmed,
            amount_paise: totalPaise,
            paid_by: paidBy,
            split_type: normalizedSplitType,
          })
          .eq('id', editingId)
          .select('id')

        if (updateError) {
          console.error('expenses update failed:', updateError)
          throw updateError
        }
        if (!updatedRows || updatedRows.length === 0) {
          throw new Error('Could not update expense (check Supabase UPDATE policy on expenses).')
        }

        const { error: delError } = await supabase
          .from('splits')
          .delete()
          .eq('expense_id', editingId)
        if (delError) throw delError

        await insertSplitsWithFallback(editingId, splitRows)
      } else {
        const { data: created, error: createError } = await supabase
          .from('expenses')
          .insert({
            group_id: group.id,
            paid_by: paidBy,
            description: trimmed,
            amount_paise: totalPaise,
            split_type: normalizedSplitType,
          })
          .select('id')
          .single()

        if (createError) {
          console.error('expenses insert failed:', createError)
          throw createError
        }

        await insertSplitsWithFallback(created.id, splitRows)
      }

      resetForm()
      await loadLedger()
    } catch (err) {
      setFormError(friendlyError(err))
    } finally {
      setSaving(false)
    }
  }

  function handleDeleteExpense(expense) {
    setConfirmModal({
      title: 'Delete expense?',
      message: `Are you sure you want to delete "${expense.description}" (${formatINR(expense.amount_paise)})? This will update everyone's balances.`,
      confirmLabel: 'Delete',
      onConfirm: async () => {
        const { error: deleteError } = await supabase
          .from('expenses')
          .delete()
          .eq('id', expense.id)
  
        if (deleteError) throw deleteError
        if (editingId === expense.id) resetForm()
        await loadLedger()
      },
    })
  }
  
  function handleDeleteSettlement(settlement) {
    const fromName = memberById[settlement.from_user]?.name ?? 'Member'
    const toName = memberById[settlement.to_user]?.name ?? 'Member'
    setConfirmModal({
      title: 'Undo settlement?',
      message: `Remove the recorded payment of ${formatINR(settlement.amount_paise)} from ${fromName} to ${toName}?`,
      confirmLabel: 'Undo payment',
      onConfirm: async () => {
        const { error: delError } = await supabase
          .from('settlements')
          .delete()
          .eq('id', settlement.id)
        if (delError) throw delError
        await loadLedger()
      },
    })
  }
  
  async function runConfirmedAction() {
    if (!confirmModal) return
    setConfirming(true)
    setError('')
    try {
      await confirmModal.onConfirm()
      setConfirmModal(null)
    } catch (err) {
      setError(friendlyError(err))
      setConfirmModal(null)
    } finally {
      setConfirming(false)
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="text-sm font-medium text-maroon hover:underline"
          >
            ← Back to groups
          </button>
          <h1 className="font-display mt-1 text-4xl font-medium">{group.name}</h1>
          <p className="mt-1 text-sm text-ink-soft">
            {members.length} {members.length === 1 ? 'member' : 'members'} · {expenses.length}{' '}
            {expenses.length === 1 ? 'expense' : 'expenses'}
          </p>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-5 rounded-2xl bg-[#f8ece8] px-4 py-3 text-sm text-maroon-deep">
          {error}
        </p>
      )}

      {loading ? (
        <p className="mt-8 text-sm text-ink-soft">Loading ledger…</p>
      ) : (
        <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(300px,380px)_minmax(0,1fr)] lg:items-start">
          {/* Left column: Add/Edit Expense + Add Member */}
          <div className="space-y-6 lg:sticky lg:top-6">
            <section className="rounded-3xl border border-line bg-card p-6">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-2xl font-medium">
                  {editingId ? 'Edit expense' : 'Add expense'}
                </h2>
                {editingId && (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="text-xs font-semibold text-maroon hover:underline"
                  >
                    Cancel edit
                  </button>
                )}
              </div>

              <form className="mt-4 space-y-4" onSubmit={handleSubmitExpense} noValidate>
                <label className="block">
                  <span className="text-sm font-medium">Description</span>
                  <input
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Maggi night, cab to station…"
                    className="mt-1.5 w-full rounded-xl border border-line bg-paper px-3.5 py-2.5 text-sm outline-none focus:border-maroon"
                  />
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-sm font-medium">Amount (₹)</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder="180.00"
                      className="mt-1.5 w-full rounded-xl border border-line bg-paper px-3.5 py-2.5 text-sm tabular-nums outline-none focus:border-maroon"
                    />
                  </label>

                  <label className="block">
                    <span className="text-sm font-medium">Paid by</span>
                    <select
                      value={paidBy}
                      onChange={(e) => setPaidBy(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-sm outline-none focus:border-maroon"
                    >
                      {members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.id === currentUser.id ? `${m.name} (you)` : m.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div>
                  <span className="text-sm font-medium">Split type</span>
                  <div className="mt-1.5 grid grid-cols-3 rounded-full bg-sand p-1 text-xs font-medium">
                    {[
                      ['equal', 'Equal'],
                      ['exact', 'Exact (₹)'],
                      ['percentage', 'Percent (%)'],
                    ].map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => {
                          setSplitType(value)
                          setFormError('')
                        }}
                        className={`rounded-full px-2 py-2 transition ${
                          splitType === value ? 'bg-card text-ink shadow-sm' : 'text-ink-soft hover:text-ink'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {splitType !== 'equal' && (
                  <div className="space-y-2 rounded-2xl border border-line bg-paper p-3">
                    <p className="text-xs font-medium text-ink-soft">
                      {splitType === 'exact'
                        ? 'Enter each member’s exact share in ₹:'
                        : 'Enter each member’s percentage (must total 100%):'}
                    </p>
                    {members.map((m) => (
                      <div key={m.id} className="flex items-center justify-between gap-3">
                        <span className="truncate text-sm">{m.name}</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={splitValues[m.id] ?? ''}
                          onChange={(e) =>
                            setSplitValues((prev) => ({ ...prev, [m.id]: e.target.value }))
                          }
                          placeholder={splitType === 'exact' ? '0.00' : '0'}
                          className="w-24 rounded-lg border border-line bg-card px-2.5 py-1.5 text-right text-sm tabular-nums outline-none focus:border-maroon"
                        />
                      </div>
                    ))}
                  </div>
                )}

                {formError && (
                  <p role="alert" className="rounded-xl bg-[#f8ece8] px-3 py-2.5 text-sm text-maroon-deep">
                    {formError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={saving}
                  className="w-full rounded-xl bg-maroon px-4 py-3 text-sm font-semibold text-paper transition hover:bg-maroon-deep disabled:cursor-wait disabled:opacity-70"
                >
                  {saving ? 'Saving…' : editingId ? 'Save changes' : 'Add expense'}
                </button>
              </form>
            </section>

            <section className="rounded-3xl border border-line bg-card p-6">
              <h3 className="font-display text-xl font-medium">Add a member</h3>
              <p className="mt-1 text-xs text-ink-soft">
                Add a friend who has already signed up using their email.
              </p>
              <form className="mt-3 flex gap-2" onSubmit={handleAddMember}>
                <input
                  type="email"
                  value={memberEmail}
                  onChange={(e) => setMemberEmail(e.target.value)}
                  placeholder="friend@gmail.com"
                  className="min-w-0 flex-1 rounded-xl border border-line bg-paper px-3 py-2 text-sm outline-none focus:border-maroon"
                />
                <button
                  type="submit"
                  disabled={addingMember}
                  className="shrink-0 rounded-xl border border-line bg-sand px-3.5 py-2 text-sm font-semibold hover:bg-paper"
                >
                  {addingMember ? '…' : 'Add'}
                </button>
              </form>
              {memberStatus && <p className="mt-2 text-xs text-ink-soft">{memberStatus}</p>}
            </section>
          </div>

          {/* Right column: Live Balances + Settle Up + Expense History */}
          <div className="space-y-6">
            <section className="rounded-3xl border border-line bg-card p-6">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-2xl font-medium">Live balances</h2>
                <span className="rounded-full bg-sand px-2.5 py-1 text-[11px] font-semibold text-ink-soft tabular-nums">
                  Sum check: {formatINR(totalCheck)}
                </span>
              </div>
              <ul className="mt-4 divide-y divide-line">
                {members.map((m) => {
                  const net = balances[m.id] ?? 0
                  return (
                    <li key={m.id} className="flex items-center justify-between py-3 text-sm">
                      <div>
                        <p className="font-medium">
                          {m.id === currentUser.id ? `${m.name} (you)` : m.name}
                        </p>
                        <p className="text-xs text-ink-soft">{m.email}</p>
                      </div>
                      <span
                        className={`font-semibold tabular-nums ${
                          net > 0
                            ? 'text-emerald-700'
                            : net < 0
                              ? 'text-maroon'
                              : 'text-ink-soft'
                        }`}
                      >
                        {net > 0
                          ? `gets back ${formatINR(net)}`
                          : net < 0
                            ? `owes ${formatINR(-net)}`
                            : 'settled (₹0.00)'}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </section>

            <section className="rounded-3xl border border-line bg-card p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-2xl font-medium">Settle up</h2>
                <span className="rounded-full bg-sand px-2.5 py-1 text-[11px] font-semibold text-ink-soft">
                  {settlementsPlan.length} {settlementsPlan.length === 1 ? 'transfer' : 'transfers'}
                </span>
              </div>

              {settlementsPlan.length === 0 ? (
                <p className="mt-3 text-sm text-ink-soft">Everyone is settled up.</p>
              ) : (
                <ul className="mt-4 space-y-2.5">
                  {settlementsPlan.map((t) => {
                    const fromName = memberById[t.from]?.name ?? 'Member'
                    const toName = memberById[t.to]?.name ?? 'Member'
                    const key = `${t.from}->${t.to}`
                    return (
                      <li
                        key={key}
                        className="flex flex-col gap-2 rounded-2xl border border-line bg-paper px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="text-sm">
                          <span className="font-semibold">{fromName}</span>
                          <span className="mx-1.5 text-ink-soft">→</span>
                          <span className="font-semibold">{toName}</span>
                          <span className="ml-2 font-semibold tabular-nums text-maroon">
                            {formatINR(t.amountPaise)}
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={recordingKey === key}
                          onClick={() => handleRecordSettlement(t)}
                          className="w-full rounded-xl bg-maroon px-3.5 py-2 text-xs font-semibold text-paper transition hover:bg-maroon-deep disabled:opacity-60 sm:w-auto"
                        >
                          {recordingKey === key ? 'Recording…' : 'Record settlement'}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}

              {settlements.length > 0 && (
                <div className="mt-5 border-t border-dashed border-line pt-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-soft">
                    Recorded settlements
                  </h3>
                  <ul className="mt-2.5 space-y-2">
                    {settlements.map((s) => (
                      <li
                        key={s.id}
                        className="flex items-center justify-between gap-3 text-xs text-ink-soft"
                      >
                        <span>
                          <strong className="text-ink">{memberById[s.from_user]?.name ?? 'Member'}</strong> →{' '}
                          <strong className="text-ink">{memberById[s.to_user]?.name ?? 'Member'}</strong> ·{' '}
                          <span className="tabular-nums">{formatINR(s.amount_paise)}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDeleteSettlement(s)}
                          className="font-semibold text-maroon hover:underline"
                        >
                          Undo
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            <section>
              <h2 className="font-display text-2xl font-medium">Expense history</h2>
              {expenses.length === 0 ? (
                <div className="mt-4 rounded-3xl border border-dashed border-line bg-card px-6 py-10 text-center">
                  <p className="font-display text-xl">No expenses yet</p>
                  <p className="mt-1 text-sm text-ink-soft">
                    Add your first bill on the left to start tracking balances.
                  </p>
                </div>
              ) : (
                <ul className="mt-4 space-y-3">
                  {expenses.map((expense) => {
                    const payer = memberById[expense.paid_by]
                    return (
                      <li
                        key={expense.id}
                        className="rounded-2xl border border-line bg-card px-5 py-4"
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-base font-semibold">{expense.description}</h3>
                              <span className="rounded-full bg-sand px-2 py-0.5 text-[11px] font-medium capitalize text-ink-soft">
                                {expense.split_type}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-ink-soft">
                              Paid by{' '}
                              <span className="font-medium text-ink">
                                {payer ? (payer.id === currentUser.id ? 'you' : payer.name) : 'Unknown'}
                              </span>
                              {expense.created_at ? ` · ${formatDate(expense.created_at)}` : ''}
                            </p>
                          </div>
                          <p className="shrink-0 text-lg font-semibold tabular-nums">
                            {formatINR(expense.amount_paise)}
                          </p>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-dashed border-line pt-3">
                          <p className="text-xs text-ink-soft">
                            {(expense.splits ?? [])
                              .map((s) => {
                                const who = memberById[s.user_id]?.name?.split(' ')[0] ?? 'Member'
                                const sharePaise =
                                  typeof s.share_paise === 'number'
                                    ? s.share_paise
                                    : (s.owed_paise ?? 0)
                                return `${who}: ${formatINR(sharePaise)}`
                              })
                              .join(' · ')}
                          </p>
                          <div className="flex gap-3 text-xs font-semibold">
                            <button
                              type="button"
                              onClick={() => startEdit(expense)}
                              className="text-ink hover:text-maroon"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteExpense(expense)}
                              className="text-maroon hover:underline"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}
      {confirmModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[2px]"
          onClick={() => !confirming && setConfirmModal(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-sm rounded-3xl border border-line bg-card p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-2xl font-medium text-ink">{confirmModal.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-ink-soft">{confirmModal.message}</p>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={confirming}
                onClick={() => setConfirmModal(null)}
                className="rounded-xl border border-line bg-sand px-4 py-2 text-sm font-semibold text-ink transition hover:bg-paper disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirming}
                onClick={runConfirmedAction}
                className="rounded-xl bg-maroon px-4 py-2 text-sm font-semibold text-paper transition hover:bg-maroon-deep disabled:cursor-wait disabled:opacity-70"
              >
                {confirming ? 'Working…' : confirmModal.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
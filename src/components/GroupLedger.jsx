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

  const [balanceFilter, setBalanceFilter] = useState('all')
  const [copiedSummary, setCopiedSummary] = useState(false)

  const [memberEmail, setMemberEmail] = useState('')
  const [memberStatus, setMemberStatus] = useState('')
  const [addingMember, setAddingMember] = useState(false)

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

  const filteredMembers = useMemo(() => {
    return members.filter((m) => {
      const net = balances[m.id] ?? 0
      if (balanceFilter === 'owes') return net < 0
      if (balanceFilter === 'gets') return net > 0
      if (balanceFilter === 'settled') return net === 0
      return true
    })
  }, [members, balances, balanceFilter])

  const previewSplits = useMemo(() => {
    if (!members.length) return []
    const totalPaise = toPaise(amount)
    if (!totalPaise || totalPaise <= 0) return []
    try {
      const rows = calculateSplits(totalPaise, members, normalizeSplitType(splitType), splitValues)
      return rows.map((row) => ({
        userId: row.user_id,
        name: memberById[row.user_id]?.name?.split(' ')[0] ?? 'Member',
        sharePaise: row.share_paise,
        pct: Math.round((row.share_paise / totalPaise) * 100),
      }))
    } catch {
      return []
    }
  }, [amount, members, splitType, splitValues, memberById])

  async function handleCopySummary() {
    const lines =
      settlementsPlan.length === 0
        ? [`Settle Up · ${group.name}: All square! Zero kalesh.`]
        : [
            `Settle Up · ${group.name} (${settlementsPlan.length} transfers):`,
            ...settlementsPlan.map((t) => {
              const fromName = memberById[t.from]?.name ?? 'Member'
              const toName = memberById[t.to]?.name ?? 'Member'
              return `- ${fromName} → ${toName}: ${formatINR(t.amountPaise)}`
            }),
          ]
    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      setCopiedSummary(true)
      setTimeout(() => setCopiedSummary(false), 1800)
    } catch {
      setError('Could not copy summary to clipboard.')
    }
  }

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

  const barPalette = ['bg-[#C8F169]', 'bg-[#9D79E6]', 'bg-[#F08A8A]', 'bg-[#7AC4F2]']

  return (
    <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8 text-[#F6F1FC]">
      <div className="flex flex-col gap-4 border-b border-white/10 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#241638] px-3 py-1.5 text-xs font-medium text-[#B5A8C7] transition hover:border-white/20 hover:text-[#F6F1FC] cursor-pointer"
          >
            ← All groups
          </button>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-[#F6F1FC] sm:text-4xl">
            {group.name}
          </h1>
          <p className="mt-1 text-sm text-[#B5A8C7]">
            {members.length} {members.length === 1 ? 'member' : 'members'} · {expenses.length}{' '}
            {expenses.length === 1 ? 'expense' : 'expenses'}
          </p>
        </div>

        <span
          className={`inline-flex w-fit items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
            settlementsPlan.length === 0
              ? 'border-[#A8D978]/35 bg-[#1F2F1E] text-[#A8D978]'
              : 'border-white/10 bg-[#241638] text-[#B5A8C7]'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              settlementsPlan.length === 0 ? 'bg-[#A8D978]' : 'bg-[#C8F169]'
            }`}
          />
          {settlementsPlan.length === 0
            ? 'All settled'
            : `${settlementsPlan.length} ${settlementsPlan.length === 1 ? 'transfer' : 'transfers'} left`}
        </span>
      </div>

      {error && (
        <p
          role="alert"
          className="mt-6 rounded-xl border border-[#F08A8A]/40 bg-[#3B1924] px-4 py-3 text-sm font-medium text-[#F6D6D6]"
        >
          {error}
        </p>
      )}

      {loading ? (
        <p className="mt-8 text-sm text-[#B5A8C7]">Loading ledger…</p>
      ) : (
        <div className="mt-8 grid gap-7 lg:grid-cols-[minmax(300px,370px)_minmax(0,1fr)] lg:items-start">
          <div className="space-y-5 lg:sticky lg:top-24">
            <section className="surface-card p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-semibold tracking-tight text-[#F6F1FC]">
                  {editingId ? 'Edit expense' : 'Add expense'}
                </h2>
                {editingId && (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="text-xs font-medium text-[#B5A8C7] transition hover:text-[#F6F1FC] cursor-pointer"
                  >
                    Cancel edit
                  </button>
                )}
              </div>

              <form className="mt-4 space-y-4" onSubmit={handleSubmitExpense} noValidate>
                <label className="block">
                  <span className="text-xs font-medium text-[#B5A8C7]">Description</span>
                  <input
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Maggi night, cab to station…"
                    className="fintech-input mt-1.5 w-full px-3.5 py-2.5 text-sm"
                  />
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-xs font-medium text-[#B5A8C7]">Amount (₹)</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder="180.00"
                      className="fintech-input mt-1.5 w-full px-3.5 py-2.5 text-sm tabular-nums"
                    />
                  </label>

                  <label className="block">
                    <span className="text-xs font-medium text-[#B5A8C7]">Paid by</span>
                    <select
                      value={paidBy}
                      onChange={(e) => setPaidBy(e.target.value)}
                      className="fintech-input mt-1.5 w-full px-3 py-2.5 text-sm"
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
                  <span className="text-xs font-medium text-[#B5A8C7]">Split type</span>
                  <div className="mt-1.5 grid grid-cols-3 rounded-xl border border-white/10 bg-[#190F2B] p-1 text-xs font-medium">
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
                        className={`rounded-lg px-2 py-2 transition cursor-pointer ${
                          splitType === value
                            ? 'bg-[#C8F169] font-semibold text-[#100B1D]'
                            : 'text-[#B5A8C7] hover:text-[#F6F1FC]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {previewSplits.length > 0 && (
                  <div className="surface-elevated p-3.5">
                    <div className="flex items-center justify-between text-[11px] font-medium text-[#B5A8C7]">
                      <span>Split preview</span>
                      <span className="font-semibold text-[#C8F169] tabular-nums">
                        {formatINR(toPaise(amount))}
                      </span>
                    </div>
                    <div className="mt-2 flex h-2 w-full overflow-hidden rounded-full bg-[#100B1D]">
                      {previewSplits.map((item, idx) => (
                        <div
                          key={item.userId}
                          style={{ width: `${Math.max(item.pct, 4)}%` }}
                          className={barPalette[idx % barPalette.length]}
                          title={`${item.name}: ${formatINR(item.sharePaise)}`}
                        />
                      ))}
                    </div>
                    <p className="mt-2 flex flex-wrap gap-x-2.5 gap-y-1 text-[11px] text-[#B5A8C7]">
                      {previewSplits.map((item) => (
                        <span key={item.userId} className="tabular-nums">
                          {item.name} {item.pct}%
                        </span>
                      ))}
                    </p>
                  </div>
                )}

                {splitType !== 'equal' && (
                  <div className="surface-elevated space-y-2.5 p-3.5">
                    <p className="text-xs text-[#B5A8C7]">
                      {splitType === 'exact'
                        ? 'Enter each member’s exact share in ₹:'
                        : 'Enter each member’s percentage (must total 100%):'}
                    </p>
                    {members.map((m) => (
                      <div key={m.id} className="flex items-center justify-between gap-3">
                        <span className="truncate text-xs font-medium text-[#F6F1FC]">{m.name}</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={splitValues[m.id] ?? ''}
                          onChange={(e) =>
                            setSplitValues((prev) => ({ ...prev, [m.id]: e.target.value }))
                          }
                          placeholder={splitType === 'exact' ? '0.00' : '0'}
                          className="fintech-input w-24 px-2.5 py-1.5 text-right text-xs tabular-nums"
                        />
                      </div>
                    ))}
                  </div>
                )}

                {formError && (
                  <p
                    role="alert"
                    className="rounded-xl border border-[#F08A8A]/40 bg-[#3B1924] px-3 py-2.5 text-xs font-medium text-[#F6D6D6]"
                  >
                    {formError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={saving}
                  className="cta-lime w-full rounded-xl px-4 py-2.5 text-sm font-semibold disabled:cursor-wait disabled:opacity-65 cursor-pointer"
                >
                  {saving ? 'Saving…' : editingId ? 'Save changes' : 'Add expense'}
                </button>
              </form>
            </section>

            <section className="surface-card p-5">
              <h3 className="text-base font-semibold tracking-tight text-[#F6F1FC]">Add member</h3>
              <p className="mt-1 text-xs text-[#B5A8C7]">
                Invite a teammate who already has an account.
              </p>
              <form className="mt-3.5 flex gap-2" onSubmit={handleAddMember}>
                <input
                  type="email"
                  value={memberEmail}
                  onChange={(e) => setMemberEmail(e.target.value)}
                  placeholder="friend@gmail.com"
                  className="fintech-input min-w-0 flex-1 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={addingMember}
                  className="shrink-0 rounded-xl border border-white/10 bg-[#382451] px-4 py-2 text-sm font-medium text-[#F6F1FC] transition hover:border-white/20 hover:bg-[#452D63] disabled:opacity-60 cursor-pointer"
                >
                  {addingMember ? '…' : 'Add'}
                </button>
              </form>
              {memberStatus && <p className="mt-2.5 text-xs font-medium text-[#C8F169]">{memberStatus}</p>}
            </section>
          </div>

          <div className="space-y-6">
            <section className="surface-card p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xl font-semibold tracking-tight text-[#F6F1FC]">Live balances</h2>
                <span className="rounded-full border border-white/10 bg-[#190F2B] px-3 py-1 text-[11px] font-medium text-[#B5A8C7] tabular-nums">
                  Check: {formatINR(totalCheck)}
                </span>
              </div>

              <div className="mt-4 flex flex-wrap gap-1.5">
                {[
                  ['all', 'All'],
                  ['owes', 'In debt'],
                  ['gets', 'Gets back'],
                  ['settled', 'Square'],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setBalanceFilter(key)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                      balanceFilter === key
                        ? 'bg-[#C8F169] font-semibold text-[#100B1D]'
                        : 'border border-white/10 bg-[#190F2B] text-[#B5A8C7] hover:border-white/20 hover:text-[#F6F1FC]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <ul className="mt-4 divide-y divide-white/10">
                {filteredMembers.length === 0 ? (
                  <li className="py-4 text-sm text-[#B5A8C7]">No members in this filter.</li>
                ) : (
                  filteredMembers.map((m) => {
                    const net = balances[m.id] ?? 0
                    return (
                      <li key={m.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                        <div className="min-w-0">
                          <p className="font-medium text-[#F6F1FC]">
                            {m.id === currentUser.id ? `${m.name} (you)` : m.name}
                          </p>
                          <p className="truncate text-xs text-[#B5A8C7]">{m.email}</p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium tabular-nums ${
                            net > 0
                              ? 'border-[#A8D978]/30 bg-[#1E2E1D] text-[#A8D978]'
                              : net < 0
                                ? 'border-[#F08A8A]/30 bg-[#351B24] text-[#F08A8A]'
                                : 'border-white/10 bg-[#190F2B] text-[#B5A8C7]'
                          }`}
                        >
                          {net > 0
                            ? `Gets back ${formatINR(net)}`
                            : net < 0
                              ? `Owes ${formatINR(-net)}`
                              : 'Settled'}
                        </span>
                      </li>
                    )
                  })
                )}
              </ul>
            </section>

            <section className="surface-card p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <h2 className="text-xl font-semibold tracking-tight text-[#F6F1FC]">Settle up</h2>
                  <span className="rounded-full border border-white/10 bg-[#382451] px-2.5 py-0.5 text-xs font-semibold text-[#C8F169] tabular-nums">
                    {settlementsPlan.length} {settlementsPlan.length === 1 ? 'transfer' : 'transfers'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopySummary}
                  className="rounded-xl border border-white/10 bg-[#382451] px-3 py-1.5 text-xs font-medium text-[#F6F1FC] transition hover:border-white/20 hover:bg-[#452D63] cursor-pointer"
                >
                  {copiedSummary ? 'Copied summary' : 'Copy WA summary'}
                </button>
              </div>

              {settlementsPlan.length === 0 ? (
                <p className="mt-3 text-sm text-[#B5A8C7]">Everyone is settled up.</p>
              ) : (
                <ul className="mt-4 space-y-2.5">
                  {settlementsPlan.map((t) => {
                    const fromName = memberById[t.from]?.name ?? 'Member'
                    const toName = memberById[t.to]?.name ?? 'Member'
                    const key = `${t.from}->${t.to}`
                    return (
                      <li
                        key={key}
                        className="surface-elevated flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex flex-wrap items-center gap-2 text-sm text-[#F6F1FC]">
                          <span className="font-medium">{fromName}</span>
                          <span className="text-[#B5A8C7]">→</span>
                          <span className="font-medium">{toName}</span>
                          <span className="rounded-md bg-[#241638] px-2 py-0.5 text-xs font-semibold text-[#C8F169] tabular-nums">
                            {formatINR(t.amountPaise)}
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={recordingKey === key}
                          onClick={() => handleRecordSettlement(t)}
                          className="cta-lime w-full rounded-xl px-3.5 py-2 text-xs font-semibold disabled:opacity-60 sm:w-auto cursor-pointer"
                        >
                          {recordingKey === key ? 'Recording…' : 'Record settlement'}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}

              {settlements.length > 0 && (
                <div className="mt-5 border-t border-white/10 pt-4">
                  <h3 className="text-xs font-medium tracking-wide text-[#B5A8C7] uppercase">
                    Recorded settlements
                  </h3>
                  <ul className="mt-3 divide-y divide-white/10">
                    {settlements.map((s) => (
                      <li
                        key={s.id}
                        className="flex items-center justify-between gap-3 py-2.5 text-xs text-[#B5A8C7]"
                      >
                        <span className="min-w-0 truncate">
                          <strong className="font-medium text-[#F6F1FC]">
                            {memberById[s.from_user]?.name ?? 'Member'}
                          </strong>{' '}
                          →{' '}
                          <strong className="font-medium text-[#F6F1FC]">
                            {memberById[s.to_user]?.name ?? 'Member'}
                          </strong>{' '}
                          ·{' '}
                          <span className="font-semibold text-[#A8D978] tabular-nums">
                            {formatINR(s.amount_paise)}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDeleteSettlement(s)}
                          className="shrink-0 font-medium text-[#B5A8C7] transition hover:text-[#F08A8A] cursor-pointer"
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
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xl font-semibold tracking-tight text-[#F6F1FC]">Expense history</h2>
                <span className="text-xs text-[#B5A8C7]">{expenses.length} total</span>
              </div>

              {expenses.length === 0 ? (
                <div className="surface-card mt-4 border-dashed px-6 py-10 text-center">
                  <p className="text-base font-semibold text-[#F6F1FC]">No expenses yet</p>
                  <p className="mt-1 text-sm text-[#B5A8C7]">
                    Add your first bill on the left to start tracking balances.
                  </p>
                </div>
              ) : (
                <ul className="mt-4 space-y-3">
                  {expenses.map((expense) => {
                    const payer = memberById[expense.paid_by]
                    return (
                      <li key={expense.id} className="fintech-card p-5">
                        <div className="flex items-start justify-between gap-4">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-base font-semibold text-[#F6F1FC]">
                                {expense.description}
                              </h3>
                              <span className="rounded-md bg-[#382451] px-2 py-0.5 text-[11px] font-medium capitalize text-[#C8F169]">
                                {expense.split_type}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-[#B5A8C7]">
                              Paid by{' '}
                              <strong className="font-medium text-[#F6F1FC]">
                                {payer ? (payer.id === currentUser.id ? 'you' : payer.name) : 'Unknown'}
                              </strong>
                              {expense.created_at ? ` · ${formatDate(expense.created_at)}` : ''}
                            </p>
                          </div>
                          <p className="shrink-0 text-lg font-semibold text-[#C8F169] tabular-nums">
                            {formatINR(expense.amount_paise)}
                          </p>
                        </div>

                        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3">
                          <p className="text-xs text-[#B5A8C7]">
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
                          <div className="flex items-center gap-3 text-xs font-medium">
                            <button
                              type="button"
                              onClick={() => startEdit(expense)}
                              className="text-[#B5A8C7] transition hover:text-[#F6F1FC] cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteExpense(expense)}
                              className="text-[#B5A8C7] transition hover:text-[#F08A8A] cursor-pointer"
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#07040F]/75 p-4 backdrop-blur-sm"
          onClick={() => !confirming && setConfirmModal(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="surface-card w-full max-w-sm p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-semibold text-[#F6F1FC]">{confirmModal.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-[#B5A8C7]">{confirmModal.message}</p>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={confirming}
                onClick={() => setConfirmModal(null)}
                className="rounded-xl border border-white/10 bg-[#190F2B] px-4 py-2 text-xs font-medium text-[#B5A8C7] transition hover:text-[#F6F1FC] disabled:opacity-60 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirming}
                onClick={runConfirmedAction}
                className="cta-lime rounded-xl px-4 py-2 text-xs font-semibold disabled:cursor-wait disabled:opacity-65 cursor-pointer"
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
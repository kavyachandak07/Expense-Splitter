import { useMemo, useState } from 'react'
import { AlertCircle, Loader2, Users } from 'lucide-react'
import { SPLIT_TYPES, SPLIT_TYPE_LABELS } from '../../utils/constants'
import {
  bpsToPercentString,
  formatPaise,
  paiseToRupeesInput,
  percentToBps,
  rupeesToPaise,
} from '../../utils/formatters'
import { Modal } from '../common/Modal'

const MAX_DESCRIPTION_LENGTH = 255
const MAX_NOTES_LENGTH = 5000

function getTodayIsoDate() {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function computeEqualPreview(totalPaise, userIds) {
  if (!totalPaise || totalPaise <= 0 || userIds.length === 0) return {}
  const sorted = [...userIds].sort((a, b) => a - b)
  const base = Math.floor(totalPaise / sorted.length)
  const remainder = totalPaise % sorted.length
  const result = {}
  sorted.forEach((uid, idx) => {
    result[uid] = base + (idx < remainder ? 1 : 0)
  })
  return result
}

function computePercentagePreview(totalPaise, entries) {
  if (!totalPaise || totalPaise <= 0 || entries.length === 0) return {}
  const totalBps = entries.reduce((sum, entry) => sum + entry.bps, 0)
  if (totalBps !== 10000) return {}

  const quotients = {}
  const remainders = []
  let quotientSum = 0

  for (const { userId, bps } of entries) {
    const numerator = totalPaise * bps
    const q = Math.floor(numerator / 10000)
    const r = numerator % 10000
    quotients[userId] = q
    quotientSum += q
    remainders.push({ r, userId })
  }

  const leftover = totalPaise - quotientSum
  remainders.sort((a, b) => (b.r !== a.r ? b.r - a.r : a.userId - b.userId))
  for (let i = 0; i < leftover; i += 1) {
    quotients[remainders[i].userId] += 1
  }
  return quotients
}

function buildInitialState(mode, initialExpense, members, currentUserId) {
  const memberIds = members.map((m) => m.user_id)

  if (mode === 'edit' && initialExpense) {
    const payerAmounts = {}
    for (const payer of initialExpense.payers || []) {
      payerAmounts[payer.user_id] = paiseToRupeesInput(payer.paid_amount)
    }
    const isMultiPayer = (initialExpense.payers || []).length > 1
    const singlePayerId =
      initialExpense.payers?.[0]?.user_id ?? memberIds[0] ?? ''

    const selectedSplitIds = (initialExpense.splits || []).map((s) => s.user_id)
    const splitPercentages = {}
    const splitCustomAmounts = {}
    for (const split of initialExpense.splits || []) {
      if (split.percentage !== null && split.percentage !== undefined) {
        splitPercentages[split.user_id] = String(split.percentage)
      }
      splitCustomAmounts[split.user_id] = paiseToRupeesInput(split.owed_amount)
    }

    return {
      description: initialExpense.description || '',
      amountInput: paiseToRupeesInput(initialExpense.total_amount),
      categoryId: initialExpense.category_id ? String(initialExpense.category_id) : '',
      expenseDate: initialExpense.expense_date || getTodayIsoDate(),
      notes: initialExpense.notes || '',
      isMultiPayer,
      singlePayerId,
      payerAmounts,
      splitType: initialExpense.split_type || SPLIT_TYPES.EQUAL,
      selectedSplitIds: selectedSplitIds.length > 0 ? selectedSplitIds : memberIds,
      splitPercentages,
      splitCustomAmounts,
    }
  }

  const defaultPayerId = memberIds.includes(currentUserId)
    ? currentUserId
    : (memberIds[0] ?? '')

  return {
    description: '',
    amountInput: '',
    categoryId: '',
    expenseDate: getTodayIsoDate(),
    notes: '',
    isMultiPayer: false,
    singlePayerId: defaultPayerId,
    payerAmounts: defaultPayerId ? { [defaultPayerId]: '' } : {},
    splitType: SPLIT_TYPES.EQUAL,
    selectedSplitIds: memberIds,
    splitPercentages: {},
    splitCustomAmounts: {},
  }
}

function ExpenseFormContent({
  mode,
  initialExpense,
  members,
  categories,
  currentUserId,
  onSubmit,
  onClose,
  onSubmittingChange,
}) {
  const initial = useMemo(
    () => buildInitialState(mode, initialExpense, members, currentUserId),
    [mode, initialExpense, members, currentUserId],
  )

  const [description, setDescription] = useState(initial.description)
  const [amountInput, setAmountInput] = useState(initial.amountInput)
  const [categoryId, setCategoryId] = useState(initial.categoryId)
  const [expenseDate, setExpenseDate] = useState(initial.expenseDate)
  const [notes, setNotes] = useState(initial.notes)
  const [isMultiPayer, setIsMultiPayer] = useState(initial.isMultiPayer)
  const [singlePayerId, setSinglePayerId] = useState(initial.singlePayerId)
  const [payerAmounts, setPayerAmounts] = useState(initial.payerAmounts)
  const [splitType, setSplitType] = useState(initial.splitType)
  const [selectedSplitIds, setSelectedSplitIds] = useState(initial.selectedSplitIds)
  const [splitPercentages, setSplitPercentages] = useState(initial.splitPercentages)
  const [splitCustomAmounts, setSplitCustomAmounts] = useState(initial.splitCustomAmounts)
  const [errorMessage, setErrorMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const isEdit = mode === 'edit'
  const totalPaise = rupeesToPaise(amountInput)

  const multiPayerSummary = useMemo(() => {
    let total = 0
    let count = 0
    let hasInvalid = false
    for (const member of members) {
      const raw = String(payerAmounts[member.user_id] ?? '').trim()
      if (!raw) continue
      const parsed = rupeesToPaise(raw)
      if (parsed === null || parsed < 0) {
        hasInvalid = true
      } else if (parsed > 0) {
        total += parsed
        count += 1
      }
    }
    return { total, count, hasInvalid }
  }, [members, payerAmounts])

  const selectedSet = useMemo(() => new Set(selectedSplitIds), [selectedSplitIds])

  const equalPreview = useMemo(
    () =>
      splitType === SPLIT_TYPES.EQUAL
        ? computeEqualPreview(totalPaise, selectedSplitIds)
        : {},
    [splitType, totalPaise, selectedSplitIds],
  )

  const percentageSummary = useMemo(() => {
    let totalBps = 0
    let hasInvalid = false
    const entries = []
    for (const uid of selectedSplitIds) {
      const raw = String(splitPercentages[uid] ?? '').trim()
      if (!raw) {
        hasInvalid = true
        continue
      }
      const bps = percentToBps(raw)
      if (bps === null) {
        hasInvalid = true
      } else {
        totalBps += bps
        entries.push({ userId: uid, bps })
      }
    }
    const preview =
      !hasInvalid && totalBps === 10000
        ? computePercentagePreview(totalPaise, entries)
        : {}
    return { totalBps, hasInvalid, preview }
  }, [selectedSplitIds, splitPercentages, totalPaise])

  const customSummary = useMemo(() => {
    let total = 0
    let hasInvalid = false
    for (const uid of selectedSplitIds) {
      const raw = String(splitCustomAmounts[uid] ?? '').trim()
      if (!raw) {
        hasInvalid = true
        continue
      }
      const paise = rupeesToPaise(raw)
      if (paise === null || paise < 0) {
        hasInvalid = true
      } else {
        total += paise
      }
    }
    return { total, hasInvalid }
  }, [selectedSplitIds, splitCustomAmounts])

  const toggleSplitMember = (userId) => {
    setErrorMessage('')
    setSelectedSplitIds((prev) =>
      prev.includes(userId)
        ? prev.filter((id) => id !== userId)
        : [...prev, userId],
    )
  }

  const handleToggleMultiPayer = (enabled) => {
    setErrorMessage('')
    if (enabled && !isMultiPayer && singlePayerId && totalPaise && totalPaise > 0) {
      setPayerAmounts((prev) => {
        const hasAny = Object.values(prev).some((val) => String(val ?? '').trim() !== '')
        if (hasAny) return prev
        return { [singlePayerId]: paiseToRupeesInput(totalPaise) }
      })
    }
    setIsMultiPayer(enabled)
  }

  const handleDistributePercentagesEvenly = () => {
    if (selectedSplitIds.length === 0) return
    const sorted = [...selectedSplitIds].sort((a, b) => a - b)
    const base = Math.floor(10000 / sorted.length)
    const remainder = 10000 % sorted.length
    const next = { ...splitPercentages }
    sorted.forEach((uid, idx) => {
      next[uid] = bpsToPercentString(base + (idx < remainder ? 1 : 0))
    })
    setSplitPercentages(next)
    setErrorMessage('')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setErrorMessage('')

    const trimmedDescription = description.trim()
    if (!trimmedDescription) {
      setErrorMessage('Expense description is required.')
      return
    }
    if (trimmedDescription.length > MAX_DESCRIPTION_LENGTH) {
      setErrorMessage(`Description must be ${MAX_DESCRIPTION_LENGTH} characters or fewer.`)
      return
    }
    if (totalPaise === null || totalPaise <= 0) {
      setErrorMessage('Enter a valid amount greater than ₹0.00 (up to 2 decimal places).')
      return
    }
    if (!expenseDate) {
      setErrorMessage('Expense date is required.')
      return
    }
    if (notes.length > MAX_NOTES_LENGTH) {
      setErrorMessage(`Notes must be ${MAX_NOTES_LENGTH} characters or fewer.`)
      return
    }

    // Build payers payload
    let payersPayload = []
    if (!isMultiPayer) {
      const payerIdNum = Number(singlePayerId)
      if (!payerIdNum) {
        setErrorMessage('Please select who paid for this expense.')
        return
      }
      payersPayload = [{ user_id: payerIdNum, paid_amount: totalPaise }]
    } else {
      if (multiPayerSummary.hasInvalid) {
        setErrorMessage('One or more payer amounts are invalid (use up to 2 decimal places).')
        return
      }
      for (const member of members) {
        const raw = String(payerAmounts[member.user_id] ?? '').trim()
        if (!raw) continue
        const paidPaise = rupeesToPaise(raw)
        if (paidPaise && paidPaise > 0) {
          payersPayload.push({ user_id: member.user_id, paid_amount: paidPaise })
        }
      }
      if (payersPayload.length === 0) {
        setErrorMessage('Enter at least one payer contribution greater than ₹0.00.')
        return
      }
      const paidSum = payersPayload.reduce((acc, p) => acc + p.paid_amount, 0)
      if (paidSum !== totalPaise) {
        setErrorMessage(
          `Payer contributions (${formatPaise(paidSum)}) must equal the total amount (${formatPaise(totalPaise)}).`,
        )
        return
      }
    }

    // Build splits payload
    if (selectedSplitIds.length === 0) {
      setErrorMessage('Select at least one group member to split this expense with.')
      return
    }

    let splitsPayload = []
    if (splitType === SPLIT_TYPES.EQUAL) {
      splitsPayload = selectedSplitIds.map((uid) => ({ user_id: uid }))
    } else if (splitType === SPLIT_TYPES.PERCENTAGE) {
      if (percentageSummary.hasInvalid) {
        setErrorMessage('Enter a valid percentage (0–100, max 2 decimal places) for every selected participant.')
        return
      }
      if (percentageSummary.totalBps !== 10000) {
        setErrorMessage(
          `Split percentages must total exactly 100.00% (currently ${bpsToPercentString(percentageSummary.totalBps)}%).`,
        )
        return
      }
      splitsPayload = selectedSplitIds.map((uid) => ({
        user_id: uid,
        percentage: bpsToPercentString(percentToBps(splitPercentages[uid])),
      }))
    } else {
      if (customSummary.hasInvalid) {
        setErrorMessage('Enter a valid amount (₹0.00 or higher, max 2 decimal places) for every selected participant.')
        return
      }
      if (customSummary.total !== totalPaise) {
        setErrorMessage(
          `Custom split amounts (${formatPaise(customSummary.total)}) must equal the total amount (${formatPaise(totalPaise)}).`,
        )
        return
      }
      splitsPayload = selectedSplitIds.map((uid) => ({
        user_id: uid,
        owed_amount: rupeesToPaise(splitCustomAmounts[uid]),
      }))
    }

    const payload = {
      description: trimmedDescription,
      total_amount: totalPaise,
      category_id: categoryId ? Number(categoryId) : null,
      expense_date: expenseDate,
      notes: notes.trim() || null,
      payers: payersPayload,
      split_type: splitType,
      splits: splitsPayload,
    }

    setIsSubmitting(true)
    onSubmittingChange(true)
    try {
      await onSubmit(payload)
    } catch (messageOrError) {
      setErrorMessage(
        typeof messageOrError === 'string'
          ? messageOrError
          : 'Unable to save expense. Please try again.',
      )
    } finally {
      setIsSubmitting(false)
      onSubmittingChange(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      {/* Basic metadata */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <label htmlFor="expense-description" className="block text-xs font-medium text-slate-700">
            Description <span className="text-rose-500">*</span>
          </label>
          <input
            id="expense-description"
            type="text"
            required
            autoFocus
            maxLength={MAX_DESCRIPTION_LENGTH}
            disabled={isSubmitting}
            value={description}
            onChange={(event) => {
              setDescription(event.target.value)
              if (errorMessage) setErrorMessage('')
            }}
            placeholder="e.g., Dinner at Fisherman's Wharf"
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none disabled:bg-slate-50"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="expense-amount" className="block text-xs font-medium text-slate-700">
            Total amount (₹) <span className="text-rose-500">*</span>
          </label>
          <div className="relative">
            <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-sm font-medium text-slate-400">
              ₹
            </span>
            <input
              id="expense-amount"
              type="text"
              inputMode="decimal"
              required
              disabled={isSubmitting}
              value={amountInput}
              onChange={(event) => {
                setAmountInput(event.target.value)
                if (errorMessage) setErrorMessage('')
              }}
              placeholder="1000.00"
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-3.5 pl-8 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none disabled:bg-slate-50"
            />
          </div>
          {totalPaise !== null && totalPaise > 0 && (
            <p className="text-[11px] text-slate-500">Stored as {totalPaise.toLocaleString('en-IN')} paise</p>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="expense-date" className="block text-xs font-medium text-slate-700">
            Date <span className="text-rose-500">*</span>
          </label>
          <input
            id="expense-date"
            type="date"
            required
            disabled={isSubmitting}
            value={expenseDate}
            onChange={(event) => {
              setExpenseDate(event.target.value)
              if (errorMessage) setErrorMessage('')
            }}
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none disabled:bg-slate-50"
          />
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <label htmlFor="expense-category" className="block text-xs font-medium text-slate-700">
            Category <span className="font-normal text-slate-400">(optional)</span>
          </label>
          <select
            id="expense-category"
            disabled={isSubmitting}
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none disabled:bg-slate-50"
          >
            <option value="">Uncategorized</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Payers section */}
      <section className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold tracking-wide text-slate-800 uppercase">
              Paid by
            </h3>
            <p className="text-[11px] text-slate-500">
              Select one member or enter contributions from multiple payers.
            </p>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={isMultiPayer}
              disabled={isSubmitting}
              onChange={(event) => handleToggleMultiPayer(event.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            Multiple payers
          </label>
        </div>

        {!isMultiPayer ? (
          <select
            aria-label="Select payer"
            disabled={isSubmitting}
            value={singlePayerId}
            onChange={(event) => {
              setSinglePayerId(Number(event.target.value))
              if (errorMessage) setErrorMessage('')
            }}
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none disabled:bg-slate-50"
          >
            {members.map((member) => (
              <option key={member.user_id} value={member.user_id}>
                {member.name}
                {member.user_id === currentUserId ? ' (You)' : ''}
              </option>
            ))}
          </select>
        ) : (
          <div className="space-y-2">
            {members.map((member) => (
              <div
                key={member.user_id}
                className="flex items-center justify-between gap-3 rounded-lg border border-slate-200/80 bg-white px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900">
                    {member.name}
                    {member.user_id === currentUserId ? ' (You)' : ''}
                  </p>
                </div>
                <div className="relative w-32 shrink-0">
                  <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-xs text-slate-400">
                    ₹
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    aria-label={`Amount paid by ${member.name}`}
                    disabled={isSubmitting}
                    value={payerAmounts[member.user_id] ?? ''}
                    onChange={(event) => {
                      const val = event.target.value
                      setPayerAmounts((prev) => ({ ...prev, [member.user_id]: val }))
                      if (errorMessage) setErrorMessage('')
                    }}
                    placeholder="0.00"
                    className="w-full rounded-lg border border-slate-200 py-1.5 pr-2.5 pl-6 text-right text-sm text-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none"
                  />
                </div>
              </div>
            ))}
            <div className="flex items-center justify-between pt-1 text-xs">
              <span className="text-slate-500">Total paid</span>
              <span
                className={`font-semibold ${
                  totalPaise && !multiPayerSummary.hasInvalid && multiPayerSummary.total === totalPaise
                    ? 'text-emerald-700'
                    : 'text-amber-700'
                }`}
              >
                {formatPaise(multiPayerSummary.total)} / {formatPaise(totalPaise || 0)}
              </span>
            </div>
          </div>
        )}
      </section>

      {/* Split configuration */}
      <section className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold tracking-wide text-slate-800 uppercase">
              Split method
            </h3>
            <p className="text-[11px] text-slate-500">
              Choose how this expense is divided among group members.
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1">
            {Object.values(SPLIT_TYPES).map((method) => {
              const active = splitType === method
              return (
                <button
                  key={method}
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => {
                    setSplitType(method)
                    if (errorMessage) setErrorMessage('')
                  }}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {SPLIT_TYPE_LABELS[method]}
                </button>
              )
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1 text-slate-500">
            <Users className="h-3.5 w-3.5" />
            {selectedSplitIds.length} of {members.length} selected
          </span>
          <div className="flex items-center gap-3">
            {splitType === SPLIT_TYPES.PERCENTAGE && selectedSplitIds.length > 0 && (
              <button
                type="button"
                onClick={handleDistributePercentagesEvenly}
                className="font-medium text-emerald-700 hover:text-emerald-800"
              >
                Split % evenly
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedSplitIds(members.map((m) => m.user_id))}
              className="font-medium text-slate-600 hover:text-slate-900"
            >
              Select all
            </button>
            <button
              type="button"
              onClick={() => setSelectedSplitIds([])}
              className="font-medium text-slate-500 hover:text-slate-800"
            >
              Clear
            </button>
          </div>
        </div>

        <div className="space-y-2">
          {members.map((member) => {
            const checked = selectedSet.has(member.user_id)
            const eqAmount = equalPreview[member.user_id]
            const pctAmount = percentageSummary.preview[member.user_id]

            return (
              <div
                key={member.user_id}
                className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 transition-colors ${
                  checked
                    ? 'border-emerald-200 bg-white'
                    : 'border-slate-200/70 bg-slate-50/70 opacity-75'
                }`}
              >
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={isSubmitting}
                    onChange={() => toggleSplitMember(member.user_id)}
                    className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span className="truncate text-sm font-medium text-slate-900">
                    {member.name}
                    {member.user_id === currentUserId ? ' (You)' : ''}
                  </span>
                </label>

                {checked && splitType === SPLIT_TYPES.EQUAL && (
                  <span className="shrink-0 text-sm font-medium text-slate-700">
                    {eqAmount !== undefined ? formatPaise(eqAmount) : '—'}
                  </span>
                )}

                {checked && splitType === SPLIT_TYPES.PERCENTAGE && (
                  <div className="flex shrink-0 items-center gap-2">
                    {pctAmount !== undefined && (
                      <span className="hidden text-xs text-slate-500 sm:inline">
                        {formatPaise(pctAmount)}
                      </span>
                    )}
                    <div className="relative w-24">
                      <input
                        type="text"
                        inputMode="decimal"
                        aria-label={`Percentage for ${member.name}`}
                        disabled={isSubmitting}
                        value={splitPercentages[member.user_id] ?? ''}
                        onChange={(event) => {
                          const val = event.target.value
                          setSplitPercentages((prev) => ({ ...prev, [member.user_id]: val }))
                          if (errorMessage) setErrorMessage('')
                        }}
                        placeholder="0.00"
                        className="w-full rounded-lg border border-slate-200 py-1.5 pr-6 pl-2 text-right text-sm text-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none"
                      />
                      <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-xs text-slate-400">
                        %
                      </span>
                    </div>
                  </div>
                )}

                {checked && splitType === SPLIT_TYPES.CUSTOM && (
                  <div className="relative w-32 shrink-0">
                    <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-xs text-slate-400">
                      ₹
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label={`Custom amount for ${member.name}`}
                      disabled={isSubmitting}
                      value={splitCustomAmounts[member.user_id] ?? ''}
                      onChange={(event) => {
                        const val = event.target.value
                        setSplitCustomAmounts((prev) => ({ ...prev, [member.user_id]: val }))
                        if (errorMessage) setErrorMessage('')
                      }}
                      placeholder="0.00"
                      className="w-full rounded-lg border border-slate-200 py-1.5 pr-2.5 pl-6 text-right text-sm text-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none"
                    />
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {splitType === SPLIT_TYPES.PERCENTAGE && (
          <div className="flex items-center justify-between pt-1 text-xs">
            <span className="text-slate-500">Total percentage</span>
            <span
              className={`font-semibold ${
                !percentageSummary.hasInvalid && percentageSummary.totalBps === 10000
                  ? 'text-emerald-700'
                  : 'text-amber-700'
              }`}
            >
              {bpsToPercentString(percentageSummary.totalBps)}% / 100.00%
            </span>
          </div>
        )}

        {splitType === SPLIT_TYPES.CUSTOM && (
          <div className="flex items-center justify-between pt-1 text-xs">
            <span className="text-slate-500">Total allocated</span>
            <span
              className={`font-semibold ${
                totalPaise && !customSummary.hasInvalid && customSummary.total === totalPaise
                  ? 'text-emerald-700'
                  : 'text-amber-700'
              }`}
            >
              {formatPaise(customSummary.total)} / {formatPaise(totalPaise || 0)}
            </span>
          </div>
        )}
      </section>

      {/* Notes */}
      <div className="space-y-1.5">
        <label htmlFor="expense-notes" className="block text-xs font-medium text-slate-700">
          Notes <span className="font-normal text-slate-400">(optional)</span>
        </label>
        <textarea
          id="expense-notes"
          rows={2}
          maxLength={MAX_NOTES_LENGTH}
          disabled={isSubmitting}
          value={notes}
          onChange={(event) => {
            setNotes(event.target.value)
            if (errorMessage) setErrorMessage('')
          }}
          placeholder="Receipt reference, taxes, or split details..."
          className="w-full resize-none rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none disabled:bg-slate-50"
        />
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs leading-relaxed text-rose-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{errorMessage}</span>
        </div>
      )}

      <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:justify-end">
        <button
          type="button"
          disabled={isSubmitting}
          onClick={onClose}
          className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-emerald-400"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              {isEdit ? 'Saving...' : 'Adding...'}
            </>
          ) : isEdit ? (
            'Save changes'
          ) : (
            'Add expense'
          )}
        </button>
      </div>
    </form>
  )
}

export function ExpenseFormModal({
  isOpen,
  onClose,
  onSubmit,
  mode = 'create',
  initialExpense = null,
  groupName = '',
  members = [],
  categories = [],
  currentUserId = null,
}) {
  const [isSubmitting, setIsSubmitting] = useState(false)
  const isEdit = mode === 'edit'

  const handleClose = () => {
    if (!isSubmitting) {
      onClose()
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      closeDisabled={isSubmitting}
      maxWidthClass="max-w-2xl"
      title={isEdit ? 'Edit expense' : 'Add an expense'}
      description={
        groupName
          ? `${isEdit ? 'Update details' : 'Record a shared expense'} in "${groupName}".`
          : 'Configure payers and split participants.'
      }
    >
      {isOpen && (
        <ExpenseFormContent
          key={`${mode}-${initialExpense?.id ?? 'new'}-${initialExpense?.updated_at ?? ''}-${members.length}`}
          mode={mode}
          initialExpense={initialExpense}
          members={members}
          categories={categories}
          currentUserId={currentUserId}
          onSubmit={onSubmit}
          onClose={handleClose}
          onSubmittingChange={setIsSubmitting}
        />
      )}
    </Modal>
  )
}

import { useState } from 'react'
import { createExpense, updateExpense } from './api'
import {
  formatBps,
  formatPaise,
  paiseToRupeesInput,
  parsePercentToBps,
  parseRupeesToPaise,
} from './money'

const TOTAL_BPS = 10_000

function buildInitialState(members, currentUserId, editingExpense) {
  if (editingExpense) {
    const isEqual = editingExpense.split_type === 'equal'
    const exactInputs = {}
    if (!isEqual) {
      for (const split of editingExpense.splits) {
        exactInputs[split.user_id] = paiseToRupeesInput(split.amount_paise)
      }
    }

    return {
      description: editingExpense.description,
      amountInput: paiseToRupeesInput(editingExpense.amount_paise),
      paidBy: String(editingExpense.paid_by),
      splitType: isEqual ? 'equal' : 'exact',
      selectedIds: isEqual
        ? editingExpense.splits.map((s) => s.user_id)
        : members.map((m) => m.id),
      exactInputs,
      percentInputs: {},
    }
  }

  const defaultPayer =
    members.find((m) => m.id === currentUserId)?.id ?? members[0]?.id ?? ''

  return {
    description: '',
    amountInput: '',
    paidBy: defaultPayer === '' ? '' : String(defaultPayer),
    splitType: 'equal',
    selectedIds: members.map((m) => m.id),
    exactInputs: {},
    percentInputs: {},
  }
}

export default function ExpenseForm({
  groupId,
  token,
  members,
  currentUserId,
  editingExpense,
  onSaved,
  onCancelEdit,
  onUnauthorized,
}) {
  const initial = buildInitialState(members, currentUserId, editingExpense)
  const [description, setDescription] = useState(initial.description)
  const [amountInput, setAmountInput] = useState(initial.amountInput)
  const [paidBy, setPaidBy] = useState(initial.paidBy)
  const [splitType, setSplitType] = useState(initial.splitType)
  const [selectedIds, setSelectedIds] = useState(initial.selectedIds)
  const [exactInputs, setExactInputs] = useState(initial.exactInputs)
  const [percentInputs, setPercentInputs] = useState(initial.percentInputs)
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const isEditing = Boolean(editingExpense)
  const effectivePaidBy =
    members.some((m) => String(m.id) === paidBy)
      ? paidBy
      : members[0]
        ? String(members[0].id)
        : ''

  function toggleParticipant(userId) {
    setFormError('')
    setSelectedIds((prev) =>
      prev.includes(userId)
        ? prev.filter((id) => id !== userId)
        : [...prev, userId],
    )
  }

  function handleExactChange(userId, value) {
    setFormError('')
    setExactInputs((prev) => ({ ...prev, [userId]: value }))
  }

  function handlePercentChange(userId, value) {
    setFormError('')
    setPercentInputs((prev) => ({ ...prev, [userId]: value }))
  }

  function switchSplitType(nextType) {
    if (submitting || splitType === nextType) return
    setSplitType(nextType)
    setFormError('')
  }

  function getExactSummary() {
    const parsedAmount = parseRupeesToPaise(amountInput)
    if (parsedAmount.error || !parsedAmount.value) return null

    let sum = 0
    for (const member of members) {
      const raw = (exactInputs[member.id] ?? '').trim()
      if (!raw) continue
      const parsed = parseRupeesToPaise(raw)
      if (parsed.error) return { invalid: true }
      sum += parsed.value
    }
    return { invalid: false, remaining: parsedAmount.value - sum }
  }

  function getPercentSummary() {
    let sum = 0
    for (const member of members) {
      const raw = (percentInputs[member.id] ?? '').trim()
      if (!raw) continue
      const parsed = parsePercentToBps(raw)
      if (parsed.error) return { invalid: true }
      sum += parsed.value
    }
    return { invalid: false, remaining: TOTAL_BPS - sum }
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (submitting || members.length === 0) return

    const trimmedDescription = description.trim()
    if (!trimmedDescription) {
      setFormError('Description cannot be blank.')
      return
    }

    const parsedAmount = parseRupeesToPaise(amountInput)
    if (parsedAmount.error || parsedAmount.value <= 0) {
      setFormError(parsedAmount.error || 'Amount must be greater than ₹0.00.')
      return
    }

    const paidById = Number(effectivePaidBy)
    if (!Number.isInteger(paidById) || paidById <= 0) {
      setFormError('Please select who paid.')
      return
    }

    const payload = {
      description: trimmedDescription,
      amount_paise: parsedAmount.value,
      paid_by: paidById,
      split_type: splitType,
    }

    if (splitType === 'equal') {
      const validIds = selectedIds.filter((id) =>
        members.some((m) => m.id === id),
      )
      if (validIds.length === 0) {
        setFormError('Select at least one participant for an equal split.')
        return
      }
      payload.participant_ids = validIds
    } else if (splitType === 'exact') {
      const splits = []
      let sum = 0
      for (const member of members) {
        const raw = (exactInputs[member.id] ?? '').trim()
        if (!raw) {
          splits.push({ user_id: member.id, value: 0 })
          continue
        }
        const parsed = parseRupeesToPaise(raw)
        if (parsed.error) {
          setFormError(`${member.name}: ${parsed.error}`)
          return
        }
        sum += parsed.value
        splits.push({ user_id: member.id, value: parsed.value })
      }
      if (sum !== parsedAmount.value) {
        setFormError(
          `Exact shares sum to ${formatPaise(sum)}, expected ${formatPaise(parsedAmount.value)}.`,
        )
        return
      }
      payload.splits = splits
    } else {
      const splits = []
      let sumBps = 0
      for (const member of members) {
        const raw = (percentInputs[member.id] ?? '').trim()
        if (!raw) {
          splits.push({ user_id: member.id, value: 0 })
          continue
        }
        const parsed = parsePercentToBps(raw)
        if (parsed.error) {
          setFormError(`${member.name}: ${parsed.error}`)
          return
        }
        sumBps += parsed.value
        splits.push({ user_id: member.id, value: parsed.value })
      }
      if (sumBps !== TOTAL_BPS) {
        setFormError(
          `Percentages sum to ${formatBps(sumBps)}, expected 100.00%.`,
        )
        return
      }
      payload.splits = splits
    }

    setFormError('')
    setSubmitting(true)
    try {
      if (isEditing) {
        await updateExpense(groupId, editingExpense.id, payload, token)
      } else {
        await createExpense(groupId, payload, token)
      }
      onSaved()
    } catch (err) {
      if (err.status === 401) {
        onUnauthorized()
        return
      }
      setFormError(err.message || 'Could not save expense.')
    } finally {
      setSubmitting(false)
    }
  }

  const exactSummary = splitType === 'exact' ? getExactSummary() : null
  const percentSummary = splitType === 'percentage' ? getPercentSummary() : null

  return (
    <section className="card stack">
      <div className="row-between">
        <h2>{isEditing ? 'Edit Expense' : 'Add Expense'}</h2>
        {isEditing ? (
          <button
            type="button"
            className="secondary-btn"
            disabled={submitting}
            onClick={onCancelEdit}
          >
            Cancel
          </button>
        ) : null}
      </div>

      {isEditing && editingExpense.split_type === 'percentage' ? (
        <p className="hint">
          Original percentages are not stored; saved rupee amounts are loaded
          under Exact. Switch to Percentage to re-enter %.
        </p>
      ) : null}

      {formError ? (
        <p className="error" role="alert">
          {formError}
        </p>
      ) : null}

      <form onSubmit={handleSubmit} className="stack">
        <label className="field">
          <span>Description</span>
          <input
            type="text"
            placeholder="e.g., Mess dinner"
            maxLength={200}
            value={description}
            onChange={(e) => {
              setDescription(e.target.value)
              if (formError) setFormError('')
            }}
            disabled={submitting}
            required
          />
        </label>

        <div className="form-grid">
          <label className="field">
            <span>Amount (₹)</span>
            <input
              type="text"
              inputMode="decimal"
              placeholder="e.g., 450.50"
              value={amountInput}
              onChange={(e) => {
                setAmountInput(e.target.value)
                if (formError) setFormError('')
              }}
              disabled={submitting}
              required
            />
          </label>

          <label className="field">
            <span>Paid by</span>
            <select
              value={effectivePaidBy}
              onChange={(e) => {
                setPaidBy(e.target.value)
                if (formError) setFormError('')
              }}
              disabled={submitting}
            >
              {members.map((member) => (
                <option key={member.id} value={String(member.id)}>
                  {member.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="stack-sm">
          <span className="field-label">Split type</span>
          <div className="mode-toggle" role="group" aria-label="Split type">
            {[
              ['equal', 'Equal'],
              ['exact', 'Exact (₹)'],
              ['percentage', 'Percentage (%)'],
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={splitType === value}
                className={splitType === value ? 'tab active' : 'tab'}
                disabled={submitting}
                onClick={() => switchSplitType(value)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {splitType === 'equal' ? (
          <div className="stack-sm">
            <span className="hint">Select members sharing this expense:</span>
            {members.map((member) => (
              <label key={member.id} className="check-row">
                <input
                  type="checkbox"
                  checked={selectedIds.includes(member.id)}
                  onChange={() => toggleParticipant(member.id)}
                  disabled={submitting}
                />
                <span>{member.name}</span>
              </label>
            ))}
          </div>
        ) : null}

        {splitType === 'exact' ? (
          <div className="stack-sm">
            <div className="row-between">
              <span className="hint">Leave blank for ₹0.00</span>
              {exactSummary ? (
                exactSummary.invalid ? (
                  <span className="hint balance-neg">Invalid amount</span>
                ) : exactSummary.remaining === 0 ? (
                  <span className="hint balance-pos">Balanced!</span>
                ) : (
                  <span
                    className={`hint ${exactSummary.remaining > 0 ? '' : 'balance-neg'}`}
                  >
                    {exactSummary.remaining > 0
                      ? `Remaining: ${formatPaise(exactSummary.remaining)}`
                      : `Over by ${formatPaise(Math.abs(exactSummary.remaining))}`}
                  </span>
                )
              ) : null}
            </div>
            {members.map((member) => (
              <label key={member.id} className="split-row">
                <span>{member.name}</span>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={exactInputs[member.id] ?? ''}
                  onChange={(e) => handleExactChange(member.id, e.target.value)}
                  disabled={submitting}
                />
              </label>
            ))}
          </div>
        ) : null}

        {splitType === 'percentage' ? (
          <div className="stack-sm">
            <div className="row-between">
              <span className="hint">Leave blank for 0%</span>
              {percentSummary ? (
                percentSummary.invalid ? (
                  <span className="hint balance-neg">Invalid percentage</span>
                ) : percentSummary.remaining === 0 ? (
                  <span className="hint balance-pos">Balanced (100.00%)</span>
                ) : (
                  <span
                    className={`hint ${percentSummary.remaining > 0 ? '' : 'balance-neg'}`}
                  >
                    {percentSummary.remaining > 0
                      ? `Remaining: ${formatBps(percentSummary.remaining)}`
                      : `Over by ${formatBps(Math.abs(percentSummary.remaining))}`}
                  </span>
                )
              ) : null}
            </div>
            {members.map((member) => (
              <label key={member.id} className="split-row">
                <span>{member.name}</span>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="0"
                  value={percentInputs[member.id] ?? ''}
                  onChange={(e) =>
                    handlePercentChange(member.id, e.target.value)
                  }
                  disabled={submitting}
                />
              </label>
            ))}
          </div>
        ) : null}

        <button
          type="submit"
          className="primary-btn"
          disabled={submitting || members.length === 0}
        >
          {submitting
            ? isEditing
              ? 'Saving...'
              : 'Adding...'
            : isEditing
              ? 'Save Changes'
              : 'Add Expense'}
        </button>
      </form>
    </section>
  )
}

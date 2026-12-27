import { useMemo, useState } from 'react'
import { AlertCircle, ArrowRight, Info, Loader2 } from 'lucide-react'
import {
  formatPaise,
  paiseToRupeesInput,
  rupeesToPaise,
} from '../../utils/formatters'
import {
  SETTLEMENT_MODES,
  SETTLEMENT_ROLES,
  buildInitialSettlementFormState,
  canInitiateSettlement,
  deriveInitiatedByRoleFromFormState,
  normalizeUserId,
  transitionSettlementFormMode,
} from '../../utils/settlementPermissions'
import { Modal } from '../common/Modal'

const MAX_NOTES_LENGTH = 2000

function SettlementFormContent({
  members,
  balancesByUser,
  initialValues,
  currentUserId,
  isGroupAdmin,
  onSubmit,
  onClose,
  onSubmittingChange,
}) {
  const meId = normalizeUserId(currentUserId)

  // Single atomic state object so mode, onBehalfRole, payerId, and receiverId
  // can NEVER go out of sync for either regular members or group admins.
  const [formState, setFormState] = useState(() =>
    buildInitialSettlementFormState({
      initialValues,
      currentUserId: meId,
      isGroupAdmin,
      members,
      balancesByUser,
    }),
  )
  const [amountInput, setAmountInput] = useState(
    initialValues?.amount ? paiseToRupeesInput(initialValues.amount) : '',
  )
  const [notes, setNotes] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const { mode, onBehalfRole, payerId, receiverId } = formState
  const pIdNum = normalizeUserId(payerId)
  const rIdNum = normalizeUserId(receiverId)
  const amountPaise = rupeesToPaise(amountInput)
  const initiatedByRole = deriveInitiatedByRoleFromFormState(formState)
  const isOnBehalfMode = mode === SETTLEMENT_MODES.ON_BEHALF

  const handleModeSwitch = (nextMode) => {
    setErrorMessage('')
    setFormState((prev) =>
      transitionSettlementFormMode({
        prevState: prev,
        nextMode,
        currentUserId: meId,
        isGroupAdmin,
        members,
        balancesByUser,
      }),
    )
  }

  const pairDebtInfo = useMemo(() => {
    const pBal = pIdNum ? (balancesByUser[pIdNum]?.net_balance ?? 0) : 0
    const rBal = rIdNum ? (balancesByUser[rIdNum]?.net_balance ?? 0) : 0
    if (pBal < 0 && rBal > 0) {
      return { valid: true, maxAllowed: Math.min(-pBal, rBal) }
    }
    return { valid: false, maxAllowed: 0 }
  }, [balancesByUser, pIdNum, rIdNum])

  const confirmerName = useMemo(() => {
    const targetId = initiatedByRole === SETTLEMENT_ROLES.RECEIVER ? pIdNum : rIdNum
    const member = members.find((m) => normalizeUserId(m.user_id) === targetId)
    return (
      member?.name ||
      (initiatedByRole === SETTLEMENT_ROLES.RECEIVER ? 'the payer' : 'the receiver')
    )
  }, [initiatedByRole, pIdNum, rIdNum, members])

  const handleSubmit = async (event) => {
    event.preventDefault()
    setErrorMessage('')

    if (!pIdNum || !rIdNum) {
      setErrorMessage('Please select both a payer and a receiver.')
      return
    }
    if (pIdNum === rIdNum) {
      setErrorMessage('Payer and receiver must be different group members.')
      return
    }
    if (
      !canInitiateSettlement({
        currentUserId: meId,
        payerId: pIdNum,
        receiverId: rIdNum,
        isGroupAdmin,
      })
    ) {
      setErrorMessage(
        'Only the payer, the receiver, or a group admin can initiate a settlement.',
      )
      return
    }
    if (amountPaise === null || amountPaise <= 0) {
      setErrorMessage('Enter a valid amount greater than ₹0.00 (up to 2 decimal places).')
      return
    }
    if (!pairDebtInfo.valid) {
      setErrorMessage(
        'Select a member who owes money as payer and a member who is owed money as receiver.',
      )
      return
    }
    if (amountPaise > pairDebtInfo.maxAllowed) {
      setErrorMessage(
        `Amount cannot exceed the valid outstanding debt between these members (${formatPaise(pairDebtInfo.maxAllowed)}).`,
      )
      return
    }
    if (notes.length > MAX_NOTES_LENGTH) {
      setErrorMessage(`Notes must be ${MAX_NOTES_LENGTH} characters or fewer.`)
      return
    }

    const payload = {
      payer_id: pIdNum,
      receiver_id: rIdNum,
      amount: amountPaise,
      status: 'pending',
      initiated_by_role: initiatedByRole,
      notes: notes.trim() || null,
    }

    setIsSubmitting(true)
    onSubmittingChange(true)
    try {
      await onSubmit(payload)
    } catch (messageOrError) {
      setErrorMessage(
        typeof messageOrError === 'string'
          ? messageOrError
          : 'Unable to record settlement. Please try again.',
      )
    } finally {
      setIsSubmitting(false)
      onSubmittingChange(false)
    }
  }

  const payerLocked = mode === SETTLEMENT_MODES.PAYER
  const receiverLocked = mode === SETTLEMENT_MODES.RECEIVER

  const payerOptions = members.filter((m) => {
    const uid = normalizeUserId(m.user_id)
    if (receiverLocked) return uid !== meId
    if (isOnBehalfMode) return uid !== meId && uid !== rIdNum
    return true
  })

  const receiverOptions = members.filter((m) => {
    const uid = normalizeUserId(m.user_id)
    if (payerLocked) return uid !== meId
    if (isOnBehalfMode) return uid !== meId && uid !== pIdNum
    return true
  })

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {/* Mode selector */}
      <div className="space-y-1.5">
        <span className="block text-xs font-medium text-slate-700">
          Initiation mode
        </span>
        <div
          className={`grid gap-2 rounded-xl border border-slate-200 bg-slate-50 p-1 ${
            isGroupAdmin ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2'
          }`}
        >
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => handleModeSwitch(SETTLEMENT_MODES.PAYER)}
            className={`rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors ${
              mode === SETTLEMENT_MODES.PAYER
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-white hover:text-slate-900'
            }`}
          >
            I paid someone
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => handleModeSwitch(SETTLEMENT_MODES.RECEIVER)}
            className={`rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors ${
              mode === SETTLEMENT_MODES.RECEIVER
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-white hover:text-slate-900'
            }`}
          >
            I received a payment
          </button>
          {isGroupAdmin && (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => handleModeSwitch(SETTLEMENT_MODES.ON_BEHALF)}
              className={`rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors ${
                mode === SETTLEMENT_MODES.ON_BEHALF
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-white hover:text-slate-900'
              }`}
            >
              On behalf of others
            </button>
          )}
        </div>
      </div>

      {/* Explicit represented participant selector when admin acts on behalf */}
      {isOnBehalfMode && (
        <div className="space-y-1.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3">
          <span className="block text-xs font-medium text-amber-900">
            Which participant are you recording on behalf of?
          </span>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() =>
                setFormState((prev) => ({ ...prev, onBehalfRole: SETTLEMENT_ROLES.PAYER }))
              }
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                onBehalfRole === SETTLEMENT_ROLES.PAYER
                  ? 'border-amber-600 bg-amber-600 text-white'
                  : 'border-amber-200 bg-white text-amber-900 hover:bg-amber-50'
              }`}
            >
              Payer (receiver confirms)
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() =>
                setFormState((prev) => ({
                  ...prev,
                  onBehalfRole: SETTLEMENT_ROLES.RECEIVER,
                }))
              }
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                onBehalfRole === SETTLEMENT_ROLES.RECEIVER
                  ? 'border-amber-600 bg-amber-600 text-white'
                  : 'border-amber-200 bg-white text-amber-900 hover:bg-amber-50'
              }`}
            >
              Receiver (payer confirms)
            </button>
          </div>
        </div>
      )}

      <div className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs leading-relaxed text-sky-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
        <span>
          This record will start as <strong>Pending</strong>. Balances update only after{' '}
          <strong>{confirmerName}</strong> independently confirms it. An email notification will be sent automatically.
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
        <div className="space-y-1.5">
          <label htmlFor="settlement-payer" className="block text-xs font-medium text-slate-700">
            Payer (sending money) <span className="text-rose-500">*</span>
          </label>
          <select
            id="settlement-payer"
            disabled={isSubmitting || payerLocked}
            value={payerId}
            onChange={(event) => {
              const nextPayerId = event.target.value
              setFormState((prev) => ({ ...prev, payerId: nextPayerId }))
              if (errorMessage) setErrorMessage('')
            }}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none disabled:bg-slate-50 disabled:text-slate-600"
          >
            <option value="">Select payer</option>
            {payerOptions.map((member) => {
              const uid = normalizeUserId(member.user_id)
              const net = uid ? (balancesByUser[uid]?.net_balance ?? 0) : 0
              return (
                <option key={member.user_id} value={member.user_id}>
                  {member.name}
                  {uid === meId ? ' (You)' : ''}
                  {net < 0 ? ` — owes ${formatPaise(-net)}` : ''}
                </option>
              )
            })}
          </select>
        </div>

        <div className="hidden pb-2.5 text-slate-400 sm:block">
          <ArrowRight className="h-4 w-4" />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="settlement-receiver" className="block text-xs font-medium text-slate-700">
            Receiver (receiving money) <span className="text-rose-500">*</span>
          </label>
          <select
            id="settlement-receiver"
            disabled={isSubmitting || receiverLocked}
            value={receiverId}
            onChange={(event) => {
              const nextReceiverId = event.target.value
              setFormState((prev) => ({ ...prev, receiverId: nextReceiverId }))
              if (errorMessage) setErrorMessage('')
            }}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none disabled:bg-slate-50 disabled:text-slate-600"
          >
            <option value="">Select receiver</option>
            {receiverOptions.map((member) => {
              const uid = normalizeUserId(member.user_id)
              const net = uid ? (balancesByUser[uid]?.net_balance ?? 0) : 0
              return (
                <option key={member.user_id} value={member.user_id}>
                  {member.name}
                  {uid === meId ? ' (You)' : ''}
                  {net > 0 ? ` — owed ${formatPaise(net)}` : ''}
                </option>
              )
            })}
          </select>
        </div>
      </div>

      {payerId && receiverId && pIdNum !== rIdNum && (
        <div
          className={`rounded-lg border px-3 py-2 text-xs ${
            pairDebtInfo.valid
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-amber-200 bg-amber-50 text-amber-800'
          }`}
        >
          {pairDebtInfo.valid ? (
            <div className="flex items-center justify-between gap-2">
              <span>
                Maximum valid settlement: <strong>{formatPaise(pairDebtInfo.maxAllowed)}</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  setAmountInput(paiseToRupeesInput(pairDebtInfo.maxAllowed))
                  setErrorMessage('')
                }}
                className="font-semibold underline hover:text-emerald-950"
              >
                Use max
              </button>
            </div>
          ) : (
            <span>
              No direct outstanding debt in this direction. Choose a debtor as payer and a creditor as receiver.
            </span>
          )}
        </div>
      )}

      <div className="space-y-1.5">
        <label htmlFor="settlement-amount" className="block text-xs font-medium text-slate-700">
          Amount (₹) <span className="text-rose-500">*</span>
        </label>
        <div className="relative">
          <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-sm text-slate-400">
            ₹
          </span>
          <input
            id="settlement-amount"
            type="text"
            inputMode="decimal"
            disabled={isSubmitting}
            value={amountInput}
            onChange={(event) => {
              setAmountInput(event.target.value)
              if (errorMessage) setErrorMessage('')
            }}
            placeholder="500.00"
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-3.5 pl-8 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="settlement-notes" className="block text-xs font-medium text-slate-700">
          Notes <span className="font-normal text-slate-400">(optional)</span>
        </label>
        <textarea
          id="settlement-notes"
          rows={2}
          maxLength={MAX_NOTES_LENGTH}
          disabled={isSubmitting}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          placeholder="e.g., UPI transaction ID, cash handover..."
          className="w-full resize-none rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none"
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
              Recording...
            </>
          ) : initiatedByRole === SETTLEMENT_ROLES.RECEIVER ? (
            'Record Payment Received'
          ) : (
            'Record Payment Sent'
          )}
        </button>
      </div>
    </form>
  )
}

export function SettlementFormModal({
  isOpen,
  onClose,
  onSubmit,
  groupId = '',
  groupName = '',
  members = [],
  balances = [],
  initialValues = null,
  currentUserId = null,
  isGroupAdmin = false,
}) {
  const [isSubmitting, setIsSubmitting] = useState(false)

  const balancesByUser = useMemo(() => {
    const map = {}
    for (const item of balances) {
      const uid = normalizeUserId(item.user_id)
      if (uid) map[uid] = item
    }
    return map
  }, [balances])

  const handleClose = () => {
    if (!isSubmitting) onClose()
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      closeDisabled={isSubmitting}
      maxWidthClass="max-w-lg"
      title="Record Settlement"
      description={
        groupName
          ? `Initiate a pending settlement inside "${groupName}" for independent confirmation.`
          : 'Initiate a pending settlement for independent confirmation.'
      }
    >
      {isOpen && (
        <SettlementFormContent
          key={`${groupId}-${currentUserId ?? ''}-${initialValues?.mode ?? ''}-${initialValues?.payer_id ?? ''}-${initialValues?.receiver_id ?? ''}-${initialValues?.amount ?? ''}-${isGroupAdmin}`}
          members={members}
          balancesByUser={balancesByUser}
          initialValues={initialValues}
          currentUserId={currentUserId}
          isGroupAdmin={isGroupAdmin}
          onSubmit={onSubmit}
          onClose={handleClose}
          onSubmittingChange={setIsSubmitting}
        />
      )}
    </Modal>
  )
}

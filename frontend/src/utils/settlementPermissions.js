/**
 * Centralized settlement permission & atomic form-state helpers used across all
 * frontend settlement entry points (BalancesPage, SettlementsPage, SettlementFormModal).
 *
 * NOTE: These helpers drive UX visibility and atomic form state only.
 * The FastAPI backend independently enforces all authorization, initiation
 * resolution, and confirmation rules.
 */

export const SETTLEMENT_ROLES = {
  PAYER: 'payer',
  RECEIVER: 'receiver',
}

export const SETTLEMENT_MODES = {
  PAYER: 'payer', // Current user paid someone else
  RECEIVER: 'receiver', // Current user received a payment from someone else
  ON_BEHALF: 'on_behalf', // Admin recording between two other members
}

export function normalizeUserId(value) {
  if (value === null || value === undefined || value === '') return null
  const num = Number(value)
  if (!Number.isSafeInteger(num) || num <= 0) return null
  return num
}

export function normalizeRole(value) {
  return String(value ?? '').trim().toLowerCase()
}

export function isGroupAdminRole(groupDetail, selectedGroupId) {
  const detailGroupId = normalizeUserId(groupDetail?.id)
  const targetGroupId = normalizeUserId(selectedGroupId)
  if (!detailGroupId || !targetGroupId || detailGroupId !== targetGroupId) {
    return false
  }
  return normalizeRole(groupDetail?.my_role) === 'admin'
}

export function canOpenSettlementModal({
  myNetBalance,
  isGroupAdmin,
  hasOutstandingDebts,
}) {
  if (!hasOutstandingDebts) return false
  return Boolean(isGroupAdmin || Number(myNetBalance ?? 0) !== 0)
}

export function canInitiateDebtSuggestion({
  suggestion,
  currentUserId,
  isGroupAdmin,
}) {
  if (isGroupAdmin) return true
  const meId = normalizeUserId(currentUserId)
  if (!meId || !suggestion) return false
  return (
    normalizeUserId(suggestion.from_user_id) === meId ||
    normalizeUserId(suggestion.to_user_id) === meId
  )
}

export function getDebtSuggestionActionLabel({ suggestion, currentUserId }) {
  const meId = normalizeUserId(currentUserId)
  if (
    meId &&
    normalizeUserId(suggestion?.to_user_id) === meId &&
    normalizeUserId(suggestion?.from_user_id) !== meId
  ) {
    return 'Record Received'
  }
  return 'Settle Up'
}

export function buildSuggestionPrefill({ suggestion, currentUserId }) {
  if (!suggestion) return null
  const meId = normalizeUserId(currentUserId)
  const payerId = normalizeUserId(suggestion.from_user_id)
  const receiverId = normalizeUserId(suggestion.to_user_id)

  if (meId && payerId === meId) {
    return {
      mode: SETTLEMENT_MODES.PAYER,
      payer_id: payerId,
      receiver_id: receiverId,
      amount: suggestion.amount,
      initiated_by_role: SETTLEMENT_ROLES.PAYER,
    }
  }
  if (meId && receiverId === meId) {
    return {
      mode: SETTLEMENT_MODES.RECEIVER,
      payer_id: payerId,
      receiver_id: receiverId,
      amount: suggestion.amount,
      initiated_by_role: SETTLEMENT_ROLES.RECEIVER,
    }
  }
  return {
    mode: SETTLEMENT_MODES.ON_BEHALF,
    payer_id: payerId,
    receiver_id: receiverId,
    amount: suggestion.amount,
    initiated_by_role: SETTLEMENT_ROLES.PAYER,
  }
}

export function canInitiateSettlement({
  currentUserId,
  payerId,
  receiverId,
  isGroupAdmin,
}) {
  if (isGroupAdmin) return true
  const meId = normalizeUserId(currentUserId)
  const pId = normalizeUserId(payerId)
  const rId = normalizeUserId(receiverId)
  if (!meId || !pId || !rId) return false
  return meId === pId || meId === rId
}

function findFirstDebtor(members, balancesByUser, excludeId = null) {
  const match = members.find((m) => {
    const uid = normalizeUserId(m.user_id)
    if (!uid || (excludeId && uid === excludeId)) return false
    return (balancesByUser[uid]?.net_balance ?? 0) < 0
  })
  return match ? String(match.user_id) : ''
}

function findFirstCreditor(members, balancesByUser, excludeId = null) {
  const match = members.find((m) => {
    const uid = normalizeUserId(m.user_id)
    if (!uid || (excludeId && uid === excludeId)) return false
    return (balancesByUser[uid]?.net_balance ?? 0) > 0
  })
  return match ? String(match.user_id) : ''
}

/**
 * Compute initial atomic form state: `{ mode, onBehalfRole, payerId, receiverId }`.
 * Guarantees `payerId` and `receiverId` always match the selected mode.
 */
export function buildInitialSettlementFormState({
  initialValues,
  currentUserId,
  isGroupAdmin,
  members = [],
  balancesByUser = {},
}) {
  const meId = normalizeUserId(currentUserId)
  const prePayer = normalizeUserId(initialValues?.payer_id)
  const preReceiver = normalizeUserId(initialValues?.receiver_id)

  if (prePayer && preReceiver) {
    if (meId && prePayer === meId) {
      return {
        mode: SETTLEMENT_MODES.PAYER,
        onBehalfRole: SETTLEMENT_ROLES.PAYER,
        payerId: String(meId),
        receiverId: String(preReceiver),
      }
    }
    if (meId && preReceiver === meId) {
      return {
        mode: SETTLEMENT_MODES.RECEIVER,
        onBehalfRole: SETTLEMENT_ROLES.RECEIVER,
        payerId: String(prePayer),
        receiverId: String(meId),
      }
    }
    if (isGroupAdmin) {
      return {
        mode: SETTLEMENT_MODES.ON_BEHALF,
        onBehalfRole:
          initialValues?.initiated_by_role === SETTLEMENT_ROLES.RECEIVER
            ? SETTLEMENT_ROLES.RECEIVER
            : SETTLEMENT_ROLES.PAYER,
        payerId: String(prePayer),
        receiverId: String(preReceiver),
      }
    }
  }

  const myNet = meId ? (balancesByUser[meId]?.net_balance ?? 0) : 0
  if (myNet > 0 && meId) {
    return {
      mode: SETTLEMENT_MODES.RECEIVER,
      onBehalfRole: SETTLEMENT_ROLES.RECEIVER,
      payerId: findFirstDebtor(members, balancesByUser, meId),
      receiverId: String(meId),
    }
  }
  if (myNet < 0 && meId) {
    return {
      mode: SETTLEMENT_MODES.PAYER,
      onBehalfRole: SETTLEMENT_ROLES.PAYER,
      payerId: String(meId),
      receiverId: findFirstCreditor(members, balancesByUser, meId),
    }
  }
  if (isGroupAdmin) {
    const payerId = findFirstDebtor(members, balancesByUser, meId)
    const receiverId = findFirstCreditor(
      members,
      balancesByUser,
      normalizeUserId(payerId) || meId,
    )
    return {
      mode: SETTLEMENT_MODES.ON_BEHALF,
      onBehalfRole: SETTLEMENT_ROLES.PAYER,
      payerId,
      receiverId,
    }
  }
  return {
    mode: SETTLEMENT_MODES.PAYER,
    onBehalfRole: SETTLEMENT_ROLES.PAYER,
    payerId: meId ? String(meId) : '',
    receiverId: findFirstCreditor(members, balancesByUser, meId),
  }
}

/**
 * Atomically transition form mode (`payer`, `receiver`, `on_behalf`) so
 * `mode`, `payerId`, and `receiverId` can NEVER fall out of sync for either
 * regular members or group admins.
 */
export function transitionSettlementFormMode({
  prevState,
  nextMode,
  currentUserId,
  isGroupAdmin,
  members = [],
  balancesByUser = {},
}) {
  const meId = normalizeUserId(currentUserId)

  if (nextMode === SETTLEMENT_MODES.PAYER && meId) {
    const prevPayerNum = normalizeUserId(prevState?.payerId)
    const prevReceiverNum = normalizeUserId(prevState?.receiverId)
    const candidateReceiver =
      prevReceiverNum && prevReceiverNum !== meId
        ? String(prevReceiverNum)
        : prevPayerNum && prevPayerNum !== meId
          ? String(prevPayerNum)
          : findFirstCreditor(members, balancesByUser, meId)
    return {
      mode: SETTLEMENT_MODES.PAYER,
      onBehalfRole: SETTLEMENT_ROLES.PAYER,
      payerId: String(meId),
      receiverId: candidateReceiver,
    }
  }

  if (nextMode === SETTLEMENT_MODES.RECEIVER && meId) {
    const prevPayerNum = normalizeUserId(prevState?.payerId)
    const prevReceiverNum = normalizeUserId(prevState?.receiverId)
    const candidatePayer =
      prevPayerNum && prevPayerNum !== meId
        ? String(prevPayerNum)
        : prevReceiverNum && prevReceiverNum !== meId
          ? String(prevReceiverNum)
          : findFirstDebtor(members, balancesByUser, meId)
    return {
      mode: SETTLEMENT_MODES.RECEIVER,
      onBehalfRole: SETTLEMENT_ROLES.RECEIVER,
      payerId: candidatePayer,
      receiverId: String(meId),
    }
  }

  if (nextMode === SETTLEMENT_MODES.ON_BEHALF && isGroupAdmin) {
    const payerId = findFirstDebtor(members, balancesByUser, meId)
    const receiverId = findFirstCreditor(
      members,
      balancesByUser,
      normalizeUserId(payerId) || meId,
    )
    return {
      mode: SETTLEMENT_MODES.ON_BEHALF,
      onBehalfRole: SETTLEMENT_ROLES.PAYER,
      payerId,
      receiverId,
    }
  }

  return prevState
}

/**
 * Derive the `initiated_by_role` payload field directly from atomic form state.
 */
export function deriveInitiatedByRoleFromFormState(formState) {
  if (formState?.mode === SETTLEMENT_MODES.RECEIVER) {
    return SETTLEMENT_ROLES.RECEIVER
  }
  if (formState?.mode === SETTLEMENT_MODES.ON_BEHALF) {
    return formState.onBehalfRole === SETTLEMENT_ROLES.RECEIVER
      ? SETTLEMENT_ROLES.RECEIVER
      : SETTLEMENT_ROLES.PAYER
  }
  return SETTLEMENT_ROLES.PAYER
}

export function canConfirmSettlement({ settlement, currentUserId }) {
  const meId = normalizeUserId(currentUserId)
  if (!meId || !settlement || settlement.status !== 'pending') return false
  const creatorId = normalizeUserId(settlement.created_by)
  if (creatorId && creatorId === meId) return false

  const expectedConfirmerId = normalizeUserId(settlement.expected_confirmer_id)
  if (expectedConfirmerId) {
    return expectedConfirmerId === meId
  }

  return settlement.initiated_by_role === SETTLEMENT_ROLES.RECEIVER
    ? normalizeUserId(settlement.payer_id) === meId
    : normalizeUserId(settlement.receiver_id) === meId
}

export function canCancelPendingSettlement({
  settlement,
  currentUserId,
  isGroupAdmin,
}) {
  if (!settlement || settlement.status !== 'pending') return false
  if (isGroupAdmin) return true
  const meId = normalizeUserId(currentUserId)
  if (!meId) return false
  return (
    normalizeUserId(settlement.payer_id) === meId ||
    normalizeUserId(settlement.receiver_id) === meId
  )
}

export function getExpectedConfirmerName(settlement) {
  if (!settlement) return 'the other participant'
  if (settlement.initiated_by_role === SETTLEMENT_ROLES.RECEIVER) {
    return settlement.payer_name || 'the payer'
  }
  return settlement.receiver_name || 'the receiver'
}

export function getSettlementAttribution(settlement) {
  if (!settlement?.created_by_name) return ''
  const creatorId = normalizeUserId(settlement.created_by)
  const payerId = normalizeUserId(settlement.payer_id)
  const receiverId = normalizeUserId(settlement.receiver_id)
  const recordedOnBehalf =
    creatorId !== null && creatorId !== payerId && creatorId !== receiverId

  if (recordedOnBehalf) {
    const targetName =
      settlement.initiated_by_role === SETTLEMENT_ROLES.RECEIVER
        ? settlement.receiver_name
        : settlement.payer_name
    return `Recorded by ${settlement.created_by_name} on behalf of ${targetName}`
  }

  const roleLabel =
    settlement.initiated_by_role === SETTLEMENT_ROLES.RECEIVER
      ? 'receiver'
      : 'payer'
  return `Initiated by ${settlement.created_by_name} (${roleLabel})`
}

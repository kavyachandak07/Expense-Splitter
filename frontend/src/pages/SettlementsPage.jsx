import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  ArrowLeftRight,
  ArrowRight,
  Ban,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Users,
  X,
} from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { Badge } from '../components/common/Badge'
import { ConfirmDialog } from '../components/common/ConfirmDialog'
import { EmptyState } from '../components/common/EmptyState'
import { Modal } from '../components/common/Modal'
import { PageHeader } from '../components/common/PageHeader'
import { StatCard } from '../components/common/StatCard'
import { SettlementFormModal } from '../components/settlements/SettlementFormModal'
import { useAuth } from '../hooks/useAuth'
import { balanceService } from '../services/balanceService'
import { groupService } from '../services/groupService'
import { settlementService } from '../services/settlementService'
import { APP_ROUTES } from '../utils/constants'
import { extractApiErrorMessage } from '../utils/errors'
import { formatDate, formatPaise } from '../utils/formatters'
import {
  canCancelPendingSettlement,
  canConfirmSettlement as canConfirmSettlementRule,
  canOpenSettlementModal,
  getExpectedConfirmerName,
  getSettlementAttribution,
  isGroupAdminRole,
  normalizeUserId,
} from '../utils/settlementPermissions'

const PAGE_SIZE = 10

const STATUS_BADGE = {
  pending: { label: 'Pending', variant: 'warning' },
  completed: { label: 'Completed', variant: 'brand' },
  cancelled: { label: 'Cancelled', variant: 'danger' },
}

export function SettlementsPage() {
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const initialUrlGroupId = searchParams.get('groupId')

  const [groups, setGroups] = useState([])
  const [isLoadingGroups, setIsLoadingGroups] = useState(true)
  const [groupsError, setGroupsError] = useState('')

  const [selectedGroupId, setSelectedGroupId] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [page, setPage] = useState(1)

  const [groupDetail, setGroupDetail] = useState(null)
  const [balancesData, setBalancesData] = useState(null)
  const [settlementData, setSettlementData] = useState({
    items: [],
    total: 0,
    page: 1,
    page_size: PAGE_SIZE,
    total_pages: 0,
  })
  const [isLoadingData, setIsLoadingData] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [dataError, setDataError] = useState('')
  const [statusMessage, setStatusMessage] = useState('')

  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [confirmAction, setConfirmAction] = useState(null) // { type: 'complete'|'cancel', settlement }
  const [cancellationReason, setCancellationReason] = useState('')
  const [actionError, setActionError] = useState('')
  const [isActionLoading, setIsActionLoading] = useState(false)

  const loadGroups = useCallback(async () => {
    setIsLoadingGroups(true)
    setGroupsError('')
    try {
      const list = await groupService.listGroups()
      const safeGroups = Array.isArray(list) ? list : []
      setGroups(safeGroups)
      if (
        initialUrlGroupId &&
        safeGroups.some((g) => String(g.id) === String(initialUrlGroupId))
      ) {
        setSelectedGroupId(String(initialUrlGroupId))
      } else if (safeGroups.length > 0) {
        setSelectedGroupId(String(safeGroups[0].id))
      } else {
        setSelectedGroupId('')
      }
    } catch (error) {
      setGroupsError(extractApiErrorMessage(error, 'Unable to load your groups.'))
    } finally {
      setIsLoadingGroups(false)
    }
  }, [initialUrlGroupId])

  useEffect(() => {
    let cancelled = false
    const init = async () => {
      try {
        const list = await groupService.listGroups()
        if (cancelled) return
        const safeGroups = Array.isArray(list) ? list : []
        setGroups(safeGroups)
        setGroupsError('')
        if (
          initialUrlGroupId &&
          safeGroups.some((g) => String(g.id) === String(initialUrlGroupId))
        ) {
          setSelectedGroupId(String(initialUrlGroupId))
        } else if (safeGroups.length > 0) {
          setSelectedGroupId(String(safeGroups[0].id))
        } else {
          setSelectedGroupId('')
        }
      } catch (error) {
        if (!cancelled) {
          setGroupsError(extractApiErrorMessage(error, 'Unable to load your groups.'))
        }
      } finally {
        if (!cancelled) setIsLoadingGroups(false)
      }
    }
    init()
    return () => {
      cancelled = true
    }
  }, [initialUrlGroupId])

  const fetchSettlementData = useCallback(
    async ({ silent = false, targetPage = page } = {}) => {
      if (!selectedGroupId) return
      if (silent) setIsRefreshing(true)
      else setIsLoadingData(true)
      setDataError('')
      try {
        const [detail, bal, list] = await Promise.all([
          groupService.getGroup(selectedGroupId),
          balanceService.getGroupBalances(selectedGroupId),
          settlementService.listGroupSettlements(selectedGroupId, {
            status: statusFilter,
            page: targetPage,
            pageSize: PAGE_SIZE,
          }),
        ])
        setGroupDetail(detail)
        setBalancesData(bal)
        setSettlementData(list)
      } catch (error) {
        setDataError(
          extractApiErrorMessage(error, 'Unable to load settlements for this group.'),
        )
      } finally {
        setIsLoadingData(false)
        setIsRefreshing(false)
      }
    },
    [selectedGroupId, statusFilter, page],
  )

  useEffect(() => {
    if (isLoadingGroups || !selectedGroupId) return undefined
    let cancelled = false
    const load = async () => {
      setIsLoadingData(true)
      setDataError('')
      try {
        const [detail, bal, list] = await Promise.all([
          groupService.getGroup(selectedGroupId),
          balanceService.getGroupBalances(selectedGroupId),
          settlementService.listGroupSettlements(selectedGroupId, {
            status: statusFilter,
            page,
            pageSize: PAGE_SIZE,
          }),
        ])
        if (!cancelled) {
          setGroupDetail(detail)
          setBalancesData(bal)
          setSettlementData(list)
        }
      } catch (error) {
        if (!cancelled) {
          setDataError(
            extractApiErrorMessage(error, 'Unable to load settlements for this group.'),
          )
        }
      } finally {
        if (!cancelled) setIsLoadingData(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [isLoadingGroups, selectedGroupId, statusFilter, page])

  const meId = normalizeUserId(user?.id)
  const isGroupAdmin = isGroupAdminRole(groupDetail, selectedGroupId)
  const myBalance = useMemo(
    () => balancesData?.members?.find((m) => normalizeUserId(m.user_id) === meId) ?? null,
    [balancesData, meId],
  )
  const canConfirmSettlement = useCallback(
    (s) => canConfirmSettlementRule({ settlement: s, currentUserId: meId }),
    [meId],
  )
  const canCancelPending = useCallback(
    (s) =>
      canCancelPendingSettlement({
        settlement: s,
        currentUserId: meId,
        isGroupAdmin,
      }),
    [isGroupAdmin, meId],
  )

  const outstandingTotal = useMemo(
    () =>
      (balancesData?.members || [])
        .filter((m) => m.net_balance > 0)
        .reduce((sum, m) => sum + m.net_balance, 0),
    [balancesData],
  )
  const canRecordSettlement =
    !isLoadingData &&
    Boolean(balancesData) &&
    canOpenSettlementModal({
      myNetBalance: myBalance?.net_balance ?? 0,
      isGroupAdmin,
      hasOutstandingDebts: outstandingTotal > 0,
    })

  const handleGroupChange = (event) => {
    const nextId = event.target.value
    setSelectedGroupId(nextId)
    setGroupDetail(null)
    setBalancesData(null)
    setSettlementData({
      items: [],
      total: 0,
      page: 1,
      page_size: PAGE_SIZE,
      total_pages: 0,
    })
    setStatusFilter('')
    setPage(1)
    setStatusMessage('')
    if (nextId) setSearchParams({ groupId: nextId }, { replace: true })
    else setSearchParams({}, { replace: true })
  }

  const handleCreateSettlement = async (payload) => {
    try {
      const created = await settlementService.createSettlement(selectedGroupId, payload)
      setIsCreateOpen(false)
      const awaitingName =
        Number(created.expected_confirmer_id) === Number(created.payer_id)
          ? created.payer_name
          : created.receiver_name
      setStatusMessage(
        `Created pending settlement of ${formatPaise(created.amount)}. Waiting for ${awaitingName} to confirm.`,
      )
      setPage(1)
      await fetchSettlementData({ silent: true, targetPage: 1 })
    } catch (error) {
      throw extractApiErrorMessage(error, 'Failed to record settlement.')
    }
  }

  const handleConfirmAction = async () => {
    if (!confirmAction) return
    const { type, settlement } = confirmAction
    setActionError('')
    setIsActionLoading(true)
    try {
      if (type === 'complete') {
        await settlementService.updateSettlement(settlement.id, {
          status: 'completed',
        })
        setStatusMessage(
          `Marked settlement of ${formatPaise(settlement.amount)} (${settlement.payer_name} → ${settlement.receiver_name}) as completed.`,
        )
      } else if (type === 'cancel') {
        const trimmedReason = cancellationReason.trim()
        await settlementService.updateSettlement(settlement.id, {
          status: 'cancelled',
          ...(trimmedReason ? { cancellation_reason: trimmedReason } : {}),
        })
        setStatusMessage(
          `Cancelled pending settlement of ${formatPaise(settlement.amount)}. Record preserved in history.`,
        )
      }
      setConfirmAction(null)
      setCancellationReason('')
      await fetchSettlementData({ silent: true, targetPage: page })
    } catch (error) {
      setActionError(
        extractApiErrorMessage(error, 'Unable to update settlement. Please try again.'),
      )
    } finally {
      setIsActionLoading(false)
    }
  }

  const confirmDialogConfig = useMemo(() => {
    if (!confirmAction) return null
    const { type, settlement } = confirmAction
    const descBase = `${settlement.payer_name} → ${settlement.receiver_name} (${formatPaise(settlement.amount)})`
    if (type === 'complete') {
      const isReceiverInitiated = settlement.initiated_by_role === 'receiver'
      return {
        title: isReceiverInitiated ? 'Confirm payment sent' : 'Confirm receipt of payment',
        description: isReceiverInitiated
          ? `Confirm that you actually paid ${descBase}? Once confirmed, this settlement becomes immutable and group balances will update immediately.`
          : `Confirm that you actually received ${descBase}? Once confirmed, this settlement becomes immutable and group balances will update immediately.`,
        confirmLabel: isReceiverInitiated ? 'Confirm Payment Sent' : 'Confirm Receipt',
        variant: 'primary',
      }
    }
    return null
  }, [confirmAction])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settlements"
        description="Record repayments, confirm pending transfers, and review settlement history with full audit preservation."
        actions={
          selectedGroupId ? (
            <button
              type="button"
              disabled={!canRecordSettlement}
              onClick={() => {
                setStatusMessage('')
                setIsCreateOpen(true)
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-3.5 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              <Plus className="h-4 w-4" />
              Record Settlement
            </button>
          ) : null
        }
      />

      {statusMessage && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{statusMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMessage('')}
            aria-label="Dismiss notification"
            className="rounded-lg p-1 text-emerald-700 hover:bg-emerald-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {isLoadingGroups ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-16 text-center">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
          <p className="mt-3 text-sm font-medium text-slate-700">Loading your groups...</p>
        </div>
      ) : groupsError ? (
        <div
          role="alert"
          className="flex flex-col items-center justify-center rounded-xl border border-rose-200 bg-rose-50/70 px-6 py-12 text-center"
        >
          <AlertCircle className="mb-2 h-6 w-6 text-rose-600" />
          <p className="text-sm font-medium text-rose-900">{groupsError}</p>
          <button
            type="button"
            onClick={loadGroups}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700"
          >
            <RefreshCw className="h-4 w-4" />
            Try again
          </button>
        </div>
      ) : groups.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No groups yet"
          description="Create a group and add expenses before recording settlements."
          action={
            <Link
              to={APP_ROUTES.GROUPS}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" />
              Go to Groups
            </Link>
          }
        />
      ) : (
        <>
          {/* Summary cards */}
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard
              title="Pending Settlements"
              value={String(balancesData?.pending_settlement_count ?? 0)}
              subtitle="Awaiting confirmation (no balance effect)"
              icon={Clock}
            />
            <StatCard
              title="Completed Settlements"
              value={String(balancesData?.completed_settlement_count ?? 0)}
              subtitle="Applied to final balances"
              icon={CheckCircle2}
            />
            <StatCard
              title="Outstanding Balance"
              value={formatPaise(outstandingTotal)}
              subtitle="Remaining unpaid in group"
              icon={ArrowLeftRight}
            />
          </div>

          {/* Filters */}
          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="flex items-center gap-2">
                <label htmlFor="settlement-group-select" className="shrink-0 text-xs font-medium text-slate-500">
                  Group
                </label>
                <select
                  id="settlement-group-select"
                  value={selectedGroupId}
                  onChange={handleGroupChange}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none sm:w-56"
                >
                  {groups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="settlement-status-filter" className="shrink-0 text-xs font-medium text-slate-500">
                  Status
                </label>
                <select
                  id="settlement-status-filter"
                  value={statusFilter}
                  onChange={(event) => {
                    setStatusFilter(event.target.value)
                    setPage(1)
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none sm:w-40"
                >
                  <option value="">All Statuses</option>
                  <option value="pending">Pending</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                to={`${APP_ROUTES.BALANCES}?groupId=${selectedGroupId}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                View Balances
              </Link>
              <button
                type="button"
                disabled={isLoadingData || isRefreshing}
                onClick={() => fetchSettlementData({ silent: true })}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </div>

          {/* Settlement history */}
          {isLoadingData ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-16 text-center">
              <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
              <p className="mt-3 text-sm font-medium text-slate-700">Loading settlement history...</p>
            </div>
          ) : dataError ? (
            <div
              role="alert"
              className="flex flex-col items-center justify-center rounded-xl border border-rose-200 bg-rose-50/70 px-6 py-12 text-center"
            >
              <AlertCircle className="mb-2 h-6 w-6 text-rose-600" />
              <p className="text-sm font-medium text-rose-900">{dataError}</p>
              <button
                type="button"
                onClick={() => fetchSettlementData()}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700"
              >
                <RefreshCw className="h-4 w-4" />
                Try again
              </button>
            </div>
          ) : settlementData.items.length === 0 ? (
            <EmptyState
              icon={ArrowLeftRight}
              title={statusFilter ? `No ${statusFilter} settlements` : 'No settlements recorded yet'}
              description={
                statusFilter
                  ? 'Try clearing the status filter to see all settlement history.'
                  : 'Record a payment from the Balances page or use the Record Settlement button above.'
              }
              action={
                statusFilter ? (
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter('')
                      setPage(1)
                    }}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Clear filter
                  </button>
                ) : canRecordSettlement ? (
                  <button
                    type="button"
                    onClick={() => setIsCreateOpen(true)}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-700"
                  >
                    <Plus className="h-4 w-4" />
                    Record First Settlement
                  </button>
                ) : null
              }
            />
          ) : (
            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
              <ul className="divide-y divide-slate-100">
                {settlementData.items.map((settlement) => {
                  const badgeMeta = STATUS_BADGE[settlement.status] || STATUS_BADGE.pending
                  const canConfirm = canConfirmSettlement(settlement)
                  const canCancel = canCancelPending(settlement)
                  const attribution = getSettlementAttribution(settlement)
                  const expectedConfirmerName = getExpectedConfirmerName(settlement)
                  return (
                    <li
                      key={settlement.id}
                      className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="font-semibold text-slate-900">
                            {settlement.payer_name}
                          </span>
                          <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                          <span className="font-semibold text-slate-900">
                            {settlement.receiver_name}
                          </span>
                          <Badge variant={badgeMeta.variant}>{badgeMeta.label}</Badge>
                          {settlement.status === 'completed' && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                              <Lock className="h-3 w-3" />
                              Immutable
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="h-3.5 w-3.5 text-slate-400" />
                            Created {formatDate(settlement.created_at)}
                          </span>
                          {attribution && <span>{attribution}</span>}
                          {settlement.notes && (
                            <span className="truncate italic text-slate-600">
                              &ldquo;{settlement.notes}&rdquo;
                            </span>
                          )}
                        </div>
                        {settlement.status === 'completed' && (
                          <p className="text-[11px] font-medium text-emerald-700">
                            Confirmed
                            {settlement.confirmed_by_name
                              ? ` by ${settlement.confirmed_by_name}`
                              : ''}
                            {settlement.confirmed_at || settlement.settled_at
                              ? ` on ${formatDate(settlement.confirmed_at || settlement.settled_at)}`
                              : ''}
                          </p>
                        )}
                        {settlement.status === 'cancelled' && (
                          <div className="space-y-0.5 text-[11px] text-rose-700">
                            <p className="font-medium">
                              Cancelled
                              {settlement.cancelled_by_name
                                ? ` by ${settlement.cancelled_by_name}`
                                : ''}
                              {settlement.cancelled_at
                                ? ` on ${formatDate(settlement.cancelled_at)}`
                                : ''}
                            </p>
                            {settlement.cancellation_reason && (
                              <p className="text-slate-600">
                                Reason: {settlement.cancellation_reason}
                              </p>
                            )}
                          </div>
                        )}
                        {settlement.status === 'pending' && !canConfirm && (
                          <p className="text-[11px] font-medium text-amber-700">
                            Awaiting{' '}
                            {settlement.initiated_by_role === 'receiver'
                              ? `${expectedConfirmerName} to confirm payment sent`
                              : `${expectedConfirmerName} to confirm receipt`}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
                        <span className="text-base font-bold text-slate-900">
                          {formatPaise(settlement.amount)}
                        </span>
                        {settlement.status === 'pending' && (canConfirm || canCancel) && (
                          <div className="flex items-center gap-1.5">
                            {canConfirm && (
                              <button
                                type="button"
                                onClick={() => {
                                  setActionError('')
                                  setConfirmAction({ type: 'complete', settlement })
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {settlement.initiated_by_role === 'receiver'
                                  ? 'Confirm Paid'
                                  : 'Confirm Receipt'}
                              </button>
                            )}
                            {canCancel && (
                              <button
                                type="button"
                                onClick={() => {
                                  setActionError('')
                                  setCancellationReason('')
                                  setConfirmAction({ type: 'cancel', settlement })
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                <Ban className="h-3.5 w-3.5" />
                                Cancel
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>

              {settlementData.total_pages > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 bg-slate-50/70 px-5 py-3 text-xs text-slate-600">
                  <span>
                    Page <strong>{settlementData.page}</strong> of{' '}
                    <strong>{settlementData.total_pages}</strong> ({settlementData.total} total)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={page >= settlementData.total_pages}
                      onClick={() => setPage((p) => Math.min(settlementData.total_pages, p + 1))}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      Next
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}
        </>
      )}

      <SettlementFormModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onSubmit={handleCreateSettlement}
        groupId={selectedGroupId}
        groupName={groupDetail?.name || ''}
        members={groupDetail?.members || []}
        balances={balancesData?.members || []}
        currentUserId={user?.id}
        isGroupAdmin={isGroupAdmin}
      />

      {confirmAction?.type === 'complete' && confirmDialogConfig && (
        <ConfirmDialog
          isOpen
          onClose={() => {
            setConfirmAction(null)
            setActionError('')
          }}
          onConfirm={handleConfirmAction}
          title={confirmDialogConfig.title}
          description={confirmDialogConfig.description}
          confirmLabel={confirmDialogConfig.confirmLabel}
          variant={confirmDialogConfig.variant}
          isLoading={isActionLoading}
          errorMessage={actionError}
        />
      )}

      <Modal
        isOpen={confirmAction?.type === 'cancel'}
        onClose={() => {
          if (!isActionLoading) {
            setConfirmAction(null)
            setCancellationReason('')
            setActionError('')
          }
        }}
        closeDisabled={isActionLoading}
        maxWidthClass="max-w-md"
        title="Cancel pending settlement"
        description={
          confirmAction?.settlement
            ? `Cancel ${confirmAction.settlement.payer_name} → ${confirmAction.settlement.receiver_name} (${formatPaise(confirmAction.settlement.amount)})? This record will remain preserved permanently as cancelled.`
            : ''
        }
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="settlement-cancel-reason"
              className="block text-xs font-medium text-slate-700"
            >
              Cancellation reason <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <textarea
              id="settlement-cancel-reason"
              rows={2}
              maxLength={2000}
              disabled={isActionLoading}
              value={cancellationReason}
              onChange={(event) => setCancellationReason(event.target.value)}
              placeholder="e.g., Entered wrong amount or payment not sent..."
              className="w-full resize-none rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 focus:outline-none disabled:bg-slate-50"
            />
          </div>

          {actionError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs leading-relaxed text-rose-900"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{actionError}</span>
            </div>
          )}

          <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={isActionLoading}
              onClick={() => {
                setConfirmAction(null)
                setCancellationReason('')
                setActionError('')
              }}
              className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              Keep pending
            </button>
            <button
              type="button"
              disabled={isActionLoading}
              onClick={handleConfirmAction}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-rose-700 disabled:bg-rose-400"
            >
              {isActionLoading && <Loader2 className="h-4 w-4 animate-spin" />}
              Cancel Settlement
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Loader2,
  Plus,
  RefreshCw,
  Scale,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { Badge } from '../components/common/Badge'
import { EmptyState } from '../components/common/EmptyState'
import { PageHeader } from '../components/common/PageHeader'
import { StatCard } from '../components/common/StatCard'
import { SettlementFormModal } from '../components/settlements/SettlementFormModal'
import { useAuth } from '../hooks/useAuth'
import { balanceService } from '../services/balanceService'
import { groupService } from '../services/groupService'
import { settlementService } from '../services/settlementService'
import { APP_ROUTES } from '../utils/constants'
import { extractApiErrorMessage } from '../utils/errors'
import { formatPaise, getInitials } from '../utils/formatters'
import {
  buildSuggestionPrefill,
  canInitiateDebtSuggestion,
  canOpenSettlementModal,
  getDebtSuggestionActionLabel,
  isGroupAdminRole,
  normalizeUserId,
} from '../utils/settlementPermissions'

function getStatusMeta(status) {
  if (status === 'creditor') return { label: 'Gets back', variant: 'brand' }
  if (status === 'debtor') return { label: 'Owes', variant: 'danger' }
  return { label: 'Settled', variant: 'neutral' }
}

export function BalancesPage() {
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const initialUrlGroupId = searchParams.get('groupId')

  const [groups, setGroups] = useState([])
  const [isLoadingGroups, setIsLoadingGroups] = useState(true)
  const [groupsError, setGroupsError] = useState('')

  const [selectedGroupId, setSelectedGroupId] = useState('')
  const [balancesData, setBalancesData] = useState(null)
  const [debtsData, setDebtsData] = useState(null)
  const [groupDetail, setGroupDetail] = useState(null)
  const [isLoadingData, setIsLoadingData] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [dataError, setDataError] = useState('')
  const [statusMessage, setStatusMessage] = useState('')

  const [settlePrefill, setSettlePrefill] = useState(null)
  const [isSettleOpen, setIsSettleOpen] = useState(false)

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
        if (!cancelled) {
          setIsLoadingGroups(false)
        }
      }
    }
    init()
    return () => {
      cancelled = true
    }
  }, [initialUrlGroupId])

  const fetchBalanceData = useCallback(
    async ({ silent = false } = {}) => {
      if (!selectedGroupId) return
      if (silent) setIsRefreshing(true)
      else setIsLoadingData(true)
      setDataError('')
      try {
        const [detail, bal, debts] = await Promise.all([
          groupService.getGroup(selectedGroupId),
          balanceService.getGroupBalances(selectedGroupId),
          balanceService.getGroupDebts(selectedGroupId),
        ])
        setGroupDetail(detail)
        setBalancesData(bal)
        setDebtsData(debts)
      } catch (error) {
        setDataError(
          extractApiErrorMessage(error, 'Unable to calculate balances for this group.'),
        )
      } finally {
        setIsLoadingData(false)
        setIsRefreshing(false)
      }
    },
    [selectedGroupId],
  )

  useEffect(() => {
    if (isLoadingGroups || !selectedGroupId) return undefined
    let cancelled = false
    const load = async () => {
      setIsLoadingData(true)
      setDataError('')
      try {
        const [detail, bal, debts] = await Promise.all([
          groupService.getGroup(selectedGroupId),
          balanceService.getGroupBalances(selectedGroupId),
          balanceService.getGroupDebts(selectedGroupId),
        ])
        if (!cancelled) {
          setGroupDetail(detail)
          setBalancesData(bal)
          setDebtsData(debts)
        }
      } catch (error) {
        if (!cancelled) {
          setDataError(
            extractApiErrorMessage(error, 'Unable to calculate balances for this group.'),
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
  }, [isLoadingGroups, selectedGroupId])

  const meId = normalizeUserId(user?.id)
  const myBalance = useMemo(
    () => balancesData?.members?.find((m) => normalizeUserId(m.user_id) === meId) ?? null,
    [balancesData, meId],
  )
  const isGroupAdmin = isGroupAdminRole(groupDetail, selectedGroupId)
  const myNet = myBalance?.net_balance ?? 0
  const canRecordAnySettlement =
    !isLoadingData &&
    Boolean(balancesData) &&
    canOpenSettlementModal({
      myNetBalance: myNet,
      isGroupAdmin,
      hasOutstandingDebts: !debtsData?.is_settled,
    })

  const handleGroupChange = (event) => {
    const nextId = event.target.value
    setSelectedGroupId(nextId)
    setGroupDetail(null)
    setBalancesData(null)
    setDebtsData(null)
    setStatusMessage('')
    if (nextId) setSearchParams({ groupId: nextId }, { replace: true })
    else setSearchParams({}, { replace: true })
  }

  const handleOpenSettle = (suggestion = null) => {
    setSettlePrefill(buildSuggestionPrefill({ suggestion, currentUserId: meId }))
    setIsSettleOpen(true)
  }

  const handleCreateSettlement = async (payload) => {
    try {
      const created = await settlementService.createSettlement(selectedGroupId, payload)
      setIsSettleOpen(false)
      setSettlePrefill(null)
      const awaitingName =
        Number(created.expected_confirmer_id) === Number(created.payer_id)
          ? created.payer_name
          : created.receiver_name
      setStatusMessage(
        `Recorded pending settlement of ${formatPaise(created.amount)} (${created.payer_name} → ${created.receiver_name}). Waiting for ${awaitingName} to confirm.`,
      )
      await fetchBalanceData({ silent: true })
    } catch (error) {
      throw extractApiErrorMessage(error, 'Failed to record settlement.')
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Balances"
        description="Live net positions and simplified debt suggestions computed dynamically from expenses and completed settlements."
        badge={
          balancesData ? (
            <Badge variant={debtsData?.is_settled ? 'brand' : 'info'}>
              {debtsData?.is_settled ? 'All Settled' : `${debtsData?.transaction_count || 0} Suggested Transfers`}
            </Badge>
          ) : null
        }
        actions={
          selectedGroupId ? (
            <button
              type="button"
              disabled={!canRecordAnySettlement}
              onClick={() => handleOpenSettle(null)}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-3.5 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              <ArrowLeftRight className="h-4 w-4" />
              Settle Up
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
          <h2 className="text-base font-semibold text-rose-950">Unable to load balances</h2>
          <p className="mt-1 text-sm text-rose-800">{groupsError}</p>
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
          description="Create a group and log expenses to calculate member balances and simplified debts."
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
          {/* Group selector toolbar */}
          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              <label htmlFor="balance-group-select" className="shrink-0 text-xs font-medium text-slate-500">
                Group
              </label>
              <select
                id="balance-group-select"
                value={selectedGroupId}
                onChange={handleGroupChange}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none sm:w-64"
              >
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to={`${APP_ROUTES.SETTLEMENTS}?groupId=${selectedGroupId}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                Settlement History
              </Link>
              <button
                type="button"
                disabled={isLoadingData || isRefreshing}
                onClick={() => fetchBalanceData({ silent: true })}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </div>

          {isLoadingData ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-16 text-center">
              <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
              <p className="mt-3 text-sm font-medium text-slate-700">Calculating balances...</p>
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
                onClick={() => fetchBalanceData()}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700"
              >
                <RefreshCw className="h-4 w-4" />
                Try again
              </button>
            </div>
          ) : balancesData && debtsData ? (
            <>
              {/* Summary stats */}
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard
                  title="Total Group Spend"
                  value={formatPaise(balancesData.total_group_spend)}
                  subtitle={`${balancesData.expense_count} ${balancesData.expense_count === 1 ? 'expense' : 'expenses'} recorded`}
                  icon={Wallet}
                />
                <StatCard
                  title="Your Net Balance"
                  value={formatPaise(Math.abs(myNet))}
                  subtitle={
                    myNet > 0
                      ? 'You should receive money'
                      : myNet < 0
                        ? 'You owe money'
                        : 'You are settled up'
                  }
                  icon={myNet > 0 ? ArrowDownLeft : myNet < 0 ? ArrowUpRight : Scale}
                  badge={
                    <Badge
                      variant={myNet > 0 ? 'brand' : myNet < 0 ? 'danger' : 'neutral'}
                    >
                      {myNet > 0 ? 'Gets back' : myNet < 0 ? 'Owes' : 'Settled'}
                    </Badge>
                  }
                />
                <StatCard
                  title="Outstanding Debts"
                  value={formatPaise(debtsData.total_outstanding_amount)}
                  subtitle={`${debtsData.transaction_count} simplified ${debtsData.transaction_count === 1 ? 'transfer' : 'transfers'}`}
                  icon={ArrowLeftRight}
                />
                <StatCard
                  title="Settlement Activity"
                  value={String(balancesData.completed_settlement_count)}
                  subtitle={`Completed (${balancesData.pending_settlement_count} pending)`}
                  icon={CheckCircle2}
                />
              </div>

              {/* Simplified Debt Suggestions */}
              <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200/80 px-5 py-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold text-slate-900">
                        Suggested Payments (Unpaid Debts)
                      </h2>
                      <Badge variant="warning">Suggested only</Badge>
                      {debtsData.suggestions.length > 0 && (
                        <Badge variant={debtsData.exact_optimal ? 'brand' : 'info'}>
                          {debtsData.exact_optimal ? 'Minimum transfers' : 'Simplified (large group)'}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {debtsData.note}
                    </p>
                  </div>
                </div>

                {debtsData.suggestions.length === 0 ? (
                  <div className="px-5 py-10 text-center">
                    <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-600" />
                    <p className="mt-2 text-sm font-semibold text-slate-900">
                      Everyone is settled up
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      There are no outstanding unpaid balances in this group.
                    </p>
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {debtsData.suggestions.map((suggestion) => (
                      <li
                        key={`${suggestion.from_user_id}-${suggestion.to_user_id}`}
                        className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex flex-wrap items-center gap-2.5 text-sm">
                          <span className="font-semibold text-rose-700">
                            {suggestion.from_user_name}
                            {suggestion.from_user_id === user?.id ? ' (You)' : ''}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-600">
                            owes
                            <ArrowRight className="h-3 w-3" />
                          </span>
                          <span className="font-semibold text-emerald-700">
                            {suggestion.to_user_name}
                            {suggestion.to_user_id === user?.id ? ' (You)' : ''}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-4 sm:justify-end">
                          <span className="text-base font-bold text-slate-900">
                            {formatPaise(suggestion.amount)}
                          </span>
                          {canInitiateDebtSuggestion({
                            suggestion,
                            currentUserId: meId,
                            isGroupAdmin,
                          }) ? (
                            <button
                              type="button"
                              onClick={() => handleOpenSettle(suggestion)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white shadow-xs transition-colors hover:bg-emerald-700"
                            >
                              <ArrowLeftRight className="h-3.5 w-3.5" />
                              {getDebtSuggestionActionLabel({
                                suggestion,
                                currentUserId: meId,
                              })}
                            </button>
                          ) : (
                            <span className="text-xs text-slate-500">
                              Between {suggestion.from_user_name} &amp; {suggestion.to_user_name}
                            </span>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Individual Member Balances */}
              <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 px-5 py-4">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">Member Balances</h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Net = Total Paid − Total Owed + Completed Settlements Paid − Completed Settlements Received
                    </p>
                  </div>
                  <Badge variant={balancesData.balance_sum_check === 0 ? 'brand' : 'danger'}>
                    Sum Check: {formatPaise(balancesData.balance_sum_check)}
                  </Badge>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] text-left text-sm">
                    <thead className="border-b border-slate-200/80 bg-slate-50 text-xs font-semibold text-slate-600">
                      <tr>
                        <th className="px-5 py-3">Member</th>
                        <th className="px-4 py-3 text-right">Total Paid</th>
                        <th className="px-4 py-3 text-right">Total Owed</th>
                        <th className="px-4 py-3 text-right">Settled Out / In</th>
                        <th className="px-4 py-3 text-right">Net Balance</th>
                        <th className="px-5 py-3 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {balancesData.members.map((member) => {
                        const statusMeta = getStatusMeta(member.status)
                        const isYou = member.user_id === user?.id
                        return (
                          <tr key={member.user_id} className="hover:bg-slate-50/70">
                            <td className="px-5 py-3.5">
                              <div className="flex items-center gap-3">
                                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">
                                  {getInitials(member.name)}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-medium text-slate-900">{member.name}</span>
                                    {isYou && <Badge variant="info">You</Badge>}
                                    {!member.is_current_member && (
                                      <Badge variant="neutral">Former</Badge>
                                    )}
                                  </div>
                                  <p className="truncate text-xs text-slate-500">{member.email}</p>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-right font-medium text-slate-700">
                              {formatPaise(member.total_paid)}
                            </td>
                            <td className="px-4 py-3.5 text-right font-medium text-slate-700">
                              {formatPaise(member.total_owed)}
                            </td>
                            <td className="px-4 py-3.5 text-right text-xs text-slate-500">
                              {formatPaise(member.settlements_paid)} / {formatPaise(member.settlements_received)}
                            </td>
                            <td
                              className={`px-4 py-3.5 text-right font-bold ${
                                member.net_balance > 0
                                  ? 'text-emerald-700'
                                  : member.net_balance < 0
                                    ? 'text-rose-700'
                                    : 'text-slate-600'
                              }`}
                            >
                              {member.net_balance > 0 ? '+' : ''}
                              {formatPaise(member.net_balance)}
                            </td>
                            <td className="px-5 py-3.5 text-right">
                              <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          ) : null}
        </>
      )}

      <SettlementFormModal
        isOpen={isSettleOpen}
        onClose={() => {
          setIsSettleOpen(false)
          setSettlePrefill(null)
        }}
        onSubmit={handleCreateSettlement}
        groupId={selectedGroupId}
        groupName={groupDetail?.name || ''}
        members={groupDetail?.members || []}
        balances={balancesData?.members || []}
        initialValues={settlePrefill}
        currentUserId={user?.id}
        isGroupAdmin={isGroupAdmin}
      />
    </div>
  )
}

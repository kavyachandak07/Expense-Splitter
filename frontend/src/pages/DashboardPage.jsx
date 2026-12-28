import { useEffect, useState } from 'react'
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Layers,
  Loader2,
  Receipt,
  Scale,
  Users,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { Badge } from '../components/common/Badge'
import { EmptyState } from '../components/common/EmptyState'
import { PageHeader } from '../components/common/PageHeader'
import { StatCard } from '../components/common/StatCard'
import { useAuth } from '../hooks/useAuth'
import { balanceService } from '../services/balanceService'
import { groupService } from '../services/groupService'
import { APP_ROUTES } from '../utils/constants'
import { extractApiErrorMessage } from '../utils/errors'
import { formatPaise } from '../utils/formatters'

const MILESTONES = [
  {
    title: 'Authentication & Password Reset',
    detail: 'JWT sessions, Argon2id hashing, and Resend reset tokens active.',
    done: true,
  },
  {
    title: 'Group & Expense Management',
    detail: 'CRUD, multi-payer, and equal/percentage/custom paise splits live.',
    done: true,
  },
  {
    title: 'Balances & Debt Simplification',
    detail: 'Dynamic zero-sum balances and unpaid transfer suggestions active.',
    done: true,
  },
  {
    title: 'Settlements & Audit History',
    detail: 'Pending, completed, and reversible settlements integrated.',
    done: true,
  },
]

export function DashboardPage() {
  const { user, isAuthenticated } = useAuth()
  const [groupSummaries, setGroupSummaries] = useState([])
  const [totals, setTotals] = useState({
    netBalance: 0,
    totalSpend: 0,
    owedToYou: 0,
    youOwe: 0,
    pendingSettlements: 0,
  })
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    let cancelled = false

    const loadDashboard = async () => {
      if (!isAuthenticated) {
        setIsLoading(false)
        return
      }
      setIsLoading(true)
      setErrorMessage('')
      try {
        const groups = await groupService.listGroups()
        const safeGroups = Array.isArray(groups) ? groups : []

        const balanceResults = await Promise.all(
          safeGroups.map(async (group) => {
            const bal = await balanceService.getGroupBalances(group.id)
            const mine = bal.members.find((m) => m.user_id === user?.id)
            return {
              group,
              totalSpend: bal.total_group_spend,
              expenseCount: bal.expense_count,
              pendingSettlements: bal.pending_settlement_count,
              myNetBalance: mine?.net_balance ?? 0,
            }
          }),
        )

        if (cancelled) return

        let netBalance = 0
        let totalSpend = 0
        let owedToYou = 0
        let youOwe = 0
        let pendingSettlements = 0

        for (const item of balanceResults) {
          netBalance += item.myNetBalance
          totalSpend += item.totalSpend
          pendingSettlements += item.pendingSettlements
          if (item.myNetBalance > 0) owedToYou += item.myNetBalance
          if (item.myNetBalance < 0) youOwe += -item.myNetBalance
        }

        setGroupSummaries(balanceResults)
        setTotals({ netBalance, totalSpend, owedToYou, youOwe, pendingSettlements })
      } catch (error) {
        if (!cancelled) {
          setErrorMessage(
            extractApiErrorMessage(error, 'Unable to load dashboard summary.'),
          )
        }
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    }

    loadDashboard()
    return () => {
      cancelled = true
    }
  }, [isAuthenticated, user?.id])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description={
          isAuthenticated && user?.name
            ? `Welcome back, ${user.name}. Live summary across your shared groups, expenses, and settlements.`
            : 'Consolidated overview of your shared groups, net balances, and recent activity.'
        }
        badge={
          <Badge variant={isAuthenticated ? 'brand' : 'info'}>
            {isAuthenticated ? 'Live Ledger' : 'Foundation Ready'}
          </Badge>
        }
        actions={
          <>
            <Link
              to={APP_ROUTES.EXPENSES}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs transition-colors hover:bg-slate-50"
            >
              <Receipt className="h-4 w-4 text-slate-500" />
              Expenses
            </Link>
            <Link
              to={APP_ROUTES.BALANCES}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-3.5 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-emerald-700"
            >
              View Balances
              <ArrowRight className="h-4 w-4" />
            </Link>
          </>
        }
      />

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Metric Cards */}
      <section aria-label="Summary metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Net Balance"
          value={isLoading ? '—' : formatPaise(totals.netBalance)}
          subtitle={
            totals.netBalance > 0
              ? 'Net receivable across groups'
              : totals.netBalance < 0
                ? 'Net payable across groups'
                : 'Settled across all groups'
          }
          icon={Scale}
          badge={
            !isLoading ? (
              <Badge
                variant={
                  totals.netBalance > 0
                    ? 'brand'
                    : totals.netBalance < 0
                      ? 'danger'
                      : 'neutral'
                }
              >
                {totals.netBalance > 0 ? 'Positive' : totals.netBalance < 0 ? 'Owes' : 'Settled'}
              </Badge>
            ) : null
          }
        />
        <StatCard
          title="Total Group Spend"
          value={isLoading ? '—' : formatPaise(totals.totalSpend)}
          subtitle={`Across ${groupSummaries.length} ${groupSummaries.length === 1 ? 'group' : 'groups'}`}
          icon={Receipt}
        />
        <StatCard
          title="You Are Owed"
          value={isLoading ? '—' : formatPaise(totals.owedToYou)}
          subtitle="From creditor groups"
          icon={ArrowDownLeft}
        />
        <StatCard
          title="You Owe"
          value={isLoading ? '—' : formatPaise(totals.youOwe)}
          subtitle={`${totals.pendingSettlements} pending settlements`}
          icon={ArrowUpRight}
        />
      </section>

      {/* Main Content Grid */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Your Groups &amp; Positions</h2>
                <p className="text-xs text-slate-500">
                  Live balance per group computed from expenses and completed settlements.
                </p>
              </div>
              <Link
                to={APP_ROUTES.GROUPS}
                className="text-xs font-medium text-emerald-700 hover:text-emerald-800"
              >
                Manage Groups &rarr;
              </Link>
            </div>

            {isLoading ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
                <p className="mt-2 text-xs text-slate-500">Syncing live balances...</p>
              </div>
            ) : groupSummaries.length === 0 ? (
              <EmptyState
                icon={Users}
                title="No groups yet"
                description="Create your first group to start tracking shared expenses, balances, and settlements."
                action={
                  <Link
                    to={APP_ROUTES.GROUPS}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
                  >
                    Create Group
                  </Link>
                }
              />
            ) : (
              <ul className="divide-y divide-slate-100">
                {groupSummaries.map(({ group, totalSpend, expenseCount, myNetBalance }) => (
                  <li
                    key={group.id}
                    className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <Link
                        to={`${APP_ROUTES.GROUPS}/${group.id}`}
                        className="truncate text-sm font-semibold text-slate-900 hover:text-emerald-700"
                      >
                        {group.name}
                      </Link>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {group.member_count} {group.member_count === 1 ? 'member' : 'members'} &middot; {expenseCount} {expenseCount === 1 ? 'expense' : 'expenses'} &middot; {formatPaise(totalSpend)} spend
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
                      <span
                        className={`text-sm font-bold ${
                          myNetBalance > 0
                            ? 'text-emerald-700'
                            : myNetBalance < 0
                              ? 'text-rose-700'
                              : 'text-slate-600'
                        }`}
                      >
                        {myNetBalance > 0 ? '+' : ''}
                        {formatPaise(myNetBalance)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Link
                          to={`${APP_ROUTES.EXPENSES}?groupId=${group.id}`}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                        >
                          Expenses
                        </Link>
                        <Link
                          to={`${APP_ROUTES.BALANCES}?groupId=${group.id}`}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50"
                        >
                          Balances
                        </Link>
                        <Link
                          to={`${APP_ROUTES.SETTLEMENTS}?groupId=${group.id}`}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                        >
                          <ArrowLeftRight className="inline h-3 w-3" />
                        </Link>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Status Card */}
        <aside className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <Layers className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Core Modules Active</h2>
              <p className="text-xs text-slate-500">Live ledger integration</p>
            </div>
          </div>

          <ul className="mt-4 space-y-4">
            {MILESTONES.map((step) => (
              <li key={step.title} className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <div className="space-y-0.5">
                  <p className="text-sm font-medium text-slate-900">{step.title}</p>
                  <p className="text-xs leading-relaxed text-slate-500">{step.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </div>
  )
}

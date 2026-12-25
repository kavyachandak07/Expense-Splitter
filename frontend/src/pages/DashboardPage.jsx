import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Circle,
  Clock,
  Layers,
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
import { APP_ROUTES } from '../utils/constants'
import { formatCurrency } from '../utils/formatters'

const MILESTONES = [
  {
    title: 'Backend Auth & Group APIs',
    detail: 'FastAPI JWT auth and group management routes verified.',
    done: true,
  },
  {
    title: 'Frontend Application Shell',
    detail: 'Responsive layout, Tailwind design tokens, Axios client, and router ready.',
    done: true,
  },
  {
    title: 'Authentication & Protected Routes',
    detail: 'Registration, login, session persistence via /auth/me, and route protection active.',
    done: true,
  },
  {
    title: 'Group Management & Expense Splits',
    detail: 'Connect live group CRUD screens, expense logging, and settlements.',
    done: false,
  },
]

export function DashboardPage() {
  const { user, isAuthenticated } = useAuth()

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description={
          isAuthenticated && user?.name
            ? `Welcome back, ${user.name}. Consolidated overview of your shared groups, net balances, and activity.`
            : 'Consolidated overview of your shared groups, net balances, and recent activity.'
        }
        badge={<Badge variant={isAuthenticated ? 'brand' : 'info'}>{isAuthenticated ? 'Session Active' : 'Foundation Ready'}</Badge>}
        actions={
          <>
            <Link
              to={APP_ROUTES.GROUPS}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs transition-colors hover:bg-slate-50"
            >
              <Users className="h-4 w-4 text-slate-500" />
              View Groups
            </Link>
            <Link
              to={isAuthenticated ? APP_ROUTES.SETTINGS : APP_ROUTES.LOGIN}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-3.5 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-emerald-700"
            >
              {isAuthenticated ? 'Account Settings' : 'Connect Account'}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </>
        }
      />

      {/* Metric Cards */}
      <section aria-label="Summary metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Net Balance"
          value={formatCurrency(0)}
          subtitle="Awaiting live ledger sync"
          icon={Scale}
          badge={<Badge variant="neutral">Baseline</Badge>}
        />
        <StatCard
          title="Total Group Spend"
          value={formatCurrency(0)}
          subtitle="Expense endpoints pending"
          icon={Receipt}
          badge={<Badge variant="warning">Planned</Badge>}
        />
        <StatCard
          title="You Are Owed"
          value={formatCurrency(0)}
          subtitle="Across active circles"
          icon={ArrowDownLeft}
          badge={<Badge variant="brand">Ready</Badge>}
        />
        <StatCard
          title="You Owe"
          value={formatCurrency(0)}
          subtitle="Pending settlements"
          icon={ArrowUpRight}
          badge={<Badge variant="neutral">Baseline</Badge>}
        />
      </section>

      {/* Main Content Grid */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Recent Ledger Activity</h2>
                <p className="text-xs text-slate-500">
                  Shared expenses and settlements will stream here once connected.
                </p>
              </div>
              <Link
                to={APP_ROUTES.EXPENSES}
                className="text-xs font-medium text-emerald-700 hover:text-emerald-800"
              >
                Expenses &rarr;
              </Link>
            </div>

            <EmptyState
              icon={Clock}
              title="No synced expenses yet"
              description="Expense creation and split calculations are intentionally deferred until the next backend phase. This shell is ready for live transaction rows."
              badge={<Badge variant="warning">Awaiting Expense APIs</Badge>}
            />
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Active Groups</h2>
                <p className="text-xs text-slate-500">
                  Backend endpoints for /api/v1/groups/ are available for incremental integration.
                </p>
              </div>
              <Link
                to={APP_ROUTES.GROUPS}
                className="text-xs font-medium text-emerald-700 hover:text-emerald-800"
              >
                Manage Groups &rarr;
              </Link>
            </div>

            <EmptyState
              icon={Users}
              title="Connect groups workspace"
              description="Sign in during the next integration milestone to load your groups, member rosters, and circle roles from FastAPI."
              badge={<Badge variant="brand">Group API Ready</Badge>}
            />
          </section>
        </div>

        {/* Integration Roadmap Card */}
        <aside className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <Layers className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Integration Checklist</h2>
              <p className="text-xs text-slate-500">Incremental frontend rollout</p>
            </div>
          </div>

          <ul className="mt-4 space-y-4">
            {MILESTONES.map((step) => (
              <li key={step.title} className="flex items-start gap-3">
                {step.done ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" />
                )}
                <div className="space-y-0.5">
                  <p
                    className={`text-sm font-medium ${
                      step.done ? 'text-slate-900' : 'text-slate-700'
                    }`}
                  >
                    {step.title}
                  </p>
                  <p className="text-xs leading-relaxed text-slate-500">{step.detail}</p>
                </div>
              </li>
            ))}
          </ul>

          <div className="mt-6 rounded-xl border border-slate-200/80 bg-slate-50 p-3.5">
            <p className="text-xs font-medium text-slate-800">Next recommended step</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Bind the Groups workspace to <code className="rounded bg-white px-1 py-0.5 text-[11px] text-slate-700">/api/v1/groups/</code>, then implement expense and settlement endpoints.
            </p>
          </div>
        </aside>
      </div>
    </div>
  )
}

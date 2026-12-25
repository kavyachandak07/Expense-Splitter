import {
  ArrowLeftRight,
  BarChart3,
  LayoutDashboard,
  LogIn,
  LogOut,
  Receipt,
  Scale,
  Settings,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import { APP_ROUTES, NAV_ITEMS } from '../../utils/constants'
import { getInitials } from '../../utils/formatters'

const NAV_ICON_MAP = {
  dashboard: LayoutDashboard,
  groups: Users,
  expenses: Receipt,
  balances: Scale,
  settlements: ArrowLeftRight,
  analytics: BarChart3,
  settings: Settings,
}

const STATUS_BADGE_MAP = {
  'api-ready': { label: 'API Ready', classes: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  planned: { label: 'Soon', classes: 'bg-slate-100 text-slate-500 ring-slate-200' },
}

function SidebarContent({ onNavigate, onCloseMobile }) {
  const navigate = useNavigate()
  const { user, isAuthenticated, logout } = useAuth()

  const displayName = user?.name || user?.full_name || user?.email || 'Workspace Preview'
  const displaySubtitle = isAuthenticated
    ? user?.email || 'Authenticated session'
    : 'Not signed in'

  const handleLogout = () => {
    logout()
    if (onNavigate) onNavigate()
    navigate(APP_ROUTES.LOGIN, { replace: true, state: null })
  }

  return (
    <div className="flex h-full flex-col bg-white border-r border-slate-200/90">
      {/* Brand header */}
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200/80 px-5">
        <Link
          to={APP_ROUTES.DASHBOARD}
          onClick={onNavigate}
          className="flex items-center gap-2.5 focus:outline-none"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
            <Wallet className="h-5 w-5" />
          </div>
          <div className="leading-tight">
            <span className="block text-sm font-semibold tracking-tight text-slate-900">
              Expense Splitter
            </span>
            <span className="block text-[11px] font-medium text-slate-500">
              Shared Ledger
            </span>
          </div>
        </Link>

        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700 lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto px-3 py-4">
        <p className="mb-2 px-3 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
          Workspace
        </p>
        <ul className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = NAV_ICON_MAP[item.id] || LayoutDashboard
            const statusMeta = STATUS_BADGE_MAP[item.status]
            return (
              <li key={item.id}>
                <NavLink
                  to={item.path}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    `group flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-200/80'
                        : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span className="flex items-center gap-3">
                        <Icon
                          className={`h-[18px] w-[18px] shrink-0 transition-colors ${
                            isActive
                              ? 'text-emerald-600'
                              : 'text-slate-400 group-hover:text-slate-600'
                          }`}
                        />
                        <span>{item.label}</span>
                      </span>
                      {statusMeta && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-medium ring-1 ring-inset ${statusMeta.classes}`}
                        >
                          {statusMeta.label}
                        </span>
                      )}
                    </>
                  )}
                </NavLink>
              </li>
            )
          })}
        </ul>
      </nav>

      {/* User profile footer */}
      <div className="border-t border-slate-200/80 p-3">
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">
              {getInitials(displayName)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-slate-900">{displayName}</p>
              <p className="truncate text-xs text-slate-500">{displaySubtitle}</p>
            </div>
          </div>

          <div className="mt-3 flex items-center gap-2">
            {isAuthenticated ? (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            ) : (
              <>
                <Link
                  to={APP_ROUTES.LOGIN}
                  onClick={onNavigate}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Sign in
                </Link>
                <Link
                  to={APP_ROUTES.REGISTER}
                  onClick={onNavigate}
                  className="inline-flex flex-1 items-center justify-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100"
                >
                  Register
                </Link>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export function Sidebar({ mobileOpen, onCloseMobile }) {
  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-64">
        <SidebarContent />
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <div className="relative flex h-full w-72 max-w-[85vw] flex-col shadow-xl">
            <SidebarContent onNavigate={onCloseMobile} onCloseMobile={onCloseMobile} />
          </div>
        </div>
      )}
    </>
  )
}

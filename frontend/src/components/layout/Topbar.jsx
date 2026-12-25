import { Bell, LogOut, Menu, Shield, UserCheck } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import { APP_ROUTES, NAV_ITEMS } from '../../utils/constants'
import { getInitials } from '../../utils/formatters'
import { Badge } from '../common/Badge'

export function Topbar({ onOpenMobileMenu }) {
  const location = useLocation()
  const navigate = useNavigate()
  const { user, isAuthenticated, authGuardEnabled, logout } = useAuth()

  const activeNav =
    NAV_ITEMS.find(
      (item) => location.pathname === item.path || location.pathname.startsWith(`${item.path}/`),
    ) || NAV_ITEMS[0]

  const profileLabel = user?.name || user?.full_name || user?.email || 'Guest Preview'

  const handleLogout = () => {
    logout()
    navigate(APP_ROUTES.LOGIN, { replace: true, state: null })
  }

  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-white/90 px-4 backdrop-blur-md sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="inline-flex shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white p-2 text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="flex min-w-0 items-center gap-2.5">
          <span className="truncate text-sm font-semibold text-slate-900">{activeNav.label}</span>
          <span className="hidden text-slate-300 sm:inline">/</span>
          <span className="hidden truncate text-xs text-slate-500 sm:inline">
            {activeNav.description}
          </span>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        <Badge variant={isAuthenticated ? 'brand' : 'info'} className="hidden sm:inline-flex">
          <Shield className="h-3 w-3" />
          {isAuthenticated
            ? 'Authenticated'
            : authGuardEnabled
              ? 'Auth Guard Active'
              : 'Foundation Preview'}
        </Badge>

        <Link
          to={APP_ROUTES.SETTINGS}
          aria-label="Workspace settings and notifications"
          className="relative hidden h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 sm:inline-flex"
        >
          <Bell className="h-4 w-4" />
        </Link>

        <Link
          to={isAuthenticated ? APP_ROUTES.SETTINGS : APP_ROUTES.LOGIN}
          className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white py-1 pr-1.5 pl-1.5 text-left transition-colors hover:bg-slate-50 md:pr-2.5"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-emerald-600 text-[11px] font-semibold text-white">
            {isAuthenticated ? getInitials(profileLabel) : <UserCheck className="h-3.5 w-3.5" />}
          </span>
          <span className="hidden leading-tight md:block">
            <span className="block text-xs font-medium text-slate-800">{profileLabel}</span>
            <span className="block text-[10px] text-slate-500">
              {isAuthenticated ? user?.email || 'Signed in' : 'Sign in'}
            </span>
          </span>
        </Link>

        {isAuthenticated && (
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Sign out"
            title="Sign out"
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Sign out</span>
          </button>
        )}
      </div>
    </header>
  )
}

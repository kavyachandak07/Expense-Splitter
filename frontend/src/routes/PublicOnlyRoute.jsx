import { Loader2 } from 'lucide-react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { APP_ROUTES } from '../utils/constants'

const PUBLIC_ONLY_PATHS = new Set([
  APP_ROUTES.LOGIN,
  APP_ROUTES.REGISTER,
  APP_ROUTES.FORGOT_PASSWORD,
  APP_ROUTES.RESET_PASSWORD,
])

function getSafeRedirectTarget(fromLocation) {
  const pathname = fromLocation?.pathname
  if (!pathname || !pathname.startsWith('/') || pathname.startsWith('//') || PUBLIC_ONLY_PATHS.has(pathname)) {
    return APP_ROUTES.DASHBOARD
  }
  return `${pathname}${fromLocation?.search || ''}${fromLocation?.hash || ''}`
}

/**
 * Prevents already-authenticated users from visiting `/login` or `/register`.
 */
export function PublicOnlyRoute() {
  const location = useLocation()
  const { isAuthenticated, isLoading } = useAuth()

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 shadow-xs">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
          <span>Checking session...</span>
        </div>
      </div>
    )
  }

  if (isAuthenticated) {
    return <Navigate to={getSafeRedirectTarget(location.state?.from)} replace />
  }

  return <Outlet />
}

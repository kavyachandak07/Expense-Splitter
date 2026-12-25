import { Loader2 } from 'lucide-react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { APP_ROUTES } from '../utils/constants'

/**
 * Protects workspace routes when authentication guard is enabled.
 * Waits for initial `/auth/me` session restoration before redirecting
 * unauthenticated visitors to `/login` with their original destination saved.
 */
export function ProtectedRoute() {
  const location = useLocation()
  const { isAuthenticated, isLoading, didLogout, authGuardEnabled } = useAuth()

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 shadow-xs">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
          <span>Restoring your session...</span>
        </div>
      </div>
    )
  }

  if (authGuardEnabled && !isAuthenticated) {
    return (
      <Navigate
        to={APP_ROUTES.LOGIN}
        replace
        state={didLogout ? undefined : { from: location }}
      />
    )
  }

  return <Outlet />
}

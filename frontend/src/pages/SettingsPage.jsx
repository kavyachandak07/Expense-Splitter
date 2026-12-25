import { Lock, LogOut, Server, Shield, User } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Badge } from '../components/common/Badge'
import { PageHeader } from '../components/common/PageHeader'
import { useAuth } from '../hooks/useAuth'
import { API_CONFIG, APP_ROUTES, AUTH_CONFIG } from '../utils/constants'

export function SettingsPage() {
  const navigate = useNavigate()
  const { user, isAuthenticated, authGuardEnabled, logout } = useAuth()

  const handleLogout = () => {
    logout()
    navigate(APP_ROUTES.LOGIN, { replace: true })
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Manage workspace preferences, profile details, and frontend API client configuration."
        badge={<Badge variant={isAuthenticated ? 'brand' : 'info'}>Account & API Settings</Badge>}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Profile card */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                <User className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">Account Profile</h2>
                <p className="text-xs text-slate-500">Hydrated from GET /api/v1/auth/me</p>
              </div>
            </div>

            {isAuthenticated && (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            )}
          </div>

          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-2.5">
              <dt className="text-slate-500">Session status</dt>
              <dd>
                <Badge variant={isAuthenticated ? 'brand' : 'neutral'}>
                  {isAuthenticated ? 'Authenticated' : 'Not signed in'}
                </Badge>
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-2.5">
              <dt className="text-slate-500">Display name</dt>
              <dd className="font-medium text-slate-900">
                {user?.name || user?.full_name || 'Not loaded'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-slate-500">Email</dt>
              <dd className="font-medium text-slate-900">{user?.email || '—'}</dd>
            </div>
          </dl>
        </section>

        {/* API & Security configuration card */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Server className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">API Client Configuration</h2>
              <p className="text-xs text-slate-500">Driven by Vite environment variables</p>
            </div>
          </div>

          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-2.5">
              <dt className="text-slate-500">Backend base URL</dt>
              <dd>
                <code className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-800">
                  {API_CONFIG.BASE_URL}
                </code>
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-2.5">
              <dt className="text-slate-500">API prefix</dt>
              <dd>
                <code className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-800">
                  {API_CONFIG.V1_PREFIX}
                </code>
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="flex items-center gap-1.5 text-slate-500">
                <Shield className="h-3.5 w-3.5 text-slate-400" />
                Route guard
              </dt>
              <dd>
                <Badge variant={authGuardEnabled ? 'brand' : 'info'}>
                  {authGuardEnabled ? 'Enforced' : 'Prepared (Preview)'}
                </Badge>
              </dd>
            </div>
          </dl>

          <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50 p-3.5 text-xs text-slate-600">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
            <span>
              JWT bearer injection and 401 unauthorized reset hooks are active in{' '}
              <code className="rounded bg-white px-1 py-0.5 text-[11px] text-slate-700">
                src/services/apiClient.js
              </code>{' '}
              and stored under key{' '}
              <code className="rounded bg-white px-1 py-0.5 text-[11px] text-slate-700">
                {AUTH_CONFIG.TOKEN_STORAGE_KEY}
              </code>
              .
            </span>
          </div>
        </section>
      </div>
    </div>
  )
}

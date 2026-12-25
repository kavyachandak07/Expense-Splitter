import { CheckCircle2, Wallet } from 'lucide-react'
import { Link, Outlet } from 'react-router-dom'
import { APP_ROUTES } from '../utils/constants'

const HIGHLIGHTS = [
  'Transparent group expense ledgers and member splits',
  'FastAPI + JWT HS256 authentication with Argon2id security',
  'Clean settlement tracking without spreadsheet friction',
]

export function AuthLayout() {
  return (
    <div className="grid min-h-screen bg-slate-50 lg:grid-cols-2">
      {/* Brand panel */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-slate-900 p-10 text-white lg:flex">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(16,185,129,0.22),transparent_55%)]" />

        <div className="relative z-10">
          <Link to={APP_ROUTES.LOGIN} className="inline-flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-sm">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <span className="block text-base font-semibold tracking-tight">Expense Splitter</span>
              <span className="block text-xs text-slate-400">Shared Expense & Settlement Ledger</span>
            </div>
          </Link>
        </div>

        <div className="relative z-10 max-w-md space-y-6">
          <div className="space-y-3">
            <span className="inline-flex rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-medium text-emerald-300 ring-1 ring-inset ring-emerald-400/25">
              Shared Ledger
            </span>
            <h1 className="text-3xl font-semibold tracking-tight text-white">
              Split shared expenses with clarity and precision.
            </h1>
            <p className="text-sm leading-relaxed text-slate-300">
              Sign in or create an account to manage shared groups, track expenses, and settle
              balances with confidence.
            </p>
          </div>

          <ul className="space-y-3">
            {HIGHLIGHTS.map((text) => (
              <li key={text} className="flex items-start gap-2.5 text-sm text-slate-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>{text}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative z-10 text-xs text-slate-400">
          Expense Splitter Workspace &middot; FastAPI + JWT Authentication
        </p>
      </div>

      {/* Form container */}
      <div className="flex flex-col justify-center px-4 py-10 sm:px-8 lg:px-14">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-8 flex items-center justify-between lg:hidden">
            <Link to={APP_ROUTES.LOGIN} className="inline-flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white">
                <Wallet className="h-5 w-5" />
              </div>
              <span className="text-base font-semibold text-slate-900">Expense Splitter</span>
            </Link>
          </div>

          <Outlet />
        </div>
      </div>
    </div>
  )
}

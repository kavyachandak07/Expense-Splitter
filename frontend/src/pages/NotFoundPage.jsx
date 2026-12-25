import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router-dom'
import { APP_ROUTES } from '../utils/constants'

export function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 text-center">
      <p className="text-xs font-semibold tracking-widest text-emerald-700 uppercase">404</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
        Page not found
      </h1>
      <p className="mt-2 max-w-md text-sm text-slate-600">
        The route you requested does not exist in the Expense Splitter workspace.
      </p>
      <Link
        to={APP_ROUTES.DASHBOARD}
        className="mt-6 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-emerald-700"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Dashboard
      </Link>
    </div>
  )
}

import { Calendar, Plus, Receipt, SlidersHorizontal } from 'lucide-react'
import { Badge } from '../components/common/Badge'
import { EmptyState } from '../components/common/EmptyState'
import { PageHeader } from '../components/common/PageHeader'

export function ExpensesPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Expenses"
        description="Track shared receipts, multi-payer contributions, and custom split ratios."
        badge={<Badge variant="warning">Planned Backend Phase</Badge>}
        actions={
          <button
            type="button"
            disabled
            title="Expense endpoints are paused during frontend foundation"
            className="inline-flex cursor-not-allowed items-center gap-2 rounded-xl bg-slate-200 px-3.5 py-2 text-sm font-medium text-slate-500"
          >
            <Plus className="h-4 w-4" />
            Add Expense
          </button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-500">
            <SlidersHorizontal className="h-3.5 w-3.5" />
            All Groups
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-500">
            <Calendar className="h-3.5 w-3.5" />
            Current Month
          </span>
        </div>
        <span className="text-xs text-slate-500">0 recorded transactions</span>
      </div>

      <EmptyState
        icon={Receipt}
        title="Expense ledger placeholder"
        description="Database models for expenses, payers, splits, and categories are in place. Expense API endpoints will be built after the frontend foundation and auth/group flows."
        badge={<Badge variant="warning">Awaiting Expense APIs</Badge>}
      />
    </div>
  )
}

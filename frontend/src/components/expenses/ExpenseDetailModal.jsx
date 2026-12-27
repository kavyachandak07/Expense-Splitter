import { Calendar, FileText, Pencil, Tag, Trash2, User } from 'lucide-react'
import { SPLIT_TYPE_LABELS } from '../../utils/constants'
import { formatDate, formatPaise, getInitials } from '../../utils/formatters'
import { Badge } from '../common/Badge'
import { Modal } from '../common/Modal'

export function ExpenseDetailModal({
  isOpen,
  expense,
  canModify = false,
  onClose,
  onEdit,
  onDelete,
}) {
  if (!isOpen || !expense) return null

  const splitLabel = SPLIT_TYPE_LABELS[expense.split_type] || expense.split_type

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidthClass="max-w-xl"
      title={expense.description}
      description={`Added by ${expense.created_by_name} on ${formatDate(expense.created_at) || '—'}`}
    >
      <div className="space-y-5">
        {/* Highlight summary */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-4">
          <div>
            <p className="text-xs font-medium text-emerald-800">Total amount</p>
            <p className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">
              {formatPaise(expense.total_amount)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="brand">{splitLabel} split</Badge>
            {expense.category_name && (
              <Badge variant="info">
                <Tag className="h-3 w-3" />
                {expense.category_name}
              </Badge>
            )}
          </div>
        </div>

        {/* Metadata row */}
        <div className="grid gap-3 text-xs text-slate-600 sm:grid-cols-2">
          <div className="flex items-center gap-2 rounded-lg border border-slate-200/80 bg-slate-50 px-3 py-2">
            <Calendar className="h-4 w-4 text-slate-400" />
            <span>
              Expense date: <strong className="text-slate-900">{formatDate(expense.expense_date)}</strong>
            </span>
          </div>
          <div className="flex items-center gap-2 rounded-lg border border-slate-200/80 bg-slate-50 px-3 py-2">
            <User className="h-4 w-4 text-slate-400" />
            <span>
              Recorded by: <strong className="text-slate-900">{expense.created_by_name}</strong>
            </span>
          </div>
        </div>

        {expense.notes && (
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <FileText className="h-3.5 w-3.5 text-slate-400" />
              Notes
            </p>
            <p className="text-sm whitespace-pre-wrap text-slate-700">{expense.notes}</p>
          </div>
        )}

        {/* Payers */}
        <div>
          <h3 className="mb-2 text-xs font-semibold tracking-wide text-slate-600 uppercase">
            Paid by ({expense.payers?.length || 0})
          </h3>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {(expense.payers || []).map((payer) => (
              <li
                key={payer.user_id}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[11px] font-semibold text-white">
                    {getInitials(payer.name)}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">{payer.name}</p>
                    <p className="truncate text-xs text-slate-500">{payer.email}</p>
                  </div>
                </div>
                <span className="shrink-0 text-sm font-semibold text-emerald-700">
                  {formatPaise(payer.paid_amount)}
                </span>
              </li>
            ))}
          </ul>
        </div>

        {/* Splits */}
        <div>
          <h3 className="mb-2 text-xs font-semibold tracking-wide text-slate-600 uppercase">
            Split breakdown ({expense.splits?.length || 0})
          </h3>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {(expense.splits || []).map((split) => (
              <li
                key={split.user_id}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[11px] font-semibold text-slate-700">
                    {getInitials(split.name)}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">{split.name}</p>
                    <p className="truncate text-xs text-slate-500">{split.email}</p>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-sm font-semibold text-slate-900">
                    {formatPaise(split.owed_amount)}
                  </p>
                  {split.percentage !== null && split.percentage !== undefined && (
                    <p className="text-[11px] text-slate-500">{Number(split.percentage).toFixed(2)}%</p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>

        {/* Actions */}
        <div className="flex flex-col-reverse gap-2.5 border-t border-slate-200/80 pt-4 sm:flex-row sm:items-center sm:justify-between">
          {canModify ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onEdit(expense)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                <Pencil className="h-4 w-4" />
                Edit
              </button>
              <button
                type="button"
                onClick={() => onDelete(expense)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3.5 py-2 text-sm font-medium text-rose-700 transition-colors hover:bg-rose-50"
              >
                <Trash2 className="h-4 w-4" />
                Delete
              </button>
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              Only the creator or a group admin can edit or delete this expense.
            </p>
          )}
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800"
          >
            Close
          </button>
        </div>
      </div>
    </Modal>
  )
}

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  Loader2,
  Pencil,
  Plus,
  Receipt,
  RefreshCw,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { Badge } from '../components/common/Badge'
import { ConfirmDialog } from '../components/common/ConfirmDialog'
import { EmptyState } from '../components/common/EmptyState'
import { PageHeader } from '../components/common/PageHeader'
import { ExpenseDetailModal } from '../components/expenses/ExpenseDetailModal'
import { ExpenseFormModal } from '../components/expenses/ExpenseFormModal'
import { useAuth } from '../hooks/useAuth'
import { expenseService } from '../services/expenseService'
import { groupService } from '../services/groupService'
import { APP_ROUTES, SPLIT_TYPE_LABELS } from '../utils/constants'
import { extractApiErrorMessage } from '../utils/errors'
import { formatDate, formatPaise } from '../utils/formatters'

const PAGE_SIZE = 10

function summarizePayers(payers, currentUserId) {
  if (!Array.isArray(payers) || payers.length === 0) return 'Unknown payer'
  if (payers.length === 1) {
    const p = payers[0]
    return p.user_id === currentUserId ? 'You' : p.name
  }
  const first = payers[0].user_id === currentUserId ? 'You' : payers[0].name
  return `${first} +${payers.length - 1} more`
}

export function ExpensesPage() {
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const initialUrlGroupId = searchParams.get('groupId')

  const [groups, setGroups] = useState([])
  const [categories, setCategories] = useState([])
  const [isLoadingMeta, setIsLoadingMeta] = useState(true)
  const [metaError, setMetaError] = useState('')

  const [selectedGroupId, setSelectedGroupId] = useState('')
  const [selectedGroupDetail, setSelectedGroupDetail] = useState(null)
  const [categoryFilter, setCategoryFilter] = useState('')
  const [page, setPage] = useState(1)

  const [expenseData, setExpenseData] = useState({
    items: [],
    total: 0,
    page: 1,
    page_size: PAGE_SIZE,
    total_pages: 0,
  })
  const [isLoadingExpenses, setIsLoadingExpenses] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [expensesError, setExpensesError] = useState('')
  const [statusMessage, setStatusMessage] = useState('')

  // Modals & dialogs
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [detailExpense, setDetailExpense] = useState(null)
  const [editingExpense, setEditingExpense] = useState(null)
  const [deletingExpense, setDeletingExpense] = useState(null)
  const [deleteError, setDeleteError] = useState('')
  const [isDeleting, setIsDeleting] = useState(false)

  // Initial load: groups + categories
  const loadInitialMetadata = useCallback(async () => {
    setIsLoadingMeta(true)
    setMetaError('')
    try {
      const [groupList, categoryList] = await Promise.all([
        groupService.listGroups(),
        expenseService.listCategories(),
      ])
      const safeGroups = Array.isArray(groupList) ? groupList : []
      setGroups(safeGroups)
      setCategories(Array.isArray(categoryList) ? categoryList : [])

      if (
        initialUrlGroupId &&
        safeGroups.some((g) => String(g.id) === String(initialUrlGroupId))
      ) {
        setSelectedGroupId(String(initialUrlGroupId))
      } else if (safeGroups.length > 0) {
        setSelectedGroupId(String(safeGroups[0].id))
      } else {
        setSelectedGroupId('')
      }
    } catch (error) {
      setMetaError(
        extractApiErrorMessage(error, 'Unable to load groups and categories.'),
      )
    } finally {
      setIsLoadingMeta(false)
    }
  }, [initialUrlGroupId])

  useEffect(() => {
    let cancelled = false

    const init = async () => {
      try {
        const [groupList, categoryList] = await Promise.all([
          groupService.listGroups(),
          expenseService.listCategories(),
        ])
        if (cancelled) return
        const safeGroups = Array.isArray(groupList) ? groupList : []
        setGroups(safeGroups)
        setCategories(Array.isArray(categoryList) ? categoryList : [])
        setMetaError('')

        if (
          initialUrlGroupId &&
          safeGroups.some((g) => String(g.id) === String(initialUrlGroupId))
        ) {
          setSelectedGroupId(String(initialUrlGroupId))
        } else if (safeGroups.length > 0) {
          setSelectedGroupId(String(safeGroups[0].id))
        } else {
          setSelectedGroupId('')
        }
      } catch (error) {
        if (!cancelled) {
          setMetaError(
            extractApiErrorMessage(error, 'Unable to load groups and categories.'),
          )
        }
      } finally {
        if (!cancelled) {
          setIsLoadingMeta(false)
        }
      }
    }

    init()
    return () => {
      cancelled = true
    }
  }, [initialUrlGroupId])

  // Load selected group details + paginated expenses
  const fetchGroupExpenses = useCallback(
    async ({ silent = false, targetPage = page } = {}) => {
      if (!selectedGroupId) {
        setSelectedGroupDetail(null)
        setExpenseData({
          items: [],
          total: 0,
          page: 1,
          page_size: PAGE_SIZE,
          total_pages: 0,
        })
        return
      }

      if (silent) {
        setIsRefreshing(true)
      } else {
        setIsLoadingExpenses(true)
      }
      setExpensesError('')

      try {
        const [groupDetail, listResponse] = await Promise.all([
          groupService.getGroup(selectedGroupId),
          expenseService.listGroupExpenses(selectedGroupId, {
            page: targetPage,
            pageSize: PAGE_SIZE,
            categoryId: categoryFilter ? Number(categoryFilter) : null,
          }),
        ])
        setSelectedGroupDetail(groupDetail)
        setExpenseData(listResponse)
      } catch (error) {
        setExpensesError(
          extractApiErrorMessage(error, 'Unable to load expenses for this group.'),
        )
      } finally {
        setIsLoadingExpenses(false)
        setIsRefreshing(false)
      }
    },
    [selectedGroupId, page, categoryFilter],
  )

  useEffect(() => {
    if (isLoadingMeta || !selectedGroupId) return undefined
    let cancelled = false

    const load = async () => {
      setIsLoadingExpenses(true)
      setExpensesError('')
      try {
        const [groupDetail, listResponse] = await Promise.all([
          groupService.getGroup(selectedGroupId),
          expenseService.listGroupExpenses(selectedGroupId, {
            page,
            pageSize: PAGE_SIZE,
            categoryId: categoryFilter ? Number(categoryFilter) : null,
          }),
        ])
        if (!cancelled) {
          setSelectedGroupDetail(groupDetail)
          setExpenseData(listResponse)
        }
      } catch (error) {
        if (!cancelled) {
          setExpensesError(
            extractApiErrorMessage(error, 'Unable to load expenses for this group.'),
          )
        }
      } finally {
        if (!cancelled) {
          setIsLoadingExpenses(false)
        }
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [isLoadingMeta, selectedGroupId, page, categoryFilter])

  const members = useMemo(
    () => (Array.isArray(selectedGroupDetail?.members) ? selectedGroupDetail.members : []),
    [selectedGroupDetail],
  )
  const isGroupAdmin = selectedGroupDetail?.my_role === 'admin'

  const canModifyExpense = useCallback(
    (expense) => Boolean(expense) && (isGroupAdmin || expense.created_by === user?.id),
    [isGroupAdmin, user?.id],
  )

  const handleGroupChange = (event) => {
    const nextGroupId = event.target.value
    setSelectedGroupId(nextGroupId)
    setPage(1)
    setCategoryFilter('')
    setStatusMessage('')
    if (nextGroupId) {
      setSearchParams({ groupId: nextGroupId }, { replace: true })
    } else {
      setSearchParams({}, { replace: true })
    }
  }

  const handleCategoryChange = (event) => {
    setCategoryFilter(event.target.value)
    setPage(1)
  }

  const handleCreateExpense = async (payload) => {
    try {
      const created = await expenseService.createExpense(selectedGroupId, payload)
      setIsCreateOpen(false)
      setStatusMessage(`Added "${created.description}" (${formatPaise(created.total_amount)}).`)
      setPage(1)
      await fetchGroupExpenses({ silent: true, targetPage: 1 })
    } catch (error) {
      throw extractApiErrorMessage(error, 'Failed to create expense. Please try again.')
    }
  }

  const handleUpdateExpense = async (payload) => {
    if (!editingExpense) return
    try {
      const updated = await expenseService.updateExpense(editingExpense.id, payload)
      setEditingExpense(null)
      if (detailExpense?.id === updated.id) {
        setDetailExpense(updated)
      }
      setStatusMessage(`Updated "${updated.description}".`)
      await fetchGroupExpenses({ silent: true })
    } catch (error) {
      throw extractApiErrorMessage(error, 'Failed to update expense. Please try again.')
    }
  }

  const handleConfirmDelete = async () => {
    if (!deletingExpense) return
    setDeleteError('')
    setIsDeleting(true)
    try {
      await expenseService.deleteExpense(deletingExpense.id)
      const deletedTitle = deletingExpense.description
      const deletedId = deletingExpense.id
      setDeletingExpense(null)
      if (detailExpense?.id === deletedId) {
        setDetailExpense(null)
      }
      setStatusMessage(`Deleted "${deletedTitle}".`)
      const nextPage =
        expenseData.items.length === 1 && page > 1 ? page - 1 : page
      setPage(nextPage)
      await fetchGroupExpenses({ silent: true, targetPage: nextPage })
    } catch (error) {
      setDeleteError(
        extractApiErrorMessage(error, 'Unable to delete this expense. Please try again.'),
      )
    } finally {
      setIsDeleting(false)
    }
  }

  const canAddExpense = Boolean(selectedGroupId) && members.length > 0 && !isLoadingExpenses

  return (
    <div className="space-y-6">
      <PageHeader
        title="Expenses"
        description="Log shared expenses, multi-payer contributions, and equal, percentage, or custom splits."
        badge={
          !isLoadingMeta && selectedGroupId && !expensesError ? (
            <Badge variant="brand">
              {expenseData.total} {expenseData.total === 1 ? 'Expense' : 'Expenses'}
            </Badge>
          ) : null
        }
        actions={
          <button
            type="button"
            disabled={!canAddExpense}
            onClick={() => {
              setStatusMessage('')
              setIsCreateOpen(true)
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-3.5 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            <Plus className="h-4 w-4" />
            Add Expense
          </button>
        }
      />

      {statusMessage && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{statusMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMessage('')}
            aria-label="Dismiss notification"
            className="rounded-lg p-1 text-emerald-700 hover:bg-emerald-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {isLoadingMeta ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-16 text-center">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
          <p className="mt-3 text-sm font-medium text-slate-700">Loading your workspace...</p>
        </div>
      ) : metaError ? (
        <div
          role="alert"
          className="flex flex-col items-center justify-center rounded-xl border border-rose-200 bg-rose-50/70 px-6 py-12 text-center"
        >
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-rose-100 text-rose-600">
            <AlertCircle className="h-5 w-5" />
          </div>
          <h2 className="text-base font-semibold text-rose-950">Unable to load expenses</h2>
          <p className="mt-1 max-w-md text-sm text-rose-800">{metaError}</p>
          <button
            type="button"
            onClick={loadInitialMetadata}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-rose-700"
          >
            <RefreshCw className="h-4 w-4" />
            Try again
          </button>
        </div>
      ) : groups.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No groups yet"
          description="Create a group and add members before logging shared expenses."
          action={
            <Link
              to={APP_ROUTES.GROUPS}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" />
              Go to Groups
            </Link>
          }
        />
      ) : (
        <>
          {/* Filter toolbar */}
          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="flex items-center gap-2">
                <label htmlFor="expense-group-select" className="shrink-0 text-xs font-medium text-slate-500">
                  Group
                </label>
                <select
                  id="expense-group-select"
                  value={selectedGroupId}
                  onChange={handleGroupChange}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none sm:w-56"
                >
                  {groups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <label htmlFor="expense-category-filter" className="shrink-0 text-xs font-medium text-slate-500">
                  Category
                </label>
                <select
                  id="expense-category-filter"
                  value={categoryFilter}
                  onChange={handleCategoryChange}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none sm:w-44"
                >
                  <option value="">All Categories</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="button"
              disabled={isLoadingExpenses || isRefreshing}
              onClick={() => fetchGroupExpenses({ silent: true })}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {/* Expenses list */}
          {isLoadingExpenses ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-16 text-center">
              <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
              <p className="mt-3 text-sm font-medium text-slate-700">Loading expenses...</p>
            </div>
          ) : expensesError ? (
            <div
              role="alert"
              className="flex flex-col items-center justify-center rounded-xl border border-rose-200 bg-rose-50/70 px-6 py-12 text-center"
            >
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-rose-100 text-rose-600">
                <AlertCircle className="h-5 w-5" />
              </div>
              <h2 className="text-base font-semibold text-rose-950">Could not load expenses</h2>
              <p className="mt-1 max-w-md text-sm text-rose-800">{expensesError}</p>
              <button
                type="button"
                onClick={() => fetchGroupExpenses()}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-rose-700"
              >
                <RefreshCw className="h-4 w-4" />
                Try again
              </button>
            </div>
          ) : expenseData.items.length === 0 ? (
            categoryFilter ? (
              <EmptyState
                icon={Tag}
                title="No expenses in this category"
                description="No expenses matched the selected category filter in this group."
                action={
                  <button
                    type="button"
                    onClick={() => {
                      setCategoryFilter('')
                      setPage(1)
                    }}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Clear filter
                  </button>
                }
              />
            ) : (
              <EmptyState
                icon={Receipt}
                title="No expenses recorded yet"
                description={`Add the first shared expense in "${selectedGroupDetail?.name || 'this group'}" to start tracking costs and splits.`}
                action={
                  <button
                    type="button"
                    disabled={!canAddExpense}
                    onClick={() => setIsCreateOpen(true)}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-emerald-700"
                  >
                    <Plus className="h-4 w-4" />
                    Add First Expense
                  </button>
                }
              />
            )
          ) : (
            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
              <ul className="divide-y divide-slate-100">
                {expenseData.items.map((expense) => {
                  const modifiable = canModifyExpense(expense)
                  const splitLabel = SPLIT_TYPE_LABELS[expense.split_type] || expense.split_type
                  return (
                    <li
                      key={expense.id}
                      className="flex flex-col gap-3 px-4 py-4 transition-colors hover:bg-slate-50/70 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                    >
                      <button
                        type="button"
                        onClick={() => setDetailExpense(expense)}
                        className="flex min-w-0 flex-1 items-start gap-3 text-left focus:outline-none"
                      >
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                          <Receipt className="h-5 w-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate text-sm font-semibold text-slate-900">
                              {expense.description}
                            </p>
                            <Badge variant="brand">{splitLabel}</Badge>
                            {expense.category_name && (
                              <Badge variant="info">{expense.category_name}</Badge>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="h-3.5 w-3.5 text-slate-400" />
                              {formatDate(expense.expense_date)}
                            </span>
                            <span>
                              Paid by{' '}
                              <strong className="font-medium text-slate-700">
                                {summarizePayers(expense.payers, user?.id)}
                              </strong>
                            </span>
                            <span>
                              Split {expense.splits?.length || 0}{' '}
                              {expense.splits?.length === 1 ? 'way' : 'ways'}
                            </span>
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center justify-between gap-4 sm:justify-end">
                        <p className="text-base font-bold text-slate-900">
                          {formatPaise(expense.total_amount)}
                        </p>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setDetailExpense(expense)}
                            aria-label={`View ${expense.description}`}
                            title="View details"
                            className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          {modifiable && (
                            <>
                              <button
                                type="button"
                                onClick={() => setEditingExpense(expense)}
                                aria-label={`Edit ${expense.description}`}
                                title="Edit expense"
                                className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-emerald-700"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setDeleteError('')
                                  setDeletingExpense(expense)
                                }}
                                aria-label={`Delete ${expense.description}`}
                                title="Delete expense"
                                className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-700"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ul>

              {/* Pagination bar */}
              {expenseData.total_pages > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 bg-slate-50/70 px-5 py-3 text-xs text-slate-600">
                  <span>
                    Page <strong>{expenseData.page}</strong> of{' '}
                    <strong>{expenseData.total_pages}</strong> ({expenseData.total} total)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={page >= expenseData.total_pages}
                      onClick={() => setPage((p) => Math.min(expenseData.total_pages, p + 1))}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Next
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}
        </>
      )}

      {/* Create expense modal */}
      <ExpenseFormModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onSubmit={handleCreateExpense}
        mode="create"
        groupName={selectedGroupDetail?.name || ''}
        members={members}
        categories={categories}
        currentUserId={user?.id}
      />

      {/* Edit expense modal */}
      <ExpenseFormModal
        isOpen={Boolean(editingExpense)}
        onClose={() => setEditingExpense(null)}
        onSubmit={handleUpdateExpense}
        mode="edit"
        initialExpense={editingExpense}
        groupName={selectedGroupDetail?.name || ''}
        members={members}
        categories={categories}
        currentUserId={user?.id}
      />

      {/* Expense detail modal */}
      <ExpenseDetailModal
        isOpen={Boolean(detailExpense)}
        expense={detailExpense}
        canModify={canModifyExpense(detailExpense)}
        onClose={() => setDetailExpense(null)}
        onEdit={(expense) => {
          setDetailExpense(null)
          setEditingExpense(expense)
        }}
        onDelete={(expense) => {
          setDeleteError('')
          setDeletingExpense(expense)
        }}
      />

      {/* Delete confirmation dialog */}
      <ConfirmDialog
        isOpen={Boolean(deletingExpense)}
        onClose={() => {
          setDeletingExpense(null)
          setDeleteError('')
        }}
        onConfirm={handleConfirmDelete}
        title="Delete expense"
        description={
          deletingExpense
            ? `Are you sure you want to permanently delete "${deletingExpense.description}" (${formatPaise(deletingExpense.total_amount)})? All payer and split records for this expense will also be removed.`
            : ''
        }
        confirmLabel="Delete expense"
        variant="danger"
        isLoading={isDeleting}
        errorMessage={deleteError}
      />
    </div>
  )
}

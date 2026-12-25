import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Badge } from '../components/common/Badge'
import { EmptyState } from '../components/common/EmptyState'
import { PageHeader } from '../components/common/PageHeader'
import { GroupFormModal } from '../components/groups/GroupFormModal'
import { groupService } from '../services/groupService'
import { APP_ROUTES } from '../utils/constants'
import { extractApiErrorMessage } from '../utils/errors'
import { formatDate } from '../utils/formatters'

export function GroupsPage() {
  const location = useLocation()
  const navigate = useNavigate()

  const [groups, setGroups] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [statusMessage, setStatusMessage] = useState(location.state?.statusMessage || '')
  const [searchQuery, setSearchQuery] = useState('')
  const [isCreateOpen, setIsCreateOpen] = useState(false)

  useEffect(() => {
    if (location.state?.statusMessage) {
      navigate(location.pathname, { replace: true, state: null })
    }
  }, [location.pathname, location.state, navigate])

  const fetchGroups = useCallback(async ({ silent = false } = {}) => {
    if (silent) {
      setIsRefreshing(true)
    } else {
      setIsLoading(true)
    }
    setErrorMessage('')

    try {
      const data = await groupService.listGroups()
      setGroups(Array.isArray(data) ? data : [])
    } catch (error) {
      setErrorMessage(
        extractApiErrorMessage(error, 'Unable to load your groups right now.'),
      )
    } finally {
      setIsLoading(false)
      setIsRefreshing(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    const loadInitialGroups = async () => {
      try {
        const data = await groupService.listGroups()
        if (!cancelled) {
          setGroups(Array.isArray(data) ? data : [])
          setErrorMessage('')
        }
      } catch (error) {
        if (!cancelled) {
          setErrorMessage(
            extractApiErrorMessage(error, 'Unable to load your groups right now.'),
          )
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false)
        }
      }
    }

    loadInitialGroups()
    return () => {
      cancelled = true
    }
  }, [])

  const filteredGroups = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    if (!query) return groups
    return groups.filter((group) => {
      const name = String(group.name || '').toLowerCase()
      const description = String(group.description || '').toLowerCase()
      return name.includes(query) || description.includes(query)
    })
  }, [groups, searchQuery])

  const handleCreateGroup = async (payload) => {
    try {
      const created = await groupService.createGroup(payload)
      setIsCreateOpen(false)
      setStatusMessage(`Group "${created.name}" created successfully.`)
      await fetchGroups({ silent: true })
    } catch (error) {
      throw extractApiErrorMessage(error, 'Failed to create group. Please try again.')
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Groups"
        description="Organize trips, households, and recurring shared circles with clear member permissions."
        badge={
          !isLoading && !errorMessage ? (
            <Badge variant="brand">
              {groups.length} {groups.length === 1 ? 'Group' : 'Groups'}
            </Badge>
          ) : null
        }
        actions={
          <button
            type="button"
            onClick={() => {
              setStatusMessage('')
              setIsCreateOpen(true)
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-3.5 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" />
            New Group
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

      {/* Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search groups by name or description..."
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => fetchGroups({ silent: true })}
          disabled={isLoading || isRefreshing}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Loading state */}
      {isLoading ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-16 text-center">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
          <p className="mt-3 text-sm font-medium text-slate-700">Loading your groups...</p>
        </div>
      ) : errorMessage ? (
        /* Error state */
        <div
          role="alert"
          className="flex flex-col items-center justify-center rounded-xl border border-rose-200 bg-rose-50/70 px-6 py-12 text-center"
        >
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-rose-100 text-rose-600">
            <AlertCircle className="h-5 w-5" />
          </div>
          <h2 className="text-base font-semibold text-rose-950">Could not load groups</h2>
          <p className="mt-1 max-w-md text-sm text-rose-800">{errorMessage}</p>
          <button
            type="button"
            onClick={() => fetchGroups()}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-rose-700"
          >
            <RefreshCw className="h-4 w-4" />
            Try again
          </button>
        </div>
      ) : groups.length === 0 ? (
        /* Empty state */
        <EmptyState
          icon={Users}
          title="No groups yet"
          description="Create your first shared group to invite members and keep everyone organized before tracking expenses."
          action={
            <button
              type="button"
              onClick={() => setIsCreateOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" />
              Create Group
            </button>
          }
        />
      ) : filteredGroups.length === 0 ? (
        /* Filtered empty state */
        <EmptyState
          icon={Search}
          title="No matching groups"
          description={`No groups matched "${searchQuery.trim()}". Try a different keyword or clear your search.`}
          action={
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              Clear search
            </button>
          }
        />
      ) : (
        /* Groups grid */
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filteredGroups.map((group) => {
            const isAdmin = group.my_role === 'admin'
            const memberLabel = group.member_count === 1 ? '1 member' : `${group.member_count} members`
            return (
              <Link
                key={group.id}
                to={`${APP_ROUTES.GROUPS}/${group.id}`}
                className="group flex h-full flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition-colors hover:border-emerald-300 hover:bg-emerald-50/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white">
                      <Users className="h-5 w-5" />
                    </div>
                    <Badge variant={isAdmin ? 'brand' : 'neutral'}>
                      {isAdmin && <ShieldCheck className="h-3 w-3" />}
                      {isAdmin ? 'Admin' : 'Member'}
                    </Badge>
                  </div>

                  <h2 className="mt-4 truncate text-base font-semibold text-slate-900 group-hover:text-emerald-800">
                    {group.name}
                  </h2>
                  <p className="mt-1.5 line-clamp-2 min-h-[2.5rem] text-sm text-slate-600">
                    {group.description || 'No description provided.'}
                  </p>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3.5 text-xs text-slate-500">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                      <Users className="h-3.5 w-3.5 text-slate-400" />
                      {memberLabel}
                    </span>
                    {group.created_at && (
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5 text-slate-400" />
                        {formatDate(group.created_at)}
                      </span>
                    )}
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-emerald-600" />
                </div>
              </Link>
            )
          })}
        </div>
      )}

      <GroupFormModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onSubmit={handleCreateGroup}
        mode="create"
      />
    </div>
  )
}

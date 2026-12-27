import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  ArrowLeftRight,
  Calendar,
  CheckCircle2,
  Loader2,
  Mail,
  Pencil,
  Receipt,
  RefreshCw,
  Scale,
  ShieldCheck,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Badge } from '../components/common/Badge'
import { ConfirmDialog } from '../components/common/ConfirmDialog'
import { PageHeader } from '../components/common/PageHeader'
import { GroupFormModal } from '../components/groups/GroupFormModal'
import { useAuth } from '../hooks/useAuth'
import { groupService } from '../services/groupService'
import { APP_ROUTES } from '../utils/constants'
import { extractApiErrorMessage } from '../utils/errors'
import { formatDate, getInitials } from '../utils/formatters'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function GroupDetailPage() {
  const { groupId } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()

  const [group, setGroup] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [statusMessage, setStatusMessage] = useState('')

  // Add member form state
  const [memberEmail, setMemberEmail] = useState('')
  const [addMemberError, setAddMemberError] = useState('')
  const [isAddingMember, setIsAddingMember] = useState(false)

  // Edit modal state
  const [isEditOpen, setIsEditOpen] = useState(false)

  // Remove member confirm dialog state
  const [memberToRemove, setMemberToRemove] = useState(null)
  const [removeMemberError, setRemoveMemberError] = useState('')
  const [isRemovingMember, setIsRemovingMember] = useState(false)

  // Delete group confirm dialog state
  const [isDeleteOpen, setIsDeleteOpen] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [isDeletingGroup, setIsDeletingGroup] = useState(false)

  const fetchGroup = useCallback(async () => {
    setIsLoading(true)
    setErrorMessage('')
    try {
      const data = await groupService.getGroup(groupId)
      setGroup(data)
    } catch (error) {
      setGroup(null)
      setErrorMessage(
        extractApiErrorMessage(error, 'Unable to load group details.'),
      )
    } finally {
      setIsLoading(false)
    }
  }, [groupId])

  useEffect(() => {
    let cancelled = false

    const loadInitialGroup = async () => {
      try {
        const data = await groupService.getGroup(groupId)
        if (!cancelled) {
          setGroup(data)
          setErrorMessage('')
        }
      } catch (error) {
        if (!cancelled) {
          setGroup(null)
          setErrorMessage(
            extractApiErrorMessage(error, 'Unable to load group details.'),
          )
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false)
        }
      }
    }

    loadInitialGroup()
    return () => {
      cancelled = true
    }
  }, [groupId])

  const isAdmin = group?.my_role === 'admin'
  const members = useMemo(() => (Array.isArray(group?.members) ? group.members : []), [group])
  const adminCount = useMemo(
    () => members.filter((member) => member.role === 'admin').length,
    [members],
  )

  const handleUpdateGroup = async (payload) => {
    try {
      const updated = await groupService.updateGroup(group.id, payload)
      setGroup(updated)
      setIsEditOpen(false)
      setStatusMessage('Group details updated successfully.')
    } catch (error) {
      throw extractApiErrorMessage(error, 'Failed to update group details.')
    }
  }

  const handleAddMember = async (event) => {
    event.preventDefault()
    setAddMemberError('')
    setStatusMessage('')

    const trimmedEmail = memberEmail.trim().toLowerCase()
    if (!trimmedEmail || !EMAIL_REGEX.test(trimmedEmail)) {
      setAddMemberError('Please enter a valid registered email address.')
      return
    }

    setIsAddingMember(true)
    try {
      const added = await groupService.addMember(group.id, { email: trimmedEmail })
      setMemberEmail('')
      setStatusMessage(`${added.name} (${added.email}) was added to the group.`)
      await fetchGroup()
    } catch (error) {
      setAddMemberError(
        extractApiErrorMessage(error, 'Unable to add member. Please try again.'),
      )
    } finally {
      setIsAddingMember(false)
    }
  }

  const handleConfirmRemoveMember = async () => {
    if (!memberToRemove) return
    setRemoveMemberError('')
    setStatusMessage('')
    setIsRemovingMember(true)

    try {
      await groupService.removeMember(group.id, memberToRemove.user_id)
      const removedName = memberToRemove.name
      setMemberToRemove(null)
      setStatusMessage(`${removedName} was removed from the group.`)
      await fetchGroup()
    } catch (error) {
      setRemoveMemberError(
        extractApiErrorMessage(error, 'Unable to remove member. Please try again.'),
      )
    } finally {
      setIsRemovingMember(false)
    }
  }

  const handleConfirmDeleteGroup = async () => {
    setDeleteError('')
    setIsDeletingGroup(true)
    try {
      await groupService.deleteGroup(group.id)
      navigate(APP_ROUTES.GROUPS, {
        replace: true,
        state: { statusMessage: `Group "${group.name}" was deleted.` },
      })
    } catch (error) {
      setDeleteError(
        extractApiErrorMessage(
          error,
          'Unable to delete this group. Groups with recorded expenses or settlements cannot be deleted.',
        ),
      )
    } finally {
      setIsDeletingGroup(false)
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Link
          to={APP_ROUTES.GROUPS}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Groups
        </Link>
        <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-16 text-center">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
          <p className="mt-3 text-sm font-medium text-slate-700">Loading group details...</p>
        </div>
      </div>
    )
  }

  if (errorMessage || !group) {
    return (
      <div className="space-y-6">
        <Link
          to={APP_ROUTES.GROUPS}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Groups
        </Link>
        <div
          role="alert"
          className="flex flex-col items-center justify-center rounded-xl border border-rose-200 bg-rose-50/70 px-6 py-12 text-center"
        >
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-rose-100 text-rose-600">
            <AlertCircle className="h-5 w-5" />
          </div>
          <h2 className="text-base font-semibold text-rose-950">Group unavailable</h2>
          <p className="mt-1 max-w-md text-sm text-rose-800">
            {errorMessage || 'The requested group could not be loaded.'}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <Link
              to={APP_ROUTES.GROUPS}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" />
              All Groups
            </Link>
            <button
              type="button"
              onClick={fetchGroup}
              className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-rose-700"
            >
              <RefreshCw className="h-4 w-4" />
              Try again
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          to={APP_ROUTES.GROUPS}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition-colors hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Groups
        </Link>
      </div>

      <PageHeader
        title={group.name}
        description={group.description || 'No description provided for this group.'}
        badge={
          <Badge variant={isAdmin ? 'brand' : 'neutral'}>
            {isAdmin && <ShieldCheck className="h-3 w-3" />}
            {isAdmin ? 'Admin' : 'Member'}
          </Badge>
        }
        actions={
          <>
            <Link
              to={`${APP_ROUTES.EXPENSES}?groupId=${group.id}`}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-3.5 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-emerald-700"
            >
              <Receipt className="h-4 w-4" />
              Expenses
            </Link>
            <Link
              to={`${APP_ROUTES.BALANCES}?groupId=${group.id}`}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              <Scale className="h-4 w-4" />
              Balances
            </Link>
            <Link
              to={`${APP_ROUTES.SETTLEMENTS}?groupId=${group.id}`}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              <ArrowLeftRight className="h-4 w-4" />
              Settlements
            </Link>
            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setStatusMessage('')
                    setIsEditOpen(true)
                  }}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
                >
                  <Pencil className="h-4 w-4" />
                  Edit Group
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteError('')
                    setIsDeleteOpen(true)
                  }}
                  className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-white px-3.5 py-2 text-sm font-medium text-rose-700 transition-colors hover:bg-rose-50"
                >
                  <Trash2 className="h-4 w-4" />
                  Delete Group
                </button>
              </>
            )}
          </>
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

      {/* Summary metadata strip */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Members</p>
          <p className="mt-1 flex items-center gap-2 text-lg font-semibold text-slate-900">
            <Users className="h-4 w-4 text-emerald-600" />
            {members.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Your Role</p>
          <p className="mt-1 text-lg font-semibold text-slate-900">
            {isAdmin ? 'Administrator' : 'Member'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Created</p>
          <p className="mt-1 flex items-center gap-2 text-lg font-semibold text-slate-900">
            <Calendar className="h-4 w-4 text-slate-400" />
            {formatDate(group.created_at) || '—'}
          </p>
        </div>
      </div>

      {/* Add member (Admin only) */}
      {isAdmin ? (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <UserPlus className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold text-slate-900">Add a member</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Invite an existing registered user by entering their account email address.
              </p>

              <form
                onSubmit={handleAddMember}
                noValidate
                className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-start"
              >
                <div className="relative flex-1 sm:max-w-md">
                  <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="email"
                    aria-label="Member email address"
                    disabled={isAddingMember}
                    value={memberEmail}
                    onChange={(event) => {
                      setMemberEmail(event.target.value)
                      if (addMemberError) setAddMemberError('')
                    }}
                    placeholder="member@example.com"
                    className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isAddingMember}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-emerald-400"
                >
                  {isAddingMember ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Adding...
                    </>
                  ) : (
                    <>
                      <UserPlus className="h-4 w-4" />
                      Add Member
                    </>
                  )}
                </button>
              </form>

              {addMemberError && (
                <div
                  role="alert"
                  className="mt-3 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <span>{addMemberError}</span>
                </div>
              )}
            </div>
          </div>
        </section>
      ) : (
        <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
          <span>
            You have member access to this group. Only group admins can edit group details, manage
            members, or delete this group.
          </span>
        </div>
      )}

      {/* Members list */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-200/80 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Members</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {members.length} {members.length === 1 ? 'person' : 'people'} in this group
            </p>
          </div>
        </div>

        <ul className="divide-y divide-slate-100">
          {members.map((member) => {
            const isMemberAdmin = member.role === 'admin'
            const isCurrentUser = user?.id === member.user_id
            const isLastAdmin = isMemberAdmin && adminCount <= 1

            return (
              <li
                key={member.user_id}
                className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">
                    {getInitials(member.name)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-medium text-slate-900">{member.name}</p>
                      {isCurrentUser && <Badge variant="info">You</Badge>}
                      <Badge variant={isMemberAdmin ? 'brand' : 'neutral'}>
                        {isMemberAdmin ? 'Admin' : 'Member'}
                      </Badge>
                    </div>
                    <p className="truncate text-xs text-slate-500">{member.email}</p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 sm:justify-end">
                  <span className="text-xs text-slate-400">
                    Joined {formatDate(member.joined_at) || '—'}
                  </span>

                  {isAdmin && (
                    <button
                      type="button"
                      disabled={isLastAdmin}
                      title={
                        isLastAdmin
                          ? 'Cannot remove the last admin from the group.'
                          : `Remove ${member.name}`
                      }
                      onClick={() => {
                        setRemoveMemberError('')
                        setMemberToRemove(member)
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-700 transition-colors hover:border-rose-200 hover:bg-rose-50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-50 disabled:text-slate-400"
                    >
                      <UserMinus className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      </section>

      {/* Edit group modal */}
      <GroupFormModal
        isOpen={isEditOpen}
        onClose={() => setIsEditOpen(false)}
        onSubmit={handleUpdateGroup}
        mode="edit"
        initialValues={{ name: group.name, description: group.description || '' }}
      />

      {/* Remove member confirmation */}
      <ConfirmDialog
        isOpen={Boolean(memberToRemove)}
        onClose={() => {
          setMemberToRemove(null)
          setRemoveMemberError('')
        }}
        onConfirm={handleConfirmRemoveMember}
        title="Remove member"
        description={
          memberToRemove
            ? `Are you sure you want to remove ${memberToRemove.name} (${memberToRemove.email}) from "${group.name}"?`
            : ''
        }
        confirmLabel="Remove member"
        variant="danger"
        isLoading={isRemovingMember}
        errorMessage={removeMemberError}
      />

      {/* Delete group confirmation */}
      <ConfirmDialog
        isOpen={isDeleteOpen}
        onClose={() => {
          setIsDeleteOpen(false)
          setDeleteError('')
        }}
        onConfirm={handleConfirmDeleteGroup}
        title="Delete group"
        description={`Are you sure you want to permanently delete "${group.name}"? Groups that have recorded expenses or settlements cannot be deleted.`}
        confirmLabel="Delete group"
        variant="danger"
        isLoading={isDeletingGroup}
        errorMessage={deleteError}
      />
    </div>
  )
}

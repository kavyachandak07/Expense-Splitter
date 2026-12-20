import { lazy, Suspense, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRight,
  Ban,
  BellRing,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  HandCoins,
  Link2,
  LogOut,
  Plus,
  ReceiptIndianRupee,
  Search,
  Shield,
  ShieldOff,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ExpenseFormSheet } from '../components/expenses/ExpenseFormSheet';
import { ExpenseRowCard } from '../components/expenses/ExpenseRowCard';
import { BalanceLabel } from '../components/groups/BalanceLabel';
import { AppShell } from '../components/layout/AppShell';
import { MessModePanel } from '../components/mess/MessModePanel';
import { RecurringRulesPanel } from '../components/recurring/RecurringRulesPanel';
import { SettleUpSheet } from '../components/settlements/SettleUpSheet';
import {
  Avatar,
  AvatarStack,
  Button,
  Card,
  Input,
  Sheet,
  SkeletonCard,
  useToast,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useIsDesktopDevice, useOnlineStatus } from '../hooks/useOfflineAndPwa';
import {
  addGroupMember,
  archiveGroup,
  createGroupInvite,
  deleteExpense,
  deleteSettlement,
  downloadGroupCsv,
  downloadGroupPdf,
  fetchExpenses,
  fetchGroupDetail,
  fetchGroupSettleUpPlan,
  fetchSettlements,
  leaveGroup,
  removeGroupMember,
  restoreExpense,
  restoreSettlement,
  revokeGroupInvite,
  sendPaymentReminder,
  unarchiveGroup,
  updateGroup,
  updateGroupMemberRole,
  type ExpenseCategoryDto,
  type ExpenseSummaryDto,
  type GroupDetailDto,
  type GroupMemberDto,
  type SettlementDto,
} from '../lib/api';
import { EXPENSE_CATEGORIES, getExpenseCategoryMeta } from '../lib/expenseCategories';
import { formatINR, formatISTDateTime } from '../lib/format';
import {
  GROUP_TYPE_LIST,
  getGroupTypeMeta,
  type GroupTypeValue,
} from '../lib/groupTypes';
import {
  emailInviteSchema,
  groupFormSchema,
  type EmailInviteValues,
  type GroupFormValues,
} from '../lib/validation';

const GroupAnalyticsCharts = lazy(
  () => import('../components/charts/GroupAnalyticsCharts')
);

type DetailTab =
  | 'expenses'
  | 'balances'
  | 'totals'
  | 'mess'
  | 'recurring'
  | 'members'
  | 'invites'
  | 'overview';

export function GroupDetailPage() {
  const { groupId = '' } = useParams<{ groupId: string }>();
  const { accessToken, profile } = useAuth();
  const isOnline = useOnlineStatus();
  const isDesktopDevice = useIsDesktopDevice();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [exportBusy, setExportBusy] = useState<'csv' | 'pdf' | null>(null);

  const [tab, setTab] = useState<DetailTab>('expenses');
  const [editOpen, setEditOpen] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [addMemberError, setAddMemberError] = useState<string | null>(null);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const [confirmRemoveMember, setConfirmRemoveMember] = useState<GroupMemberDto | null>(
    null
  );
  const [expiryHours, setExpiryHours] = useState<number>(168);
  const [hasLeftGroup, setHasLeftGroup] = useState(false);

  const [expenseSheetOpen, setExpenseSheetOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseSummaryDto | null>(null);
  const [expenseSearch, setExpenseSearch] = useState('');
  const [expenseCategory, setExpenseCategory] = useState<ExpenseCategoryDto | ''>('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [simplifyPreview, setSimplifyPreview] = useState<boolean | undefined>(undefined);
  const [settleConfig, setSettleConfig] = useState<{
    fromUserId?: string;
    toUserId?: string;
    amountPaise?: number;
  } | null>(null);

  const groupQuery = useQuery({
    queryKey: ['group', groupId],
    queryFn: () => {
      if (!accessToken) throw new Error('Not authenticated');
      return fetchGroupDetail(accessToken, groupId);
    },
    enabled: Boolean(accessToken && groupId && !hasLeftGroup),
  });

  const settlePlanQuery = useQuery({
    queryKey: ['settle-plan', groupId, simplifyPreview],
    queryFn: () => {
      if (!accessToken) throw new Error('Not authenticated');
      return fetchGroupSettleUpPlan(accessToken, groupId, simplifyPreview);
    },
    enabled: Boolean(accessToken && groupId && !hasLeftGroup),
  });

  const settlementsQuery = useInfiniteQuery({
    queryKey: ['settlements', 'group', groupId],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      if (!accessToken) throw new Error('Not authenticated');
      return fetchSettlements(accessToken, {
        groupId,
        cursor: pageParam,
        limit: 15,
      });
    },
    getNextPageParam: (lastPage) => lastPage.next_cursor ?? undefined,
    enabled: Boolean(accessToken && groupId && !hasLeftGroup),
  });

  const groupSettlements =
    settlementsQuery.data?.pages.flatMap((p) => p.settlements) ?? [];

  const expensesQuery = useInfiniteQuery({
    queryKey: [
      'expenses',
      'group',
      groupId,
      expenseSearch.trim(),
      expenseCategory,
      dateFrom,
      dateTo,
    ],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      if (!accessToken) throw new Error('Not authenticated');
      return fetchExpenses(accessToken, {
        groupId,
        q: expenseSearch.trim() || undefined,
        category: expenseCategory || undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        cursor: pageParam,
        limit: 15,
      });
    },
    getNextPageParam: (lastPage) => lastPage.next_cursor ?? undefined,
    enabled: Boolean(accessToken && groupId && !hasLeftGroup),
  });

  const groupExpenses = expensesQuery.data?.pages.flatMap((p) => p.expenses) ?? [];

  const editForm = useForm<GroupFormValues>({
    resolver: zodResolver(groupFormSchema),
    defaultValues: { name: '', groupType: 'trip', simplifyDebts: true },
  });
  const selectedType = useWatch({ control: editForm.control, name: 'groupType' });
  const simplifyDebts = useWatch({ control: editForm.control, name: 'simplifyDebts' });

  const addMemberForm = useForm<EmailInviteValues>({
    resolver: zodResolver(emailInviteSchema),
    defaultValues: { email: '' },
  });

  function openEditModal(target: GroupDetailDto) {
    setEditError(null);
    editForm.reset({
      name: target.name,
      groupType: target.group_type,
      simplifyDebts: target.simplify_debts,
    });
    setEditOpen(true);
  }

  async function syncGroupCache(updated: GroupDetailDto) {
    queryClient.setQueryData(['group', updated.id], updated);
    await queryClient.invalidateQueries({ queryKey: ['groups'] });
  }

  const updateMutation = useMutation({
    mutationFn: (values: GroupFormValues) => {
      if (!accessToken) throw new Error('Not authenticated');
      return updateGroup(accessToken, groupId, {
        name: values.name.trim(),
        group_type: values.groupType,
        simplify_debts: values.simplifyDebts,
      });
    },
    onSuccess: async (updated) => {
      await syncGroupCache(updated);
      setEditOpen(false);
      showToast({ message: `Updated "${updated.name}"`, tone: 'success' });
    },
    onError: (err) => {
      setEditError(err instanceof Error ? err.message : 'Unable to update group.');
    },
  });

  const simplifyToggleMutation = useMutation({
    mutationFn: (nextVal: boolean) => {
      if (!accessToken) throw new Error('Not authenticated');
      return updateGroup(accessToken, groupId, { simplify_debts: nextVal });
    },
    onSuccess: async (updated) => {
      setSimplifyPreview(undefined);
      await syncGroupCache(updated);
      await queryClient.invalidateQueries({ queryKey: ['settle-plan', groupId] });
      showToast({
        message: `Simplify debts turned ${updated.simplify_debts ? 'ON' : 'OFF'}`,
      });
    },
    onError: (err) => {
      showToast({
        message: err instanceof Error ? err.message : 'Unable to toggle Simplify debts.',
        tone: 'danger',
      });
    },
  });

  const restoreSettlementMutation = useMutation({
    mutationFn: (settlementId: string) => {
      if (!accessToken) throw new Error('Not authenticated');
      return restoreSettlement(accessToken, settlementId);
    },
    onSuccess: async (restored) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['settlements'] }),
        queryClient.invalidateQueries({ queryKey: ['settle-plan', groupId] }),
        queryClient.invalidateQueries({ queryKey: ['group', groupId] }),
        queryClient.invalidateQueries({ queryKey: ['groups'] }),
        queryClient.invalidateQueries({ queryKey: ['balances'] }),
        queryClient.invalidateQueries({ queryKey: ['activity'] }),
      ]);
      showToast({
        message: `Restored ${formatINR(restored.amount_paise)} settlement`,
        tone: 'success',
      });
    },
  });

  const deleteSettlementMutation = useMutation({
    mutationFn: (item: SettlementDto) => {
      if (!accessToken) throw new Error('Not authenticated');
      return deleteSettlement(accessToken, item.id);
    },
    onSuccess: async (deleted) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['settlements'] }),
        queryClient.invalidateQueries({ queryKey: ['settle-plan', groupId] }),
        queryClient.invalidateQueries({ queryKey: ['group', groupId] }),
        queryClient.invalidateQueries({ queryKey: ['groups'] }),
        queryClient.invalidateQueries({ queryKey: ['balances'] }),
        queryClient.invalidateQueries({ queryKey: ['activity'] }),
      ]);
      showToast({
        message: `Removed ${formatINR(deleted.amount_paise)} settlement`,
        actionLabel: 'Undo',
        onAction: () => restoreSettlementMutation.mutate(deleted.id),
      });
    },
    onError: (err) => {
      showToast({
        message: err instanceof Error ? err.message : 'Unable to delete settlement.',
        tone: 'danger',
      });
    },
  });

  const remindMutation = useMutation({
    mutationFn: (recipientId: string) => {
      if (!accessToken) throw new Error('Not authenticated');
      return sendPaymentReminder(accessToken, {
        group_id: groupId,
        recipient_id: recipientId,
        channel: 'email',
      });
    },
    onSuccess: (res) => {
      showToast({
        message:
          res.delivery_status === 'sent'
            ? `Email & app reminder sent to ${res.recipient_name}`
            : `In-app reminder sent to ${res.recipient_name}`,
        tone: 'success',
      });
    },
    onError: (err) => {
      showToast({
        message: err instanceof Error ? err.message : 'Unable to send reminder.',
        tone: 'danger',
      });
    },
  });

  async function handleExport(kind: 'csv' | 'pdf') {
    if (!accessToken || !groupQuery.data) return;
    setExportBusy(kind);
    try {
      if (kind === 'csv') {
        await downloadGroupCsv(accessToken, groupId, groupQuery.data.name);
      } else {
        await downloadGroupPdf(accessToken, groupId, groupQuery.data.name);
      }
      showToast({
        message: `Downloaded ${kind.toUpperCase()} statement`,
        tone: 'success',
      });
    } catch (err) {
      showToast({
        message:
          err instanceof Error ? err.message : `Unable to export ${kind.toUpperCase()}.`,
        tone: 'danger',
      });
    } finally {
      setExportBusy(null);
    }
  }

  const archiveMutation = useMutation({
    mutationFn: (archive: boolean) => {
      if (!accessToken) throw new Error('Not authenticated');
      return archive
        ? archiveGroup(accessToken, groupId)
        : unarchiveGroup(accessToken, groupId);
    },
    onSuccess: async (updated) => {
      await syncGroupCache(updated);
      showToast({
        message: updated.archived_at ? 'Group archived' : 'Group restored to active',
      });
    },
    onError: (err) => {
      showToast({
        message: err instanceof Error ? err.message : 'Unable to change archive status.',
        tone: 'danger',
      });
    },
  });

  const leaveMutation = useMutation({
    mutationFn: () => {
      if (!accessToken) throw new Error('Not authenticated');
      return leaveGroup(accessToken, groupId);
    },
    onSuccess: async () => {
      setHasLeftGroup(true);
      setLeaveOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['groups'] });
      showToast({ message: 'Left group cleanly' });
      navigate('/groups', { replace: true });
    },
    onError: (err) => {
      setLeaveError(err instanceof Error ? err.message : 'Unable to leave group.');
    },
  });

  const addMemberMutation = useMutation({
    mutationFn: (values: EmailInviteValues) => {
      if (!accessToken) throw new Error('Not authenticated');
      return addGroupMember(accessToken, groupId, { email: values.email });
    },
    onSuccess: async (updated) => {
      await syncGroupCache(updated);
      addMemberForm.reset();
      setAddMemberOpen(false);
      showToast({ message: 'Member added to group', tone: 'success' });
    },
    onError: (err) => {
      setAddMemberError(err instanceof Error ? err.message : 'Unable to add member.');
    },
  });

  const roleMutation = useMutation({
    mutationFn: (params: { userId: string; role: 'admin' | 'member' }) => {
      if (!accessToken) throw new Error('Not authenticated');
      return updateGroupMemberRole(accessToken, groupId, params.userId, params.role);
    },
    onSuccess: async (updated) => {
      await syncGroupCache(updated);
      showToast({ message: 'Member role updated', tone: 'success' });
    },
    onError: (err) => {
      showToast({
        message: err instanceof Error ? err.message : 'Unable to update role.',
        tone: 'danger',
      });
    },
  });

  const removeMemberMutation = useMutation({
    mutationFn: (userId: string) => {
      if (!accessToken) throw new Error('Not authenticated');
      return removeGroupMember(accessToken, groupId, userId);
    },
    onSuccess: async (updated) => {
      await syncGroupCache(updated);
      setConfirmRemoveMember(null);
      showToast({ message: 'Member removed from group' });
    },
    onError: (err) => {
      showToast({
        message: err instanceof Error ? err.message : 'Unable to remove member.',
        tone: 'danger',
      });
    },
  });

  const createInviteMutation = useMutation({
    mutationFn: () => {
      if (!accessToken) throw new Error('Not authenticated');
      return createGroupInvite(accessToken, groupId, expiryHours);
    },
    onSuccess: async (invite) => {
      await queryClient.invalidateQueries({ queryKey: ['group', groupId] });
      showToast({
        message: `Invite code ${invite.code} created`,
        tone: 'success',
      });
    },
    onError: (err) => {
      showToast({
        message: err instanceof Error ? err.message : 'Unable to generate invite.',
        tone: 'danger',
      });
    },
  });

  const revokeInviteMutation = useMutation({
    mutationFn: (inviteId: string) => {
      if (!accessToken) throw new Error('Not authenticated');
      return revokeGroupInvite(accessToken, groupId, inviteId);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['group', groupId] });
      showToast({ message: 'Invite link revoked' });
    },
    onError: (err) => {
      showToast({
        message: err instanceof Error ? err.message : 'Unable to revoke invite.',
        tone: 'danger',
      });
    },
  });

  const restoreExpenseMutation = useMutation({
    mutationFn: (expenseId: string) => {
      if (!accessToken) throw new Error('Not authenticated');
      return restoreExpense(accessToken, expenseId);
    },
    onSuccess: async (restored) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['expenses'] }),
        queryClient.invalidateQueries({ queryKey: ['group', groupId] }),
        queryClient.invalidateQueries({ queryKey: ['groups'] }),
        queryClient.invalidateQueries({ queryKey: ['activity'] }),
      ]);
      showToast({
        message: `Restored "${restored.description}"`,
        tone: 'success',
      });
    },
    onError: (err) => {
      showToast({
        message: err instanceof Error ? err.message : 'Unable to restore expense.',
        tone: 'danger',
      });
    },
  });

  const deleteExpenseMutation = useMutation({
    mutationFn: (expense: ExpenseSummaryDto) => {
      if (!accessToken) throw new Error('Not authenticated');
      return deleteExpense(accessToken, expense.id);
    },
    onSuccess: async (deleted) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['expenses'] }),
        queryClient.invalidateQueries({ queryKey: ['group', groupId] }),
        queryClient.invalidateQueries({ queryKey: ['groups'] }),
        queryClient.invalidateQueries({ queryKey: ['activity'] }),
      ]);
      showToast({
        message: `Deleted "${deleted.description}"`,
        actionLabel: 'Undo',
        onAction: () => restoreExpenseMutation.mutate(deleted.id),
      });
    },
    onError: (err) => {
      showToast({
        message: err instanceof Error ? err.message : 'Unable to delete expense.',
        tone: 'danger',
      });
    },
  });

  async function copyText(label: string, value: string) {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      }
      showToast({ message: `${label} copied to clipboard`, tone: 'success' });
    } catch {
      showToast({ message: `${label}: ${value}` });
    }
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <Link
          to="/groups"
          className="theme-focus inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to groups</span>
        </Link>

        {groupQuery.isLoading ? (
          <div className="space-y-4">
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : groupQuery.error ? (
          <Card padding="lg" className="space-y-3 border-[var(--negative-fg)]/40">
            <h1 className="font-display text-xl font-bold text-[var(--negative-fg)]">
              Could not open group
            </h1>
            <p className="text-sm text-[var(--text-muted)]">
              {groupQuery.error instanceof Error
                ? groupQuery.error.message
                : 'Group unavailable'}
            </p>
            <Button variant="secondary" onClick={() => navigate('/groups')}>
              Return to Groups
            </Button>
          </Card>
        ) : (
          groupQuery.data &&
          (() => {
            const group = groupQuery.data;
            const meta = getGroupTypeMeta(group.group_type);
            const TypeIcon = meta.Icon;
            const isAdmin = group.my_role === 'admin';
            const isArchived = Boolean(group.archived_at);
            const adminCount = group.members.filter((m) => m.role === 'admin').length;
            const soleAdminBlocked =
              isAdmin && adminCount <= 1 && group.members.length > 1;
            const canLeaveZero = group.my_net_paise === 0 && !soleAdminBlocked;

            return (
              <>
                <Card variant="hero" padding="lg" className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        style={meta.badgeStyle}
                        className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                      >
                        <TypeIcon className="h-3 w-3" aria-hidden="true" />
                        <span>
                          {meta.label} · {group.members.length}{' '}
                          {group.members.length === 1 ? 'member' : 'members'}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--hero-subcard-bg)] border border-[var(--hero-subcard-border)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-hero)]">
                        <CheckCircle2
                          className="h-3 w-3 text-[var(--positive-fg)]"
                          aria-hidden="true"
                        />
                        <span>Simplify: {group.simplify_debts ? 'ON' : 'OFF'}</span>
                      </span>
                      {isArchived && (
                        <span className="rounded-full bg-[var(--amber-soft-bg)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--amber-soft-fg)]">
                          Archived
                        </span>
                      )}
                    </div>
                    <AvatarStack names={group.members.map((m) => m.full_name)} />
                  </div>

                  <div className="space-y-1">
                    <h1 className="font-display text-2xl font-bold text-[var(--text-hero)] sm:text-3xl">
                      {group.name}
                    </h1>
                    <BalanceLabel paise={group.my_net_paise} className="text-lg" />
                  </div>

                  <div className="flex flex-wrap gap-2 border-t border-[var(--hero-subcard-border)] pt-4">
                    {!isArchived && (
                      <>
                        <Button
                          variant="primary"
                          size="sm"
                          leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                          onClick={() => {
                            setEditingExpense(null);
                            setExpenseSheetOpen(true);
                          }}
                        >
                          Add expense
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          leftIcon={
                            <HandCoins className="h-3.5 w-3.5" aria-hidden="true" />
                          }
                          onClick={() => {
                            const firstTx =
                              settlePlanQuery.data?.suggested_payments.find(
                                (p) =>
                                  p.from_user.user_id === profile?.id ||
                                  p.to_user.user_id === profile?.id
                              ) ?? settlePlanQuery.data?.suggested_payments[0];
                            setSettleConfig({
                              fromUserId: firstTx?.from_user.user_id ?? profile?.id,
                              toUserId: firstTx?.to_user.user_id,
                              amountPaise: firstTx?.amount_paise,
                            });
                          }}
                        >
                          Settle up
                        </Button>
                      </>
                    )}
                    {isAdmin && !isArchived && (
                      <>
                        <Button
                          variant="secondary"
                          size="sm"
                          leftIcon={<Link2 className="h-3.5 w-3.5" aria-hidden="true" />}
                          onClick={() => setTab('invites')}
                        >
                          Invite link
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          leftIcon={<Edit3 className="h-3.5 w-3.5" aria-hidden="true" />}
                          onClick={() => openEditModal(group)}
                        >
                          Rename &amp; settings
                        </Button>
                      </>
                    )}
                    {isAdmin && (
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={archiveMutation.isPending}
                        leftIcon={
                          isArchived ? (
                            <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                          )
                        }
                        onClick={() => archiveMutation.mutate(!isArchived)}
                      >
                        {isArchived ? 'Unarchive group' : 'Archive group'}
                      </Button>
                    )}
                    <Button
                      variant="danger"
                      size="sm"
                      leftIcon={<LogOut className="h-3.5 w-3.5" aria-hidden="true" />}
                      onClick={() => {
                        setLeaveError(null);
                        setLeaveOpen(true);
                      }}
                    >
                      Leave group
                    </Button>
                  </div>
                </Card>

                {/* Accessible Tabs */}
                <div
                  role="tablist"
                  aria-label="Group sections"
                  className="inline-flex flex-wrap gap-1.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5"
                >
                  {(
                    [
                      ['expenses', `Expenses (${groupExpenses.length})`],
                      ['balances', 'Balances'],
                      ['totals', 'Totals'],
                      ...(group.group_type === 'mess'
                        ? ([['mess', 'Mess']] as const)
                        : []),
                      ['recurring', 'Recurring'],
                      ['members', `Members (${group.members.length})`],
                      ['invites', `Invites (${group.invites.length})`],
                      ['overview', 'Overview'],
                    ] as const
                  ).map(([id, label]) => {
                    const selected = tab === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => setTab(id)}
                        className={`theme-focus min-h-[44px] rounded-[calc(var(--radius-control)-4px)] px-4 text-xs font-bold ${
                          selected
                            ? 'bg-[var(--accent-bg)] text-[var(--accent-fg)]'
                            : 'text-[var(--text-muted)] hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>

                {tab === 'expenses' && (
                  <div role="tabpanel" className="space-y-4">
                    <Card padding="md" className="space-y-3">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <Input
                          label="Search expenses"
                          placeholder="Search description or notes..."
                          leftIcon={<Search className="h-4 w-4" aria-hidden="true" />}
                          value={expenseSearch}
                          onChange={(e) => setExpenseSearch(e.target.value)}
                        />

                        <div className="space-y-1.5">
                          <label
                            htmlFor="group-expense-category"
                            className="block text-xs font-semibold text-[var(--text-muted)]"
                          >
                            Category
                          </label>
                          <select
                            id="group-expense-category"
                            value={expenseCategory}
                            onChange={(e) =>
                              setExpenseCategory(
                                e.target.value as ExpenseCategoryDto | ''
                              )
                            }
                            className="theme-focus min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3 text-sm text-[var(--text-primary)]"
                          >
                            <option value="">All categories</option>
                            {EXPENSE_CATEGORIES.map((item) => (
                              <option key={item.value} value={item.value}>
                                {item.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <Input
                          label="From date (IST)"
                          type="date"
                          value={dateFrom}
                          onChange={(e) => setDateFrom(e.target.value)}
                        />

                        <Input
                          label="To date (IST)"
                          type="date"
                          value={dateTo}
                          onChange={(e) => setDateTo(e.target.value)}
                        />
                      </div>

                      {(expenseSearch || expenseCategory || dateFrom || dateTo) && (
                        <div className="flex justify-end">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setExpenseSearch('');
                              setExpenseCategory('');
                              setDateFrom('');
                              setDateTo('');
                            }}
                          >
                            Clear filters
                          </Button>
                        </div>
                      )}
                    </Card>

                    {expensesQuery.isLoading ? (
                      <div className="space-y-3">
                        <SkeletonCard />
                        <SkeletonCard />
                      </div>
                    ) : expensesQuery.error ? (
                      <Card
                        padding="lg"
                        className="space-y-3 border-[var(--negative-fg)]/40"
                      >
                        <h2 className="font-display text-base font-bold text-[var(--negative-fg)]">
                          Could not load group expenses
                        </h2>
                        <Button
                          variant="secondary"
                          onClick={() => void expensesQuery.refetch()}
                        >
                          Retry
                        </Button>
                      </Card>
                    ) : groupExpenses.length === 0 ? (
                      <Card padding="lg" className="space-y-3 text-center">
                        <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-[var(--bg-raised)] text-[var(--text-muted)]">
                          <ReceiptIndianRupee className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <h2 className="font-display text-lg font-bold">
                          {expenseSearch || expenseCategory || dateFrom || dateTo
                            ? 'No matching expenses'
                            : 'No expenses in this group yet'}
                        </h2>
                        <p className="mx-auto max-w-md text-sm text-[var(--text-muted)]">
                          {expenseSearch || expenseCategory || dateFrom || dateTo
                            ? 'Adjust your search or date filters to view earlier bills.'
                            : 'Record who paid and split equally, by exact rupee amounts, percentages, or shares.'}
                        </p>
                        {!isArchived &&
                          !expenseSearch &&
                          !expenseCategory &&
                          !dateFrom &&
                          !dateTo && (
                            <div className="pt-1">
                              <Button
                                variant="primary"
                                onClick={() => {
                                  setEditingExpense(null);
                                  setExpenseSheetOpen(true);
                                }}
                              >
                                Add expense
                              </Button>
                            </div>
                          )}
                      </Card>
                    ) : (
                      <div className="space-y-3">
                        {groupExpenses.map((item) => (
                          <ExpenseRowCard
                            key={item.id}
                            expense={item}
                            currentUserId={profile?.id ?? ''}
                            onEdit={(target) => {
                              setEditingExpense(target);
                              setExpenseSheetOpen(true);
                            }}
                            onDelete={(target) => deleteExpenseMutation.mutate(target)}
                            deletingId={
                              deleteExpenseMutation.isPending
                                ? (deleteExpenseMutation.variables?.id ?? null)
                                : null
                            }
                          />
                        ))}

                        {expensesQuery.hasNextPage && (
                          <div className="flex justify-center pt-2">
                            <Button
                              variant="secondary"
                              loading={expensesQuery.isFetchingNextPage}
                              onClick={() => void expensesQuery.fetchNextPage()}
                            >
                              Load more expenses
                            </Button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {tab === 'balances' && (
                  <div role="tabpanel" className="space-y-5">
                    {settlePlanQuery.isLoading ? (
                      <SkeletonCard />
                    ) : settlePlanQuery.data ? (
                      (() => {
                        const plan = settlePlanQuery.data;
                        const activeSimplify = plan.effective_simplify;
                        return (
                          <>
                            <Card
                              padding="md"
                              className="flex flex-wrap items-center justify-between gap-3"
                            >
                              <div className="space-y-0.5">
                                <h2 className="font-display text-base font-bold">
                                  Settle-up plan
                                </h2>
                                <p className="text-xs text-[var(--text-muted)]">
                                  {activeSimplify
                                    ? `Simplified using minimal heap transfers (${plan.suggested_payments.length} ${plan.suggested_payments.length === 1 ? 'payment' : 'payments'}).`
                                    : `Showing uncollapsed pairwise debts (${plan.suggested_payments.length} ${plan.suggested_payments.length === 1 ? 'transfer' : 'transfers'}).`}
                                </p>
                              </div>

                              <button
                                type="button"
                                role="switch"
                                aria-checked={activeSimplify}
                                disabled={simplifyToggleMutation.isPending}
                                onClick={() => {
                                  const nextVal = !activeSimplify;
                                  if (isAdmin && !isArchived) {
                                    simplifyToggleMutation.mutate(nextVal);
                                  } else {
                                    setSimplifyPreview(nextVal);
                                  }
                                }}
                                className="theme-focus inline-flex min-h-[44px] items-center gap-2.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3.5 text-xs font-semibold"
                              >
                                <span>Simplify debts</span>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                    activeSimplify
                                      ? 'bg-[var(--accent-bg)] text-[var(--accent-fg)]'
                                      : 'bg-[var(--bg-surface)] text-[var(--text-muted)]'
                                  }`}
                                >
                                  {activeSimplify ? 'ON' : 'OFF'}
                                </span>
                              </button>
                            </Card>

                            {plan.suggested_payments.length === 0 ? (
                              <Card padding="lg" className="space-y-2 text-center">
                                <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-[var(--positive-soft-bg)] text-[var(--positive-soft-fg)]">
                                  <Check className="h-6 w-6" aria-hidden="true" />
                                </span>
                                <h3 className="font-display text-lg font-bold">
                                  All balances settled
                                </h3>
                                <p className="text-xs text-[var(--text-muted)]">
                                  Every member in {group.name} sits at ₹0.00.
                                </p>
                              </Card>
                            ) : (
                              <div className="space-y-2.5">
                                {plan.suggested_payments.map((tx) => (
                                  <Card
                                    key={`${tx.from_user.user_id}-${tx.to_user.user_id}`}
                                    padding="md"
                                    className="flex flex-wrap items-center justify-between gap-3"
                                  >
                                    <div className="flex min-w-0 items-center gap-3">
                                      <Avatar
                                        name={tx.from_user.full_name}
                                        src={tx.from_user.avatar_url}
                                        size="sm"
                                      />
                                      <ArrowRight
                                        className="h-4 w-4 shrink-0 text-[var(--text-muted)]"
                                        aria-hidden="true"
                                      />
                                      <Avatar
                                        name={tx.to_user.full_name}
                                        src={tx.to_user.avatar_url}
                                        size="sm"
                                      />
                                      <div className="min-w-0">
                                        <p className="text-sm font-semibold">
                                          <span className="font-bold">
                                            {tx.from_user.user_id === profile?.id
                                              ? 'You'
                                              : tx.from_user.full_name}
                                          </span>{' '}
                                          {tx.from_user.user_id === profile?.id
                                            ? 'pay'
                                            : 'pays'}{' '}
                                          <span className="font-bold">
                                            {tx.to_user.user_id === profile?.id
                                              ? 'You'
                                              : tx.to_user.full_name}
                                          </span>
                                        </p>
                                        <p className="font-display text-base font-bold tabular-nums text-[var(--positive-fg)]">
                                          {formatINR(tx.amount_paise)}
                                        </p>
                                      </div>
                                    </div>

                                    {!isArchived && (
                                      <div className="flex flex-wrap items-center gap-2">
                                        {tx.to_user.user_id === profile?.id && (
                                          <Button
                                            variant="secondary"
                                            size="sm"
                                            disabled={
                                              !isOnline || remindMutation.isPending
                                            }
                                            leftIcon={
                                              <BellRing
                                                className="h-3.5 w-3.5"
                                                aria-hidden="true"
                                              />
                                            }
                                            onClick={() =>
                                              remindMutation.mutate(tx.from_user.user_id)
                                            }
                                          >
                                            Remind
                                          </Button>
                                        )}
                                        {tx.upi_link && !isDesktopDevice && (
                                          <a
                                            href={tx.upi_link}
                                            className="theme-focus inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                                          >
                                            <span>Pay UPI</span>
                                            <ExternalLink
                                              className="h-3.5 w-3.5"
                                              aria-hidden="true"
                                            />
                                          </a>
                                        )}
                                        <Button
                                          variant="primary"
                                          size="sm"
                                          disabled={!isOnline}
                                          onClick={() =>
                                            setSettleConfig({
                                              fromUserId: tx.from_user.user_id,
                                              toUserId: tx.to_user.user_id,
                                              amountPaise: tx.amount_paise,
                                            })
                                          }
                                        >
                                          Settle up
                                        </Button>
                                      </div>
                                    )}
                                  </Card>
                                ))}
                              </div>
                            )}

                            <section className="space-y-2.5">
                              <h3 className="font-display text-base font-bold">
                                Member balances
                              </h3>
                              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                                {plan.member_balances.map((m) => (
                                  <Card
                                    key={m.user_id}
                                    padding="md"
                                    className="flex items-center justify-between gap-3"
                                  >
                                    <div className="flex min-w-0 items-center gap-2.5">
                                      <Avatar
                                        name={m.full_name}
                                        src={m.avatar_url}
                                        size="sm"
                                      />
                                      <div className="min-w-0">
                                        <p className="truncate text-sm font-bold">
                                          {m.user_id === profile?.id
                                            ? `${m.full_name} (You)`
                                            : m.full_name}
                                        </p>
                                        {m.upi_id && (
                                          <p className="truncate text-[11px] text-[var(--text-muted)]">
                                            UPI: {m.upi_id}
                                          </p>
                                        )}
                                      </div>
                                    </div>
                                    <BalanceLabel
                                      paise={m.net_paise}
                                      className="text-xs"
                                    />
                                  </Card>
                                ))}
                              </div>
                            </section>

                            <section className="space-y-2.5">
                              <h3 className="font-display text-base font-bold">
                                Settlement records ({groupSettlements.length})
                              </h3>
                              {groupSettlements.length === 0 ? (
                                <Card
                                  padding="md"
                                  className="text-xs text-[var(--text-muted)]"
                                >
                                  No settlements recorded yet. Settlements are stored
                                  separately and never alter expenses.
                                </Card>
                              ) : (
                                <div className="space-y-2.5">
                                  {groupSettlements.map((stl) => (
                                    <Card
                                      key={stl.id}
                                      padding="md"
                                      className="flex flex-wrap items-center justify-between gap-3"
                                    >
                                      <div className="min-w-0 space-y-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                          <span className="rounded-full bg-[var(--positive-soft-bg)] px-2.5 py-0.5 text-[11px] font-bold uppercase text-[var(--positive-soft-fg)]">
                                            {stl.method}
                                          </span>
                                          <span className="text-sm font-semibold">
                                            {stl.from_user.full_name} paid{' '}
                                            {stl.to_user.full_name}
                                          </span>
                                        </div>
                                        <p className="text-[11px] text-[var(--text-muted)]">
                                          {formatISTDateTime(stl.settled_at)}
                                          {stl.note ? ` · ${stl.note}` : ''}
                                        </p>
                                      </div>

                                      <div className="flex items-center gap-2">
                                        <span className="font-display text-base font-bold tabular-nums text-[var(--positive-fg)]">
                                          {formatINR(stl.amount_paise)}
                                        </span>
                                        {stl.can_delete && (
                                          <Button
                                            variant="ghost"
                                            size="sm"
                                            aria-label={`Remove settlement ${formatINR(stl.amount_paise)}`}
                                            onClick={() =>
                                              deleteSettlementMutation.mutate(stl)
                                            }
                                          >
                                            <Trash2
                                              className="h-3.5 w-3.5"
                                              aria-hidden="true"
                                            />
                                          </Button>
                                        )}
                                      </div>
                                    </Card>
                                  ))}
                                  {settlementsQuery.hasNextPage && (
                                    <div className="flex justify-center pt-1">
                                      <Button
                                        variant="secondary"
                                        size="sm"
                                        loading={settlementsQuery.isFetchingNextPage}
                                        onClick={() =>
                                          void settlementsQuery.fetchNextPage()
                                        }
                                      >
                                        Load more settlements
                                      </Button>
                                    </div>
                                  )}
                                </div>
                              )}
                            </section>
                          </>
                        );
                      })()
                    ) : null}
                  </div>
                )}

                {tab === 'totals' && (
                  <div role="tabpanel" className="space-y-4">
                    {settlePlanQuery.isLoading ? (
                      <SkeletonCard />
                    ) : (
                      settlePlanQuery.data && (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-[var(--text-muted)]">
                              Group spend analytics, category distribution &amp; exports
                            </p>
                            <div className="flex flex-wrap gap-2">
                              <Button
                                variant="secondary"
                                size="sm"
                                loading={exportBusy === 'csv'}
                                disabled={exportBusy !== null || !isOnline}
                                leftIcon={
                                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                                }
                                onClick={() => void handleExport('csv')}
                              >
                                Export CSV
                              </Button>
                              <Button
                                variant="secondary"
                                size="sm"
                                loading={exportBusy === 'pdf'}
                                disabled={exportBusy !== null || !isOnline}
                                leftIcon={
                                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                                }
                                onClick={() => void handleExport('pdf')}
                              >
                                Export PDF
                              </Button>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                            <Card padding="md" className="space-y-1">
                              <span className="text-xs font-semibold text-[var(--text-muted)]">
                                Total group spend
                              </span>
                              <p className="font-display text-2xl font-bold tabular-nums">
                                {formatINR(settlePlanQuery.data.total_spend_paise)}
                              </p>
                            </Card>
                            <Card padding="md" className="space-y-1">
                              <span className="text-xs font-semibold text-[var(--text-muted)]">
                                Total settled
                              </span>
                              <p className="font-display text-2xl font-bold tabular-nums text-[var(--positive-fg)]">
                                {formatINR(settlePlanQuery.data.total_settled_paise)}
                              </p>
                            </Card>
                            <Card padding="md" className="space-y-1">
                              <span className="text-xs font-semibold text-[var(--text-muted)]">
                                Ledger activity
                              </span>
                              <p className="font-display text-base font-bold">
                                {settlePlanQuery.data.expense_count}{' '}
                                {settlePlanQuery.data.expense_count === 1
                                  ? 'expense'
                                  : 'expenses'}{' '}
                                · {settlePlanQuery.data.settlement_count}{' '}
                                {settlePlanQuery.data.settlement_count === 1
                                  ? 'settlement'
                                  : 'settlements'}
                              </p>
                            </Card>
                          </div>

                          <Suspense fallback={<SkeletonCard />}>
                            <GroupAnalyticsCharts
                              categoryTotals={settlePlanQuery.data.category_totals}
                              memberBalances={settlePlanQuery.data.member_balances}
                            />
                          </Suspense>

                          <Card padding="lg" className="space-y-3">
                            <h2 className="font-display text-base font-bold">
                              Spend by category
                            </h2>
                            {settlePlanQuery.data.category_totals.length === 0 ? (
                              <p className="text-xs text-[var(--text-muted)]">
                                Add expenses to inspect category totals.
                              </p>
                            ) : (
                              <div className="space-y-3">
                                {settlePlanQuery.data.category_totals.map((catRow) => {
                                  const catMeta = getExpenseCategoryMeta(catRow.category);
                                  const CatIcon = catMeta.Icon;
                                  const pct =
                                    settlePlanQuery.data.total_spend_paise > 0
                                      ? Math.round(
                                          (catRow.amount_paise * 100) /
                                            settlePlanQuery.data.total_spend_paise
                                        )
                                      : 0;
                                  return (
                                    <div key={catRow.category} className="space-y-1.5">
                                      <div className="flex items-center justify-between gap-2 text-xs">
                                        <span className="inline-flex items-center gap-2 font-semibold">
                                          <CatIcon
                                            className="h-3.5 w-3.5"
                                            aria-hidden="true"
                                          />
                                          <span>{catMeta.label}</span>
                                          <span className="text-[var(--text-muted)]">
                                            ({catRow.expense_count})
                                          </span>
                                        </span>
                                        <span className="font-display font-bold tabular-nums">
                                          {formatINR(catRow.amount_paise)} ({pct}%)
                                        </span>
                                      </div>
                                      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-raised)]">
                                        <div
                                          className="h-full rounded-full bg-[var(--accent-bg)]"
                                          style={{ width: `${Math.max(pct, 3)}%` }}
                                        />
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </Card>
                        </>
                      )
                    )}
                  </div>
                )}

                {tab === 'members' && (
                  <div role="tabpanel" className="space-y-4">
                    {isAdmin && !isArchived && (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs text-[var(--text-muted)]">
                          Admins can promote members, manage invite links, or remove
                          0-balance members.
                        </p>
                        <Button
                          variant="secondary"
                          size="sm"
                          leftIcon={<UserPlus className="h-4 w-4" aria-hidden="true" />}
                          onClick={() => {
                            setAddMemberError(null);
                            setAddMemberOpen(true);
                          }}
                        >
                          Add member by email
                        </Button>
                      </div>
                    )}

                    <div className="space-y-2.5">
                      {group.members.map((member) => {
                        const isSelf = member.user_id === profile?.id;
                        const memberIsSoleAdmin =
                          member.role === 'admin' &&
                          adminCount <= 1 &&
                          group.members.length > 1;

                        return (
                          <Card
                            key={member.user_id}
                            padding="md"
                            className="flex flex-wrap items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <Avatar
                                name={member.full_name}
                                src={member.avatar_url}
                                size="md"
                              />
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="truncate font-display text-sm font-bold">
                                    {member.full_name}
                                    {isSelf ? ' (You)' : ''}
                                  </span>
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                      member.role === 'admin'
                                        ? 'bg-[var(--positive-soft-bg)] text-[var(--positive-soft-fg)]'
                                        : 'bg-[var(--bg-raised)] text-[var(--text-primary)]'
                                    }`}
                                  >
                                    {member.role === 'admin' ? 'Admin' : 'Member'}
                                  </span>
                                </div>
                                <p className="truncate text-xs text-[var(--text-muted)]">
                                  {member.email}
                                </p>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <BalanceLabel
                                paise={member.net_paise}
                                positivePrefix="Gets back"
                                negativePrefix="Owes"
                                zeroLabel="Settled"
                                className="text-xs sm:text-sm mr-1"
                              />

                              {isAdmin && !isArchived && (
                                <>
                                  {member.role === 'member' ? (
                                    <Button
                                      variant="secondary"
                                      size="sm"
                                      loading={roleMutation.isPending}
                                      leftIcon={
                                        <Shield
                                          className="h-3.5 w-3.5"
                                          aria-hidden="true"
                                        />
                                      }
                                      onClick={() =>
                                        roleMutation.mutate({
                                          userId: member.user_id,
                                          role: 'admin',
                                        })
                                      }
                                    >
                                      Make admin
                                    </Button>
                                  ) : (
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      disabled={memberIsSoleAdmin}
                                      title={
                                        memberIsSoleAdmin
                                          ? 'Promote another member to admin first'
                                          : undefined
                                      }
                                      leftIcon={
                                        <ShieldOff
                                          className="h-3.5 w-3.5"
                                          aria-hidden="true"
                                        />
                                      }
                                      onClick={() =>
                                        roleMutation.mutate({
                                          userId: member.user_id,
                                          role: 'member',
                                        })
                                      }
                                    >
                                      Make member
                                    </Button>
                                  )}

                                  {!isSelf && (
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      aria-label={`Remove ${member.full_name}`}
                                      onClick={() => setConfirmRemoveMember(member)}
                                    >
                                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                                    </Button>
                                  )}
                                </>
                              )}
                            </div>
                          </Card>
                        );
                      })}
                    </div>
                  </div>
                )}

                {tab === 'invites' && (
                  <div role="tabpanel" className="space-y-4">
                    {isAdmin && !isArchived && (
                      <Card padding="md" className="space-y-3">
                        <div className="flex flex-wrap items-end justify-between gap-3">
                          <div className="space-y-1.5">
                            <label
                              htmlFor="invite-expiry-select"
                              className="block text-xs font-semibold text-[var(--text-muted)]"
                            >
                              Link expiry window
                            </label>
                            <select
                              id="invite-expiry-select"
                              value={expiryHours}
                              onChange={(e) => setExpiryHours(Number(e.target.value))}
                              className="theme-focus min-h-[44px] rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3 text-sm font-medium text-[var(--text-primary)]"
                            >
                              <option value={24}>24 hours</option>
                              <option value={168}>7 days (default)</option>
                              <option value={720}>30 days</option>
                            </select>
                          </div>

                          <Button
                            variant="primary"
                            size="md"
                            loading={createInviteMutation.isPending}
                            leftIcon={<Link2 className="h-4 w-4" aria-hidden="true" />}
                            onClick={() => createInviteMutation.mutate()}
                          >
                            Generate invite link
                          </Button>
                        </div>
                      </Card>
                    )}

                    {group.invites.length === 0 ? (
                      <Card padding="lg" className="text-center space-y-2">
                        <h2 className="font-display text-base font-bold">
                          No invite links yet
                        </h2>
                        <p className="text-xs text-[var(--text-muted)]">
                          {isAdmin
                            ? 'Generate an expiring code or shareable link above to invite friends.'
                            : 'Ask a group admin to create an invite link.'}
                        </p>
                      </Card>
                    ) : (
                      <div className="space-y-2.5">
                        {group.invites.map((invite) => {
                          const shareUrl =
                            typeof window !== 'undefined'
                              ? `${window.location.origin}${invite.invite_path}`
                              : invite.invite_path;
                          const active = invite.status === 'active';

                          return (
                            <Card
                              key={invite.id}
                              padding="md"
                              className="flex flex-wrap items-center justify-between gap-3"
                            >
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <code className="rounded bg-[var(--bg-raised)] px-2 py-0.5 font-mono text-xs font-bold text-[var(--text-primary)]">
                                    {invite.code}
                                  </code>
                                  <span
                                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                      active
                                        ? 'bg-[var(--positive-soft-bg)] text-[var(--positive-soft-fg)]'
                                        : 'bg-[var(--negative-soft-bg)] text-[var(--negative-soft-fg)]'
                                    }`}
                                  >
                                    {invite.status}
                                  </span>
                                </div>
                                <p className="truncate text-xs text-[var(--text-muted)]">
                                  {shareUrl} · Expires{' '}
                                  {formatISTDateTime(invite.expires_at)}
                                </p>
                              </div>

                              <div className="flex flex-wrap gap-2">
                                {active && (
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    leftIcon={
                                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                    }
                                    onClick={() => void copyText('Invite link', shareUrl)}
                                  >
                                    Copy link
                                  </Button>
                                )}
                                {isAdmin && active && (
                                  <Button
                                    variant="danger"
                                    size="sm"
                                    loading={revokeInviteMutation.isPending}
                                    leftIcon={
                                      <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                                    }
                                    onClick={() => revokeInviteMutation.mutate(invite.id)}
                                  >
                                    Revoke
                                  </Button>
                                )}
                              </div>
                            </Card>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {tab === 'mess' && group.group_type === 'mess' && (
                  <div role="tabpanel">
                    <MessModePanel groupId={group.id} disabled={isArchived} />
                  </div>
                )}

                {tab === 'recurring' && (
                  <div role="tabpanel">
                    <RecurringRulesPanel
                      groupId={group.id}
                      participants={group.members.map((m) => ({
                        user_id: m.user_id,
                        full_name: m.full_name,
                      }))}
                      disabled={isArchived}
                    />
                  </div>
                )}

                {tab === 'overview' && (
                  <div role="tabpanel" className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <Card padding="md" className="space-y-3">
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-[var(--text-muted)]">
                          Total group spend
                        </p>
                        <p className="font-display text-2xl font-bold tabular-nums">
                          {formatINR(group.total_spend_paise)}
                        </p>
                        <p className="text-xs text-[var(--text-muted)]">
                          Download an audit-ready ledger statement or inspect spend charts
                          in Totals.
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={exportBusy === 'csv'}
                          disabled={exportBusy !== null || !isOnline}
                          leftIcon={
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          }
                          onClick={() => void handleExport('csv')}
                        >
                          Export CSV
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={exportBusy === 'pdf'}
                          disabled={exportBusy !== null || !isOnline}
                          leftIcon={
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          }
                          onClick={() => void handleExport('pdf')}
                        >
                          Export PDF
                        </Button>
                      </div>
                    </Card>
                    <Card padding="md" className="space-y-1.5">
                      <p className="text-xs font-semibold text-[var(--text-muted)]">
                        Your group status
                      </p>
                      <p className="font-display text-xl font-bold">
                        Role: {group.my_role === 'admin' ? 'Admin' : 'Member'}
                      </p>
                      <p className="text-xs text-[var(--text-muted)]">
                        Created {formatISTDateTime(group.created_at)}
                      </p>
                    </Card>
                  </div>
                )}

                {/* Rename & Settings Sheet */}
                <Sheet
                  open={editOpen}
                  onClose={() => setEditOpen(false)}
                  title="Group settings"
                  subtitle="Update the group name, category, or debt simplification preference."
                >
                  <form
                    onSubmit={editForm.handleSubmit((vals) =>
                      updateMutation.mutate(vals)
                    )}
                    className="space-y-4"
                    noValidate
                  >
                    {editError && (
                      <div
                        role="alert"
                        className="rounded-[var(--radius-control)] bg-[var(--negative-soft-bg)] px-3.5 py-2.5 text-xs font-semibold text-[var(--negative-soft-fg)]"
                      >
                        {editError}
                      </div>
                    )}

                    <Input
                      label="Group name"
                      error={editForm.formState.errors.name?.message}
                      {...editForm.register('name')}
                    />

                    <div className="space-y-2">
                      <span className="block text-xs font-semibold text-[var(--text-muted)]">
                        Group type
                      </span>
                      <div
                        role="radiogroup"
                        aria-label="Edit group type"
                        className="grid grid-cols-2 gap-2 sm:grid-cols-3"
                      >
                        {GROUP_TYPE_LIST.map(({ value, label, Icon }) => {
                          const checked = selectedType === value;
                          return (
                            <button
                              key={value}
                              type="button"
                              role="radio"
                              aria-checked={checked}
                              onClick={() =>
                                editForm.setValue('groupType', value as GroupTypeValue)
                              }
                              className={`theme-focus flex min-h-[44px] items-center justify-between gap-2 rounded-[var(--radius-control)] border px-3 py-2 text-xs font-semibold ${
                                checked
                                  ? 'border-[var(--accent-ring)] bg-[var(--positive-soft-bg)] text-[var(--positive-soft-fg)]'
                                  : 'border-[var(--border-subtle)] bg-[var(--bg-raised)] text-[var(--text-primary)]'
                              }`}
                            >
                              <span className="flex items-center gap-1.5">
                                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>{label}</span>
                              </span>
                              {checked && (
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3.5 py-2.5">
                      <span className="text-xs font-bold text-[var(--text-primary)]">
                        Simplify group debts
                      </span>
                      <input
                        type="checkbox"
                        checked={simplifyDebts}
                        onChange={(e) =>
                          editForm.setValue('simplifyDebts', e.target.checked)
                        }
                        className="theme-focus h-5 w-5 rounded accent-[var(--positive-fg)]"
                      />
                    </label>

                    <div className="flex justify-end gap-2">
                      <Button variant="ghost" onClick={() => setEditOpen(false)}>
                        Cancel
                      </Button>
                      <Button
                        type="submit"
                        variant="primary"
                        loading={updateMutation.isPending}
                      >
                        Save changes
                      </Button>
                    </div>
                  </form>
                </Sheet>

                {/* Add Member by Email Sheet */}
                <Sheet
                  open={addMemberOpen}
                  onClose={() => setAddMemberOpen(false)}
                  title="Add verified member"
                  subtitle="Add an existing SplitIt account by email, or generate an invite link."
                >
                  <form
                    onSubmit={addMemberForm.handleSubmit((vals) =>
                      addMemberMutation.mutate(vals)
                    )}
                    className="space-y-4"
                    noValidate
                  >
                    {addMemberError && (
                      <div
                        role="alert"
                        className="rounded-[var(--radius-control)] bg-[var(--negative-soft-bg)] px-3.5 py-2.5 text-xs font-semibold text-[var(--negative-soft-fg)]"
                      >
                        {addMemberError}
                      </div>
                    )}
                    <Input
                      label="Member email"
                      type="email"
                      placeholder="priya.n@iitb.ac.in"
                      error={addMemberForm.formState.errors.email?.message}
                      {...addMemberForm.register('email')}
                    />
                    <div className="flex justify-end gap-2">
                      <Button variant="ghost" onClick={() => setAddMemberOpen(false)}>
                        Cancel
                      </Button>
                      <Button
                        type="submit"
                        variant="primary"
                        loading={addMemberMutation.isPending}
                      >
                        Add member
                      </Button>
                    </div>
                  </form>
                </Sheet>

                {/* Leave Group Sheet */}
                <Sheet
                  open={leaveOpen}
                  onClose={() => setLeaveOpen(false)}
                  title={`Leave ${group.name}?`}
                  subtitle="Members may only leave once their group balance equals ₹0.00."
                >
                  <div className="space-y-4">
                    {leaveError && (
                      <div
                        role="alert"
                        className="rounded-[var(--radius-control)] bg-[var(--negative-soft-bg)] px-3.5 py-2.5 text-xs font-semibold text-[var(--negative-soft-fg)]"
                      >
                        {leaveError}
                      </div>
                    )}

                    {group.my_net_paise !== 0 ? (
                      <div
                        role="alert"
                        className="rounded-[var(--radius-control)] bg-[var(--negative-soft-bg)] px-3.5 py-3 text-xs font-semibold text-[var(--negative-soft-fg)]"
                      >
                        Your current balance is {formatINR(Math.abs(group.my_net_paise))}.
                        Settle your balance to ₹0.00 before leaving this group.
                      </div>
                    ) : soleAdminBlocked ? (
                      <div
                        role="alert"
                        className="rounded-[var(--radius-control)] bg-[var(--amber-soft-bg)] px-3.5 py-3 text-xs font-semibold text-[var(--amber-soft-fg)]"
                      >
                        You are the only admin while other members remain. Promote another
                        member to Admin first, or archive this group instead.
                      </div>
                    ) : (
                      <p className="text-sm text-[var(--text-muted)]">
                        Your group balance is ₹0.00. You can leave now and rejoin later
                        using a new invite link.
                      </p>
                    )}

                    <div className="flex justify-end gap-2">
                      <Button variant="ghost" onClick={() => setLeaveOpen(false)}>
                        Cancel
                      </Button>
                      <Button
                        variant="danger"
                        disabled={!canLeaveZero}
                        loading={leaveMutation.isPending}
                        onClick={() => leaveMutation.mutate()}
                      >
                        Confirm leave
                      </Button>
                    </div>
                  </div>
                </Sheet>

                {/* Remove Member Sheet */}
                <Sheet
                  open={Boolean(confirmRemoveMember)}
                  onClose={() => setConfirmRemoveMember(null)}
                  title="Remove member"
                  subtitle="A member can only be removed once their balance is settled."
                >
                  {confirmRemoveMember && (
                    <div className="space-y-4">
                      {confirmRemoveMember.net_paise !== 0 ? (
                        <div
                          role="alert"
                          className="rounded-[var(--radius-control)] bg-[var(--negative-soft-bg)] px-3.5 py-3 text-xs font-semibold text-[var(--negative-soft-fg)]"
                        >
                          {confirmRemoveMember.full_name} has an unsettled balance of{' '}
                          {formatINR(Math.abs(confirmRemoveMember.net_paise))}. Settle to
                          ₹0.00 before removing.
                        </div>
                      ) : (
                        <p className="text-sm text-[var(--text-muted)]">
                          Remove{' '}
                          <strong className="text-[var(--text-primary)]">
                            {confirmRemoveMember.full_name}
                          </strong>{' '}
                          from {group.name}? Their balance is ₹0.00.
                        </p>
                      )}
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="ghost"
                          onClick={() => setConfirmRemoveMember(null)}
                        >
                          Cancel
                        </Button>
                        <Button
                          variant="danger"
                          disabled={confirmRemoveMember.net_paise !== 0}
                          loading={removeMemberMutation.isPending}
                          onClick={() =>
                            removeMemberMutation.mutate(confirmRemoveMember.user_id)
                          }
                        >
                          Confirm remove
                        </Button>
                      </div>
                    </div>
                  )}
                </Sheet>

                <ExpenseFormSheet
                  open={expenseSheetOpen}
                  onClose={() => {
                    setExpenseSheetOpen(false);
                    setEditingExpense(null);
                  }}
                  expense={editingExpense}
                  group={{
                    id: group.id,
                    name: group.name,
                    members: group.members.map((m) => ({
                      user_id: m.user_id,
                      full_name: m.full_name,
                    })),
                  }}
                />

                <SettleUpSheet
                  open={Boolean(settleConfig)}
                  onClose={() => setSettleConfig(null)}
                  groupId={group.id}
                  groupName={group.name}
                  participants={group.members.map((m) => ({
                    user_id: m.user_id,
                    full_name: m.full_name,
                    upi_id: m.upi_id,
                  }))}
                  defaultFromUserId={settleConfig?.fromUserId}
                  defaultToUserId={settleConfig?.toUserId}
                  defaultAmountPaise={settleConfig?.amountPaise}
                />
              </>
            );
          })()
        )}
      </div>
    </AppShell>
  );
}

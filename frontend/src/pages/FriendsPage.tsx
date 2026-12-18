import { useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BellRing,
  Check,
  HandCoins,
  Plus,
  ReceiptIndianRupee,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useForm } from 'react-hook-form';
import { ExpenseFormSheet } from '../components/expenses/ExpenseFormSheet';
import { ExpenseRowCard } from '../components/expenses/ExpenseRowCard';
import { BalanceLabel } from '../components/groups/BalanceLabel';
import { AppShell } from '../components/layout/AppShell';
import { SettleUpSheet } from '../components/settlements/SettleUpSheet';
import {
  Avatar,
  Button,
  Card,
  Input,
  Sheet,
  SkeletonCard,
  useToast,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useOnlineStatus } from '../hooks/useOfflineAndPwa';
import {
  acceptFriendRequest,
  deleteExpense,
  deleteSettlement,
  fetchExpenses,
  fetchFriends,
  fetchSettlements,
  removeFriend,
  restoreExpense,
  restoreSettlement,
  sendFriendRequest,
  sendPaymentReminder,
  type ExpenseSummaryDto,
  type FriendPeerDto,
  type SettlementDto,
} from '../lib/api';
import { formatINR, formatISTDateTime } from '../lib/format';
import { emailInviteSchema, type EmailInviteValues } from '../lib/validation';

export function FriendsPage() {
  const { accessToken, profile } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<FriendPeerDto | null>(null);
  const [expenseFriend, setExpenseFriend] = useState<FriendPeerDto | null>(null);
  const [editingExpense, setEditingExpense] = useState<ExpenseSummaryDto | null>(null);
  const [selectedHistoryFriend, setSelectedHistoryFriend] =
    useState<FriendPeerDto | null>(null);
  const [settleFriend, setSettleFriend] = useState<FriendPeerDto | null>(null);

  const friendsQuery = useQuery({
    queryKey: ['friends'],
    queryFn: () => {
      if (!accessToken) throw new Error('Not authenticated');
      return fetchFriends(accessToken);
    },
    enabled: Boolean(accessToken),
  });

  const friendExpensesQuery = useQuery({
    queryKey: ['expenses', 'friend', selectedHistoryFriend?.user_id ?? ''],
    queryFn: () => {
      if (!accessToken || !selectedHistoryFriend) throw new Error('Not ready');
      return fetchExpenses(accessToken, {
        friendId: selectedHistoryFriend.user_id,
        limit: 15,
      });
    },
    enabled: Boolean(accessToken && selectedHistoryFriend),
  });

  const friendSettlementsQuery = useQuery({
    queryKey: ['settlements', 'friend', selectedHistoryFriend?.user_id ?? ''],
    queryFn: () => {
      if (!accessToken || !selectedHistoryFriend) throw new Error('Not ready');
      return fetchSettlements(accessToken, {
        friendId: selectedHistoryFriend.user_id,
        limit: 15,
      });
    },
    enabled: Boolean(accessToken && selectedHistoryFriend),
  });

  const restoreSettlementMutation = useMutation({
    mutationFn: (settlementId: string) => {
      if (!accessToken) throw new Error('Not authenticated');
      return restoreSettlement(accessToken, settlementId);
    },
    onSuccess: async (restored) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['settlements'] }),
        queryClient.invalidateQueries({ queryKey: ['friends'] }),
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
    mutationFn: (stl: SettlementDto) => {
      if (!accessToken) throw new Error('Not authenticated');
      return deleteSettlement(accessToken, stl.id);
    },
    onSuccess: async (deleted) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['settlements'] }),
        queryClient.invalidateQueries({ queryKey: ['friends'] }),
        queryClient.invalidateQueries({ queryKey: ['balances'] }),
        queryClient.invalidateQueries({ queryKey: ['activity'] }),
      ]);
      showToast({
        message: `Removed ${formatINR(deleted.amount_paise)} settlement`,
        actionLabel: 'Undo',
        onAction: () => restoreSettlementMutation.mutate(deleted.id),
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
        queryClient.invalidateQueries({ queryKey: ['friends'] }),
        queryClient.invalidateQueries({ queryKey: ['activity'] }),
      ]);
      showToast({ message: `Restored "${restored.description}"`, tone: 'success' });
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
        queryClient.invalidateQueries({ queryKey: ['friends'] }),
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

  const addForm = useForm<EmailInviteValues>({
    resolver: zodResolver(emailInviteSchema),
    defaultValues: { email: '' },
  });

  const addMutation = useMutation({
    mutationFn: (values: EmailInviteValues) => {
      if (!accessToken) throw new Error('Not authenticated');
      return sendFriendRequest(accessToken, values.email);
    },
    onSuccess: async (peer) => {
      await queryClient.invalidateQueries({ queryKey: ['friends'] });
      setAddError(null);
      addForm.reset();
      setAddOpen(false);
      showToast({
        message:
          peer.status === 'accepted'
            ? `Connected with ${peer.full_name}!`
            : `Friend request sent to ${peer.full_name}`,
        tone: 'success',
      });
    },
    onError: (err) => {
      setAddError(err instanceof Error ? err.message : 'Unable to send friend request.');
    },
  });

  const acceptMutation = useMutation({
    mutationFn: (friendshipId: string) => {
      if (!accessToken) throw new Error('Not authenticated');
      return acceptFriendRequest(accessToken, friendshipId);
    },
    onSuccess: async (peer) => {
      await queryClient.invalidateQueries({ queryKey: ['friends'] });
      showToast({
        message: `${peer.full_name} added to your friends`,
        tone: 'success',
      });
    },
    onError: (err) => {
      showToast({
        message: err instanceof Error ? err.message : 'Unable to accept request.',
        tone: 'danger',
      });
    },
  });

  const isOnline = useOnlineStatus();

  const remindMutation = useMutation({
    mutationFn: (friendId: string) => {
      if (!accessToken) throw new Error('Not authenticated');
      return sendPaymentReminder(accessToken, {
        recipient_id: friendId,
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

  const removeMutation = useMutation({
    mutationFn: (friendshipId: string) => {
      if (!accessToken) throw new Error('Not authenticated');
      return removeFriend(accessToken, friendshipId);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['friends'] });
      setConfirmRemove(null);
      showToast({ message: 'Friend connection removed' });
    },
    onError: (err) => {
      showToast({
        message: err instanceof Error ? err.message : 'Unable to remove friend.',
        tone: 'danger',
      });
    },
  });

  const filteredFriends = useMemo(() => {
    const list = friendsQuery.data?.friends ?? [];
    const term = search.trim().toLowerCase();
    if (!term) return list;
    return list.filter(
      (f) =>
        f.full_name.toLowerCase().includes(term) || f.email.toLowerCase().includes(term)
    );
  }, [friendsQuery.data?.friends, search]);

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold sm:text-3xl">Friends (1:1)</h1>
            <p className="text-sm text-[var(--text-muted)]">
              Direct expenses outside groups — chai, autos, and one-to-one splits.
            </p>
          </div>
          <Button
            variant="primary"
            leftIcon={<UserPlus className="h-4 w-4" aria-hidden="true" />}
            onClick={() => {
              setAddError(null);
              setAddOpen(true);
            }}
          >
            Add friend
          </Button>
        </div>

        {friendsQuery.isLoading ? (
          <div className="space-y-4">
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : friendsQuery.error ? (
          <Card padding="lg" className="space-y-3 border-[var(--negative-fg)]/40">
            <h2 className="font-display text-lg font-bold text-[var(--negative-fg)]">
              Could not load your friends
            </h2>
            <p className="text-sm text-[var(--text-muted)]">
              {friendsQuery.error instanceof Error
                ? friendsQuery.error.message
                : 'Unexpected error'}
            </p>
            <Button variant="secondary" onClick={() => void friendsQuery.refetch()}>
              Retry
            </Button>
          </Card>
        ) : (
          friendsQuery.data && (
            <>
              <Card variant="hero" padding="lg">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-[var(--text-hero-muted)]">
                      Direct 1:1 balance outside groups
                    </p>
                    <BalanceLabel
                      paise={friendsQuery.data.direct_net_paise}
                      zeroLabel="All settled 1:1"
                      className="text-2xl sm:text-3xl"
                    />
                  </div>
                  <div className="flex flex-wrap gap-3 text-xs">
                    <div className="rounded-[var(--radius-control)] border border-[var(--hero-subcard-border)] bg-[var(--hero-subcard-bg)] px-3.5 py-2">
                      <span className="block text-[11px] text-[var(--text-hero-muted)]">
                        Friends owe you
                      </span>
                      <span className="font-display font-bold tabular-nums text-[var(--positive-fg)]">
                        {formatINR(friendsQuery.data.direct_owed_to_you_paise)}
                      </span>
                    </div>
                    <div className="rounded-[var(--radius-control)] border border-[var(--hero-subcard-border)] bg-[var(--hero-subcard-bg)] px-3.5 py-2">
                      <span className="block text-[11px] text-[var(--text-hero-muted)]">
                        You owe friends
                      </span>
                      <span className="font-display font-bold tabular-nums text-[var(--negative-fg)]">
                        {formatINR(friendsQuery.data.direct_you_owe_paise)}
                      </span>
                    </div>
                  </div>
                </div>
              </Card>

              {friendsQuery.data.incoming_requests.length > 0 && (
                <section aria-labelledby="incoming-heading" className="space-y-3">
                  <h2 id="incoming-heading" className="font-display text-lg font-bold">
                    Incoming requests ({friendsQuery.data.incoming_requests.length})
                  </h2>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {friendsQuery.data.incoming_requests.map((req) => (
                      <Card
                        key={req.friendship_id}
                        padding="md"
                        className="flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar name={req.full_name} src={req.avatar_url} size="md" />
                          <div className="min-w-0">
                            <p className="truncate font-display text-sm font-bold">
                              {req.full_name}
                            </p>
                            <p className="truncate text-xs text-[var(--text-muted)]">
                              {req.email}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            variant="primary"
                            size="sm"
                            leftIcon={
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            }
                            onClick={() => acceptMutation.mutate(req.friendship_id)}
                          >
                            Accept
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            leftIcon={<X className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() => removeMutation.mutate(req.friendship_id)}
                          >
                            Decline
                          </Button>
                        </div>
                      </Card>
                    ))}
                  </div>
                </section>
              )}

              <div className="max-w-sm">
                <Input
                  label="Search friends"
                  placeholder="Filter by name or email..."
                  leftIcon={<Search className="h-4 w-4" aria-hidden="true" />}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              {filteredFriends.length === 0 ? (
                <Card padding="lg" className="space-y-3 text-center">
                  <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-[var(--bg-raised)] text-[var(--text-muted)]">
                    <Users className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <h2 className="font-display text-lg font-bold">
                    {search.trim() ? 'No matching friends' : 'No friends added yet'}
                  </h2>
                  <p className="mx-auto max-w-md text-sm text-[var(--text-muted)]">
                    {search.trim()
                      ? 'Clear your filter to view everyone.'
                      : 'Add a verified SplitIt friend by email to track direct 1:1 splits outside groups.'}
                  </p>
                  {!search.trim() && (
                    <div className="pt-1">
                      <Button variant="primary" onClick={() => setAddOpen(true)}>
                        Add friend
                      </Button>
                    </div>
                  )}
                </Card>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {filteredFriends.map((friend) => (
                    <Card key={friend.friendship_id} padding="md" className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar
                            name={friend.full_name}
                            src={friend.avatar_url}
                            size="md"
                          />
                          <div className="min-w-0">
                            <h2 className="truncate font-display text-base font-bold">
                              {friend.full_name}
                            </h2>
                            <p className="truncate text-xs text-[var(--text-muted)]">
                              {friend.email}
                            </p>
                          </div>
                        </div>

                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Remove ${friend.full_name}`}
                          onClick={() => setConfirmRemove(friend)}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3 text-xs">
                        <BalanceLabel
                          paise={friend.direct_net_paise}
                          positivePrefix="Owes you"
                          negativePrefix="You owe"
                          zeroLabel="Settled 1:1"
                          className="text-sm"
                        />
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                          {friend.upi_id && (
                            <span className="rounded-full bg-[var(--bg-raised)] px-2.5 py-0.5 font-semibold text-[var(--text-primary)]">
                              UPI: {friend.upi_id}
                            </span>
                          )}
                          <span className="rounded-full bg-[var(--bg-raised)] px-2.5 py-0.5 font-semibold">
                            {friend.shared_groups_count} shared{' '}
                            {friend.shared_groups_count === 1 ? 'group' : 'groups'}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                          onClick={() => {
                            setEditingExpense(null);
                            setExpenseFriend(friend);
                          }}
                        >
                          1:1 Expense
                        </Button>
                        {friend.direct_net_paise !== 0 && (
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={!isOnline}
                            leftIcon={
                              <HandCoins className="h-3.5 w-3.5" aria-hidden="true" />
                            }
                            onClick={() => setSettleFriend(friend)}
                          >
                            Settle up
                          </Button>
                        )}
                        {friend.direct_net_paise > 0 && (
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={!isOnline || remindMutation.isPending}
                            leftIcon={
                              <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
                            }
                            onClick={() => remindMutation.mutate(friend.user_id)}
                          >
                            Remind
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          leftIcon={
                            <ReceiptIndianRupee
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          }
                          onClick={() =>
                            setSelectedHistoryFriend((prev) =>
                              prev?.user_id === friend.user_id ? null : friend
                            )
                          }
                        >
                          {selectedHistoryFriend?.user_id === friend.user_id
                            ? 'Hide 1:1 splits'
                            : 'View 1:1 splits'}
                        </Button>
                      </div>
                    </Card>
                  ))}
                </div>
              )}

              {selectedHistoryFriend && (
                <section aria-labelledby="direct-splits-heading" className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2
                      id="direct-splits-heading"
                      className="font-display text-lg font-bold"
                    >
                      1:1 Expenses with {selectedHistoryFriend.full_name}
                    </h2>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setSelectedHistoryFriend(null)}
                    >
                      Close
                    </Button>
                  </div>

                  {friendExpensesQuery.isLoading ? (
                    <SkeletonCard />
                  ) : (friendExpensesQuery.data?.expenses.length ?? 0) === 0 ? (
                    <Card padding="md" className="text-sm text-[var(--text-muted)]">
                      No direct 1:1 expenses with {selectedHistoryFriend.full_name} yet.
                    </Card>
                  ) : (
                    <div className="space-y-3">
                      {friendExpensesQuery.data?.expenses.map((exp) => (
                        <ExpenseRowCard
                          key={exp.id}
                          expense={exp}
                          currentUserId={profile?.id ?? ''}
                          onEdit={(target) => {
                            setExpenseFriend(selectedHistoryFriend);
                            setEditingExpense(target);
                          }}
                          onDelete={(target) => deleteExpenseMutation.mutate(target)}
                          deletingId={
                            deleteExpenseMutation.isPending
                              ? (deleteExpenseMutation.variables?.id ?? null)
                              : null
                          }
                        />
                      ))}
                    </div>
                  )}

                  {(friendSettlementsQuery.data?.settlements.length ?? 0) > 0 && (
                    <div className="space-y-2 pt-2">
                      <h3 className="font-display text-sm font-bold">1:1 Settlements</h3>
                      {friendSettlementsQuery.data?.settlements.map((stl) => (
                        <Card
                          key={stl.id}
                          padding="md"
                          className="flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="space-y-0.5 text-xs">
                            <p className="font-semibold">
                              <span className="mr-2 rounded-full bg-[var(--positive-soft-bg)] px-2 py-0.5 text-[10px] font-bold uppercase text-[var(--positive-soft-fg)]">
                                {stl.method}
                              </span>
                              {stl.from_user.full_name} paid {stl.to_user.full_name}
                            </p>
                            <p className="text-[11px] text-[var(--text-muted)]">
                              {formatISTDateTime(stl.settled_at)}
                              {stl.note ? ` · ${stl.note}` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-display text-sm font-bold tabular-nums text-[var(--positive-fg)]">
                              {formatINR(stl.amount_paise)}
                            </span>
                            {stl.can_delete && (
                              <Button
                                variant="ghost"
                                size="sm"
                                aria-label={`Remove 1:1 settlement ${formatINR(stl.amount_paise)}`}
                                onClick={() => deleteSettlementMutation.mutate(stl)}
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </Button>
                            )}
                          </div>
                        </Card>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {friendsQuery.data.outgoing_requests.length > 0 && (
                <section aria-labelledby="outgoing-heading" className="space-y-3">
                  <h2 id="outgoing-heading" className="font-display text-base font-bold">
                    Sent requests ({friendsQuery.data.outgoing_requests.length})
                  </h2>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {friendsQuery.data.outgoing_requests.map((req) => (
                      <Card
                        key={req.friendship_id}
                        padding="md"
                        className="flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar name={req.full_name} src={req.avatar_url} size="sm" />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold">{req.full_name}</p>
                            <p className="truncate text-xs text-[var(--text-muted)]">
                              {req.email} · Pending approval
                            </p>
                          </div>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => removeMutation.mutate(req.friendship_id)}
                        >
                          Cancel
                        </Button>
                      </Card>
                    ))}
                  </div>
                </section>
              )}
            </>
          )
        )}
      </div>

      <Sheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add a SplitIt friend"
        subtitle="Enter a verified friend's email address to connect 1:1."
      >
        <form
          onSubmit={addForm.handleSubmit((vals) => addMutation.mutate(vals))}
          className="space-y-4"
          noValidate
        >
          {addError && (
            <div
              role="alert"
              className="rounded-[var(--radius-control)] bg-[var(--negative-soft-bg)] px-3.5 py-2.5 text-xs font-semibold text-[var(--negative-soft-fg)]"
            >
              {addError}
            </div>
          )}

          <Input
            label="Friend's email"
            type="email"
            placeholder="rohan.s@iitr.ac.in"
            error={addForm.formState.errors.email?.message}
            {...addForm.register('email')}
          />

          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={addMutation.isPending}>
              Send friend request
            </Button>
          </div>
        </form>
      </Sheet>

      <Sheet
        open={Boolean(confirmRemove)}
        onClose={() => setConfirmRemove(null)}
        title="Remove friend connection"
        subtitle={
          confirmRemove
            ? `Check 1:1 status with ${confirmRemove.full_name} before removing.`
            : undefined
        }
      >
        {confirmRemove && (
          <div className="space-y-4">
            {confirmRemove.direct_net_paise !== 0 ? (
              <div
                role="alert"
                className="rounded-[var(--radius-control)] bg-[var(--negative-soft-bg)] px-3.5 py-3 text-xs font-semibold text-[var(--negative-soft-fg)]"
              >
                Your direct 1:1 balance with {confirmRemove.full_name} is{' '}
                {formatINR(Math.abs(confirmRemove.direct_net_paise))}. Settle your 1:1
                balance to ₹0.00 before removing.
              </div>
            ) : (
              <p className="text-sm text-[var(--text-muted)]">
                Your direct 1:1 balance with{' '}
                <strong className="text-[var(--text-primary)]">
                  {confirmRemove.full_name}
                </strong>{' '}
                is settled at ₹0.00. Remove them from your friends list?
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setConfirmRemove(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                loading={removeMutation.isPending}
                onClick={() => removeMutation.mutate(confirmRemove.friendship_id)}
              >
                Confirm remove
              </Button>
            </div>
          </div>
        )}
      </Sheet>

      <ExpenseFormSheet
        open={Boolean(expenseFriend)}
        onClose={() => {
          setExpenseFriend(null);
          setEditingExpense(null);
        }}
        friend={
          expenseFriend
            ? {
                user_id: expenseFriend.user_id,
                full_name: expenseFriend.full_name,
              }
            : undefined
        }
        expense={editingExpense}
      />

      {settleFriend && profile && (
        <SettleUpSheet
          open={Boolean(settleFriend)}
          onClose={() => setSettleFriend(null)}
          groupId={null}
          participants={[
            {
              user_id: profile.id,
              full_name: profile.full_name,
              upi_id: profile.upi_id,
            },
            {
              user_id: settleFriend.user_id,
              full_name: settleFriend.full_name,
              upi_id: settleFriend.upi_id,
            },
          ]}
          defaultFromUserId={
            settleFriend.direct_net_paise < 0 ? profile.id : settleFriend.user_id
          }
          defaultToUserId={
            settleFriend.direct_net_paise < 0 ? settleFriend.user_id : profile.id
          }
          defaultAmountPaise={Math.abs(settleFriend.direct_net_paise)}
        />
      )}
    </AppShell>
  );
}

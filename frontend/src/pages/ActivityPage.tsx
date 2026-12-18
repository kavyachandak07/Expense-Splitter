import { useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Activity, ArrowUpRight, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ExpenseFormSheet } from '../components/expenses/ExpenseFormSheet';
import { AppShell } from '../components/layout/AppShell';
import { Avatar, Button, Card, SkeletonCard } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { fetchActivityFeed, fetchFriends, fetchGroups } from '../lib/api';
import { formatISTDateTime } from '../lib/format';

export function ActivityPage() {
  const { accessToken } = useAuth();
  const [groupFilter, setGroupFilter] = useState<string>('');
  const [expenseSheetOpen, setExpenseSheetOpen] = useState(false);

  const groupsQuery = useQuery({
    queryKey: ['groups', false],
    queryFn: () => {
      if (!accessToken) throw new Error('Not authenticated');
      return fetchGroups(accessToken, false);
    },
    enabled: Boolean(accessToken),
  });

  const friendsQuery = useQuery({
    queryKey: ['friends'],
    queryFn: () => {
      if (!accessToken) throw new Error('Not authenticated');
      return fetchFriends(accessToken);
    },
    enabled: Boolean(accessToken),
  });

  const activityQuery = useInfiniteQuery({
    queryKey: ['activity', groupFilter],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      if (!accessToken) throw new Error('Not authenticated');
      return fetchActivityFeed(accessToken, {
        groupId: groupFilter || undefined,
        cursor: pageParam,
        limit: 20,
      });
    },
    getNextPageParam: (lastPage) => lastPage.next_cursor ?? undefined,
    enabled: Boolean(accessToken),
  });

  const items = activityQuery.data?.pages.flatMap((page) => page.items) ?? [];
  const canCreateExpense =
    (groupsQuery.data?.groups.some((g) => g.archived_at === null) ?? false) ||
    (friendsQuery.data?.friends.length ?? 0) > 0;

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold sm:text-3xl">Activity</h1>
            <p className="text-sm text-[var(--text-muted)]">
              Live log of expenses, edits, deletes, restores, comments, and groups.
            </p>
          </div>
          {canCreateExpense && (
            <Button
              variant="primary"
              leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
              onClick={() => setExpenseSheetOpen(true)}
            >
              Add expense
            </Button>
          )}
        </div>

        {(groupsQuery.data?.groups.length ?? 0) > 0 && (
          <div className="max-w-xs space-y-1">
            <label
              htmlFor="activity-group-filter"
              className="block text-xs font-semibold text-[var(--text-muted)]"
            >
              Filter by group
            </label>
            <select
              id="activity-group-filter"
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              className="theme-focus min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
            >
              <option value="">All groups &amp; 1:1 activity</option>
              {(groupsQuery.data?.groups ?? []).map((grp) => (
                <option key={grp.id} value={grp.id}>
                  {grp.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {activityQuery.isLoading ? (
          <div className="space-y-3">
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : activityQuery.error ? (
          <Card padding="lg" className="space-y-3 border-[var(--negative-fg)]/40">
            <h2 className="font-display text-lg font-bold text-[var(--negative-fg)]">
              Could not load activity feed
            </h2>
            <p className="text-sm text-[var(--text-muted)]">
              {activityQuery.error instanceof Error
                ? activityQuery.error.message
                : 'Unexpected error'}
            </p>
            <Button variant="secondary" onClick={() => void activityQuery.refetch()}>
              Retry
            </Button>
          </Card>
        ) : items.length === 0 ? (
          <Card padding="lg" className="space-y-3 text-center">
            <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-[var(--bg-raised)] text-[var(--text-muted)]">
              <Activity className="h-5 w-5" aria-hidden="true" />
            </span>
            <h2 className="font-display text-lg font-bold">No activity yet</h2>
            <p className="mx-auto max-w-md text-sm text-[var(--text-muted)]">
              Add an expense, create a group, or comment on a split to see updates here in
              IST.
            </p>
          </Card>
        ) : (
          <div className="space-y-3">
            {items.map((item) => {
              const targetHref = item.expense_id
                ? `/expenses/${item.expense_id}`
                : item.group_id
                  ? `/groups/${item.group_id}`
                  : null;
              return (
                <Card
                  key={item.id}
                  padding="md"
                  className="flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <Avatar
                      name={item.actor_name}
                      src={item.actor_avatar_url}
                      size="md"
                    />
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-medium text-[var(--text-primary)]">
                        {item.summary}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
                        <span>{formatISTDateTime(item.created_at)}</span>
                        <span className="rounded-full bg-[var(--bg-raised)] px-2 py-0.5 font-medium">
                          {item.group_name ?? 'Direct 1:1'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {targetHref && (
                    <Link
                      to={targetHref}
                      className="theme-focus inline-flex min-h-[44px] items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                    >
                      <span>Open</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  )}
                </Card>
              );
            })}

            {activityQuery.hasNextPage && (
              <div className="flex justify-center pt-2">
                <Button
                  variant="secondary"
                  loading={activityQuery.isFetchingNextPage}
                  onClick={() => void activityQuery.fetchNextPage()}
                >
                  Load more activity
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      <ExpenseFormSheet
        open={expenseSheetOpen}
        onClose={() => setExpenseSheetOpen(false)}
        availableGroups={groupsQuery.data?.groups ?? []}
        availableFriends={friendsQuery.data?.friends ?? []}
      />
    </AppShell>
  );
}

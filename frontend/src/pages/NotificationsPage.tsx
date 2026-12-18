import { useState } from 'react';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, Bell, Check, CheckCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { Button, Card, SkeletonCard, useToast } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationDto,
} from '../lib/api';
import { formatISTDateTime } from '../lib/format';

function notificationLink(item: NotificationDto): string | null {
  if (item.expense_id) return `/expenses/${item.expense_id}`;
  if (item.group_id) return `/groups/${item.group_id}`;
  if (item.entity_type === 'friendship') return '/friends';
  if (item.entity_type === 'settlement') return '/friends';
  return null;
}

export function NotificationsPage() {
  const { accessToken } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const [unreadOnly, setUnreadOnly] = useState(false);

  const notificationsQuery = useInfiniteQuery({
    queryKey: ['notifications', 'list', unreadOnly],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      if (!accessToken) throw new Error('Not authenticated');
      return fetchNotifications(accessToken, {
        unreadOnly,
        cursor: pageParam,
        limit: 20,
      });
    },
    getNextPageParam: (lastPage) => lastPage.next_cursor ?? undefined,
    enabled: Boolean(accessToken),
  });

  const markOneMutation = useMutation({
    mutationFn: (id: string) => {
      if (!accessToken) throw new Error('Not authenticated');
      return markNotificationRead(accessToken, id);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (err) => {
      showToast({
        message: err instanceof Error ? err.message : 'Unable to mark as read.',
        tone: 'danger',
      });
    },
  });

  const markAllMutation = useMutation({
    mutationFn: () => {
      if (!accessToken) throw new Error('Not authenticated');
      return markAllNotificationsRead(accessToken);
    },
    onSuccess: async (res) => {
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
      showToast({
        message:
          res.marked_read > 0
            ? `Marked ${res.marked_read} notifications read`
            : 'Inbox is already up to date',
        tone: 'success',
      });
    },
    onError: (err) => {
      showToast({
        message: err instanceof Error ? err.message : 'Unable to mark all read.',
        tone: 'danger',
      });
    },
  });

  const items =
    notificationsQuery.data?.pages.flatMap((page) => page.notifications) ?? [];
  const unreadCount = notificationsQuery.data?.pages[0]?.unread_count ?? 0;

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold sm:text-3xl">Notifications</h1>
            <p className="text-sm text-[var(--text-muted)]">
              In-app updates for friend requests, shared expenses, comments &amp;
              settlements.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {unreadCount > 0 && (
              <Button
                variant="secondary"
                size="sm"
                loading={markAllMutation.isPending}
                leftIcon={<CheckCheck className="h-4 w-4" aria-hidden="true" />}
                onClick={() => markAllMutation.mutate()}
              >
                Mark all read ({unreadCount})
              </Button>
            )}
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Notification filter"
          className="inline-flex gap-1 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1"
        >
          {(
            [
              [false, 'All'],
              [true, `Unread (${unreadCount})`],
            ] as const
          ).map(([val, label]) => {
            const selected = unreadOnly === val;
            return (
              <button
                key={String(val)}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setUnreadOnly(val)}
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

        {notificationsQuery.isLoading ? (
          <div className="space-y-3">
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : notificationsQuery.error ? (
          <Card padding="lg" className="space-y-3 border-[var(--negative-fg)]/40">
            <h2 className="font-display text-lg font-bold text-[var(--negative-fg)]">
              Could not load notifications
            </h2>
            <Button variant="secondary" onClick={() => void notificationsQuery.refetch()}>
              Retry
            </Button>
          </Card>
        ) : items.length === 0 ? (
          <Card padding="lg" className="space-y-3 text-center">
            <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-[var(--bg-raised)] text-[var(--text-muted)]">
              <Bell className="h-5 w-5" aria-hidden="true" />
            </span>
            <h2 className="font-display text-lg font-bold">
              {unreadOnly ? 'No unread notifications' : 'All caught up'}
            </h2>
            <p className="mx-auto max-w-md text-sm text-[var(--text-muted)]">
              New expenses, settlements, and friend requests appear here automatically.
            </p>
          </Card>
        ) : (
          <div className="space-y-3">
            {items.map((item) => {
              const target = notificationLink(item);
              const isUnread = item.read_at === null;
              return (
                <Card
                  key={item.id}
                  padding="md"
                  className={`flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between ${
                    isUnread ? 'border-[var(--accent-bg)]/50' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      {isUnread && (
                        <>
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--accent-bg)]"
                            aria-hidden="true"
                          />
                          <span className="sr-only">Unread</span>
                        </>
                      )}
                      <h2 className="font-display text-sm font-bold text-[var(--text-primary)]">
                        {item.title}
                      </h2>
                    </div>
                    <p className="text-sm text-[var(--text-muted)]">{item.body}</p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {formatISTDateTime(item.created_at)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {isUnread && (
                      <Button
                        variant="secondary"
                        size="sm"
                        leftIcon={<Check className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={() => markOneMutation.mutate(item.id)}
                      >
                        Mark read
                      </Button>
                    )}
                    {target && (
                      <Link
                        to={target}
                        className="theme-focus inline-flex min-h-[44px] items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                      >
                        <span>Open</span>
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    )}
                  </div>
                </Card>
              );
            })}

            {notificationsQuery.hasNextPage && (
              <div className="flex justify-center pt-2">
                <Button
                  variant="secondary"
                  loading={notificationsQuery.isFetchingNextPage}
                  onClick={() => void notificationsQuery.fetchNextPage()}
                >
                  Load more notifications
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}

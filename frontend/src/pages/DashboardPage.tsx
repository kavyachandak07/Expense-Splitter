import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, IndianRupee, Link2, Plus, UserPlus, Users } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { ExpenseFormSheet } from '../components/expenses/ExpenseFormSheet';
import { ExpenseRowCard } from '../components/expenses/ExpenseRowCard';
import { BalanceLabel } from '../components/groups/BalanceLabel';
import { CreateGroupSheet } from '../components/groups/CreateGroupSheet';
import { AppShell } from '../components/layout/AppShell';
import { Avatar, AvatarStack, Button, Card, SkeletonCard } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import {
  fetchExpenses,
  fetchFriends,
  fetchGroups,
  fetchOverallBalances,
} from '../lib/api';
import { formatINR } from '../lib/format';
import { getGroupTypeMeta } from '../lib/groupTypes';

export function DashboardPage() {
  const { profile, profileLoading, profileError, refetchProfile, accessToken } =
    useAuth();
  const navigate = useNavigate();
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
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

  const recentExpensesQuery = useQuery({
    queryKey: ['expenses', 'dashboard'],
    queryFn: () => {
      if (!accessToken) throw new Error('Not authenticated');
      return fetchExpenses(accessToken, { limit: 4 });
    },
    enabled: Boolean(accessToken),
  });

  const overallBalancesQuery = useQuery({
    queryKey: ['balances'],
    queryFn: () => {
      if (!accessToken) throw new Error('Not authenticated');
      return fetchOverallBalances(accessToken);
    },
    enabled: Boolean(accessToken),
  });

  const groupsNet =
    overallBalancesQuery.data?.groups_net_paise ?? groupsQuery.data?.total_net_paise ?? 0;
  const friendsNet =
    overallBalancesQuery.data?.direct_net_paise ??
    friendsQuery.data?.direct_net_paise ??
    0;
  const overallNetPaise =
    overallBalancesQuery.data?.total_net_paise ?? groupsNet + friendsNet;
  const youAreOwedPaise = overallBalancesQuery.data?.you_are_owed_paise ?? 0;
  const youOwePaise = overallBalancesQuery.data?.you_owe_paise ?? 0;
  const activeGroups = groupsQuery.data?.groups ?? [];
  const acceptedFriends = friendsQuery.data?.friends ?? [];
  const canQuickAddExpense = activeGroups.length > 0 || acceptedFriends.length > 0;

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold sm:text-3xl">Dashboard</h1>
            <p className="text-sm text-[var(--text-muted)]">
              Track group and friend balances in ₹.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canQuickAddExpense && (
              <Button
                variant="primary"
                size="md"
                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                onClick={() => setExpenseSheetOpen(true)}
              >
                Add expense
              </Button>
            )}
            <Button
              variant="secondary"
              size="md"
              leftIcon={<Link2 className="h-4 w-4" aria-hidden="true" />}
              onClick={() => navigate('/join')}
            >
              Join invite
            </Button>
            <Button
              variant={canQuickAddExpense ? 'secondary' : 'primary'}
              size="md"
              leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
              onClick={() => setCreateGroupOpen(true)}
            >
              New group
            </Button>
          </div>
        </div>

        {profileLoading ? (
          <SkeletonCard />
        ) : profileError ? (
          <Card padding="lg" className="space-y-3 border-[var(--negative-fg)]/40">
            <h2 className="font-display text-lg font-bold text-[var(--negative-fg)]">
              Could not load your profile
            </h2>
            <p className="text-sm text-[var(--text-muted)]">{profileError.message}</p>
            <Button variant="secondary" onClick={() => void refetchProfile()}>
              Retry profile sync
            </Button>
          </Card>
        ) : (
          profile && (
            <>
              <Card variant="hero" padding="lg" className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar name={profile.full_name} src={profile.avatar_url} size="lg" />
                    <div className="min-w-0">
                      <h2 className="truncate font-display text-xl font-bold text-[var(--text-hero)]">
                        Welcome, {profile.full_name}
                      </h2>
                      <p className="truncate text-xs text-[var(--text-hero-muted)]">
                        {profile.email}
                        {profile.upi_id ? ` · UPI: ${profile.upi_id}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="rounded-[var(--radius-control)] border border-[var(--hero-subcard-border)] bg-[var(--hero-subcard-bg)] px-4 py-2.5">
                    <p className="text-[11px] font-semibold text-[var(--text-hero-muted)]">
                      Overall net balance
                    </p>
                    <p className="font-display text-2xl font-bold tabular-nums text-[var(--text-hero)]">
                      {formatINR(overallNetPaise)}
                    </p>
                    <div className="mt-1 flex flex-wrap gap-3 text-[11px]">
                      <span className="font-semibold text-[var(--positive-fg)]">
                        Owed to you: {formatINR(youAreOwedPaise)}
                      </span>
                      <span className="font-semibold text-[var(--negative-fg)]">
                        You owe: {formatINR(youOwePaise)}
                      </span>
                    </div>
                  </div>
                </div>

                {!profile.upi_id && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] border border-[var(--hero-subcard-border)] bg-[var(--hero-subcard-bg)] px-4 py-3 text-xs">
                    <span className="inline-flex items-center gap-2 text-[var(--text-hero-muted)]">
                      <IndianRupee
                        className="h-4 w-4 text-[var(--positive-fg)]"
                        aria-hidden="true"
                      />
                      <span>
                        Add your default UPI ID so friends can settle up in one tap.
                      </span>
                    </span>
                    <Link
                      to="/settings"
                      className="theme-focus font-bold text-[var(--positive-fg)] underline"
                    >
                      Add UPI ID
                    </Link>
                  </div>
                )}
              </Card>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Link
                  to="/groups"
                  className="theme-focus block rounded-[var(--radius-card)]"
                >
                  <Card
                    padding="md"
                    className="h-full space-y-1.5 transition-colors hover:border-[var(--border-strong)]"
                  >
                    <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                      <span className="inline-flex items-center gap-1.5 font-semibold">
                        <Users className="h-4 w-4" aria-hidden="true" />
                        <span>Active Groups</span>
                      </span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </div>
                    <p className="font-display text-xl font-bold">
                      {groupsQuery.data?.active_groups_count ?? 0}{' '}
                      {(groupsQuery.data?.active_groups_count ?? 0) === 1
                        ? 'group'
                        : 'groups'}
                    </p>
                    <p className="text-xs">
                      <BalanceLabel paise={groupsNet} />
                    </p>
                  </Card>
                </Link>

                <Link
                  to="/friends"
                  className="theme-focus block rounded-[var(--radius-card)]"
                >
                  <Card
                    padding="md"
                    className="h-full space-y-1.5 transition-colors hover:border-[var(--border-strong)]"
                  >
                    <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                      <span className="inline-flex items-center gap-1.5 font-semibold">
                        <UserPlus className="h-4 w-4" aria-hidden="true" />
                        <span>Friends (1:1)</span>
                      </span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </div>
                    <p className="font-display text-xl font-bold">
                      {friendsQuery.data?.friends.length ?? 0}{' '}
                      {(friendsQuery.data?.friends.length ?? 0) === 1
                        ? 'friend'
                        : 'friends'}
                    </p>
                    <p className="text-xs">
                      <BalanceLabel paise={friendsNet} zeroLabel="Settled 1:1" />
                    </p>
                  </Card>
                </Link>
              </div>

              {/* Recent Active Groups */}
              <section aria-labelledby="recent-groups-heading" className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2
                    id="recent-groups-heading"
                    className="font-display text-lg font-bold"
                  >
                    Your groups
                  </h2>
                  <Link
                    to="/groups"
                    className="theme-focus inline-flex min-h-[44px] items-center gap-1 text-xs font-bold text-[var(--positive-fg)] hover:underline"
                  >
                    <span>View all groups</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>

                {activeGroups.length === 0 ? (
                  <Card
                    padding="lg"
                    className="flex flex-wrap items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <p className="font-display text-base font-bold">
                        No active groups yet
                      </p>
                      <p className="text-xs text-[var(--text-muted)]">
                        Start a trip, hostel room, or mess group — or join using an invite
                        code.
                      </p>
                    </div>
                    <Button variant="primary" onClick={() => setCreateGroupOpen(true)}>
                      Create group
                    </Button>
                  </Card>
                ) : (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {activeGroups.slice(0, 4).map((group) => {
                      const meta = getGroupTypeMeta(group.group_type);
                      const TypeIcon = meta.Icon;
                      return (
                        <Link
                          key={group.id}
                          to={`/groups/${group.id}`}
                          className="theme-focus block rounded-[var(--radius-card)]"
                        >
                          <Card
                            padding="md"
                            className="space-y-3 transition-colors hover:border-[var(--border-strong)]"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                style={meta.badgeStyle}
                                className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                              >
                                <TypeIcon className="h-3 w-3" aria-hidden="true" />
                                <span>{meta.label}</span>
                              </span>
                              <AvatarStack
                                names={group.preview_members.map((m) => m.full_name)}
                              />
                            </div>
                            <div className="flex items-baseline justify-between gap-2">
                              <h3 className="truncate font-display text-base font-bold">
                                {group.name}
                              </h3>
                              <BalanceLabel
                                paise={group.my_net_paise}
                                className="text-xs shrink-0"
                              />
                            </div>
                          </Card>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </section>

              {(recentExpensesQuery.data?.expenses.length ?? 0) > 0 && (
                <section aria-labelledby="recent-expenses-heading" className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2
                      id="recent-expenses-heading"
                      className="font-display text-lg font-bold"
                    >
                      Recent expenses
                    </h2>
                    <Link
                      to="/activity"
                      className="theme-focus inline-flex min-h-[44px] items-center gap-1 text-xs font-bold text-[var(--positive-fg)] hover:underline"
                    >
                      <span>View activity</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                  <div className="space-y-3">
                    {recentExpensesQuery.data?.expenses.map((item) => (
                      <ExpenseRowCard
                        key={item.id}
                        expense={item}
                        currentUserId={profile.id}
                        showGroupBadge
                      />
                    ))}
                  </div>
                </section>
              )}
            </>
          )
        )}
      </div>

      <CreateGroupSheet
        open={createGroupOpen}
        onClose={() => setCreateGroupOpen(false)}
        onCreated={(group) => navigate(`/groups/${group.id}`)}
      />

      <ExpenseFormSheet
        open={expenseSheetOpen}
        onClose={() => setExpenseSheetOpen(false)}
        availableGroups={activeGroups}
        availableFriends={acceptedFriends}
      />
    </AppShell>
  );
}

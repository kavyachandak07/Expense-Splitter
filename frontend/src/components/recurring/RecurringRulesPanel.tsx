import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pause, Play, Plus, Repeat, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useOnlineStatus } from '../../hooks/useOfflineAndPwa';
import {
  createRecurringRule,
  deleteRecurringRule,
  fetchRecurringRules,
  runRecurringRuleNow,
  updateRecurringRule,
  type ExpenseCategoryDto,
  type RecurringCadenceDto,
  type RecurringRuleDto,
} from '../../lib/api';
import { EXPENSE_CATEGORIES } from '../../lib/expenseCategories';
import { parseRupeesToPaise, utcIsoToIstInputValue } from '../../lib/expenseMoney';
import { formatINR, formatISTDateTime } from '../../lib/format';
import { Button, Card, Input, Sheet, SkeletonCard, useToast } from '../ui';

interface ParticipantItem {
  user_id: string;
  full_name: string;
}

interface RecurringRulesPanelProps {
  groupId: string;
  participants: ParticipantItem[];
  disabled?: boolean;
}

const CADENCE_LABELS: Record<RecurringCadenceDto, string> = {
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
  yearly: 'Yearly',
};

export function RecurringRulesPanel({
  groupId,
  participants,
  disabled = false,
}: RecurringRulesPanelProps) {
  const { accessToken, profile } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const isOnline = useOnlineStatus();

  const [sheetOpen, setSheetOpen] = useState(false);
  const [description, setDescription] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [category, setCategory] = useState<ExpenseCategoryDto>('utilities');
  const [cadence, setCadence] = useState<RecurringCadenceDto>('monthly');
  const [payerId, setPayerId] = useState<string>(
    profile?.id ?? participants[0]?.user_id ?? ''
  );
  const [nextRunLocal, setNextRunLocal] = useState<string>(() => utcIsoToIstInputValue());
  const [formError, setFormError] = useState<string | null>(null);

  const rulesQuery = useQuery({
    queryKey: ['recurring', groupId],
    queryFn: () => {
      if (!accessToken) throw new Error('Not authenticated');
      return fetchRecurringRules(accessToken, { groupId });
    },
    enabled: Boolean(accessToken),
  });

  async function invalidateLedgers() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['recurring', groupId] }),
      queryClient.invalidateQueries({ queryKey: ['expenses'] }),
      queryClient.invalidateQueries({ queryKey: ['group', groupId] }),
      queryClient.invalidateQueries({ queryKey: ['groups'] }),
      queryClient.invalidateQueries({ queryKey: ['settle-plan', groupId] }),
      queryClient.invalidateQueries({ queryKey: ['balances'] }),
      queryClient.invalidateQueries({ queryKey: ['activity'] }),
    ]);
  }

  const createMutation = useMutation({
    mutationFn: () => {
      if (!accessToken) throw new Error('Not authenticated');
      const paise = parseRupeesToPaise(amountInput);
      if (paise === null || paise <= 0) {
        throw new Error('Enter a valid amount greater than ₹0.00.');
      }
      const chosenPayer = payerId || profile?.id || participants[0]?.user_id;
      if (!chosenPayer) throw new Error('Select a payer.');
      return createRecurringRule(accessToken, {
        group_id: groupId,
        description: description.trim(),
        category,
        split_type: 'equal',
        amount_paise: paise,
        cadence,
        interval_count: 1,
        next_run_at: `${nextRunLocal}:00+05:30`,
        payers: [{ user_id: chosenPayer, amount_paise: paise }],
        splits: participants.map((p) => ({ user_id: p.user_id })),
      });
    },
    onSuccess: async (rule) => {
      await invalidateLedgers();
      setDescription('');
      setAmountInput('');
      setFormError(null);
      setSheetOpen(false);
      showToast({
        message: `Scheduled recurring "${rule.description}" (${CADENCE_LABELS[rule.cadence]})`,
        tone: 'success',
      });
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : 'Unable to save recurring rule.');
    },
  });

  const toggleMutation = useMutation({
    mutationFn: (rule: RecurringRuleDto) => {
      if (!accessToken) throw new Error('Not authenticated');
      return updateRecurringRule(accessToken, rule.id, { is_active: !rule.is_active });
    },
    onSuccess: async (updated) => {
      await queryClient.invalidateQueries({ queryKey: ['recurring', groupId] });
      showToast({
        message: `${updated.description} ${updated.is_active ? 'resumed' : 'paused'}`,
      });
    },
  });

  const runNowMutation = useMutation({
    mutationFn: (rule: RecurringRuleDto) => {
      if (!accessToken) throw new Error('Not authenticated');
      return runRecurringRuleNow(accessToken, rule.id);
    },
    onSuccess: async (res) => {
      await invalidateLedgers();
      showToast({
        message: `Logged "${res.expense.description}" (${formatINR(res.expense.amount_paise)})`,
        tone: 'success',
      });
    },
    onError: (err) => {
      showToast({
        message: err instanceof Error ? err.message : 'Unable to run recurring rule.',
        tone: 'danger',
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (ruleId: string) => {
      if (!accessToken) throw new Error('Not authenticated');
      return deleteRecurringRule(accessToken, ruleId);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['recurring', groupId] });
      showToast({ message: 'Recurring schedule removed' });
    },
  });

  function handleCreateSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    if (description.trim().length < 2) {
      setFormError('Description must be at least 2 characters.');
      return;
    }
    createMutation.mutate();
  }

  return (
    <Card padding="lg" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="flex items-center gap-2 font-display text-base font-bold">
            <Repeat className="h-4 w-4 text-[var(--positive-fg)]" aria-hidden="true" />
            <span>Recurring schedules</span>
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Automate Wi-Fi, rent, or monthly subscriptions equally across members.
          </p>
        </div>

        {!disabled && (
          <Button
            variant="secondary"
            size="sm"
            disabled={!isOnline}
            leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => {
              setPayerId(profile?.id ?? participants[0]?.user_id ?? '');
              setFormError(null);
              setSheetOpen(true);
            }}
          >
            Add recurring
          </Button>
        )}
      </div>

      {rulesQuery.isLoading ? (
        <SkeletonCard />
      ) : (rulesQuery.data?.length ?? 0) === 0 ? (
        <p className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3.5 py-3 text-xs text-[var(--text-muted)]">
          No recurring rules yet. Schedule monthly Wi-Fi or rent to avoid manual entry.
        </p>
      ) : (
        <div className="space-y-2.5">
          {rulesQuery.data?.map((rule) => (
            <div
              key={rule.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3.5 py-3"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-sm font-bold text-[var(--text-primary)]">
                    {rule.description}
                  </span>
                  <span className="rounded-full bg-[var(--positive-soft-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--positive-soft-fg)]">
                    {CADENCE_LABELS[rule.cadence]}
                  </span>
                  {!rule.is_active && (
                    <span className="rounded-full bg-[var(--amber-soft-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--amber-soft-fg)]">
                      Paused
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Next: {formatISTDateTime(rule.next_run_at)} ·{' '}
                  {formatINR(rule.amount_paise)}
                </p>
              </div>

              {!disabled && rule.can_manage && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={!isOnline || !rule.is_active || runNowMutation.isPending}
                    onClick={() => runNowMutation.mutate(rule)}
                  >
                    Run now
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={!isOnline}
                    aria-label={
                      rule.is_active
                        ? `Pause ${rule.description}`
                        : `Resume ${rule.description}`
                    }
                    onClick={() => toggleMutation.mutate(rule)}
                  >
                    {rule.is_active ? (
                      <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={!isOnline}
                    aria-label={`Delete recurring ${rule.description}`}
                    onClick={() => deleteMutation.mutate(rule.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <Sheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Schedule recurring expense"
        subtitle="Automatically creates an equal split across active members."
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4" noValidate>
          <Input
            label="Description"
            placeholder="e.g. Hostel Wi-Fi Fiber"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Amount (₹)"
              inputMode="decimal"
              placeholder="999.00"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              required
            />
            <div className="space-y-1.5">
              <label
                htmlFor="recurring-cadence"
                className="block text-xs font-semibold text-[var(--text-muted)]"
              >
                Cadence
              </label>
              <select
                id="recurring-cadence"
                value={cadence}
                onChange={(e) => setCadence(e.target.value as RecurringCadenceDto)}
                className="theme-focus min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3 text-sm text-[var(--text-primary)]"
              >
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="recurring-category"
                className="block text-xs font-semibold text-[var(--text-muted)]"
              >
                Category
              </label>
              <select
                id="recurring-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ExpenseCategoryDto)}
                className="theme-focus min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3 text-sm text-[var(--text-primary)]"
              >
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat.value} value={cat.value}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="recurring-payer"
                className="block text-xs font-semibold text-[var(--text-muted)]"
              >
                Paid by
              </label>
              <select
                id="recurring-payer"
                value={payerId}
                onChange={(e) => setPayerId(e.target.value)}
                className="theme-focus min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3 text-sm text-[var(--text-primary)]"
              >
                {participants.map((p) => (
                  <option key={p.user_id} value={p.user_id}>
                    {p.user_id === profile?.id ? `${p.full_name} (You)` : p.full_name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <Input
            label="First occurrence (IST)"
            type="datetime-local"
            value={nextRunLocal}
            onChange={(e) => setNextRunLocal(e.target.value)}
            required
          />

          {formError && (
            <p role="alert" className="text-xs font-semibold text-[var(--negative-fg)]">
              {formError}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={() => setSheetOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={createMutation.isPending}>
              Save schedule
            </Button>
          </div>
        </form>
      </Sheet>
    </Card>
  );
}

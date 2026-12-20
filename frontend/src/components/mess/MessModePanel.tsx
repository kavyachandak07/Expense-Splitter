import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, CheckCircle2, UtensilsCrossed } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useOnlineStatus } from '../../hooks/useOfflineAndPwa';
import {
  fetchMessWorkspace,
  finalizeMessBill,
  saveMessAttendance,
  type MessWorkspaceDto,
} from '../../lib/api';
import {
  distributeByWeightsPaise,
  paiseToInputString,
  parseRupeesToPaise,
} from '../../lib/expenseMoney';
import { formatINR } from '../../lib/format';
import { Avatar, Button, Card, Input, SkeletonCard, useToast } from '../ui';

interface MessModePanelProps {
  groupId: string;
  disabled?: boolean;
}

function currentIstMonth(): string {
  const ist = new Date(Date.now() + 330 * 60_000);
  return ist.toISOString().slice(0, 7);
}

interface MessMonthEditorProps {
  workspace: MessWorkspaceDto;
  disabled: boolean;
  onMonthChange: (nextMonth: string) => void;
}

function MessMonthEditor({ workspace, disabled, onMonthChange }: MessMonthEditorProps) {
  const { accessToken, profile } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const isOnline = useOnlineStatus();

  const [billInput, setBillInput] = useState<string>(() =>
    workspace.total_bill_paise > 0 ? paiseToInputString(workspace.total_bill_paise) : ''
  );
  const [payerId, setPayerId] = useState<string>(
    workspace.paid_by_user_id || profile?.id || workspace.members[0]?.user_id || ''
  );
  const [daysByUser, setDaysByUser] = useState<Record<string, number>>(() =>
    Object.fromEntries(workspace.members.map((m) => [m.user_id, m.days_present]))
  );
  const [notes, setNotes] = useState<string>(workspace.notes);
  const [formError, setFormError] = useState<string | null>(null);

  const parsedBillPaise = parseRupeesToPaise(billInput) ?? 0;
  const activeWeightRows = workspace.members
    .map((m) => ({
      userId: m.user_id,
      weight: daysByUser[m.user_id] ?? m.days_present,
    }))
    .filter((entry) => entry.weight > 0);

  const previewByUser =
    parsedBillPaise > 0 && activeWeightRows.length > 0
      ? distributeByWeightsPaise(parsedBillPaise, activeWeightRows)
      : {};

  const totalDays = workspace.members.reduce(
    (sum, m) => sum + (daysByUser[m.user_id] ?? 0),
    0
  );

  async function invalidateGroup() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['mess', workspace.group_id] }),
      queryClient.invalidateQueries({ queryKey: ['expenses'] }),
      queryClient.invalidateQueries({ queryKey: ['group', workspace.group_id] }),
      queryClient.invalidateQueries({ queryKey: ['groups'] }),
      queryClient.invalidateQueries({ queryKey: ['settle-plan', workspace.group_id] }),
      queryClient.invalidateQueries({ queryKey: ['balances'] }),
      queryClient.invalidateQueries({ queryKey: ['activity'] }),
    ]);
  }

  const saveMutation = useMutation({
    mutationFn: () => {
      if (!accessToken) throw new Error('Not authenticated');
      const billPaise = parseRupeesToPaise(billInput);
      const effectiveBill = billPaise && billPaise > 0 ? billPaise : 100;
      return saveMessAttendance(accessToken, workspace.group_id, workspace.cycle_month, {
        total_bill_paise: effectiveBill,
        paid_by_user_id: payerId,
        notes: notes.trim(),
        attendance: workspace.members.map((m) => ({
          user_id: m.user_id,
          days_present: daysByUser[m.user_id] ?? 0,
        })),
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['mess', workspace.group_id] });
      setFormError(null);
      showToast({
        message: `Saved attendance for ${workspace.cycle_month}`,
        tone: 'success',
      });
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : 'Unable to save attendance.');
    },
  });

  const finalizeMutation = useMutation({
    mutationFn: () => {
      if (!accessToken) throw new Error('Not authenticated');
      const billPaise = parseRupeesToPaise(billInput);
      if (!billPaise || billPaise <= 0) {
        throw new Error('Enter a valid monthly mess bill in ₹.');
      }
      if (totalDays <= 0) {
        throw new Error('At least one member must have days present greater than 0.');
      }
      return finalizeMessBill(accessToken, workspace.group_id, workspace.cycle_month, {
        total_bill_paise: billPaise,
        paid_by_user_id: payerId,
        notes: notes.trim(),
        attendance: workspace.members.map((m) => ({
          user_id: m.user_id,
          days_present: daysByUser[m.user_id] ?? 0,
        })),
      });
    },
    onSuccess: async () => {
      await invalidateGroup();
      setFormError(null);
      showToast({
        message: `Finalized ${workspace.cycle_month} mess bill as a shares expense`,
        tone: 'success',
      });
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : 'Unable to finalize mess bill.');
    },
  });

  function handleFinalize(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    finalizeMutation.mutate();
  }

  const readOnly = disabled || workspace.finalized;

  return (
    <form onSubmit={handleFinalize} className="space-y-4" noValidate>
      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="flex items-center gap-2 font-display text-base font-bold">
              <UtensilsCrossed
                className="h-4 w-4 text-[var(--positive-fg)]"
                aria-hidden="true"
              />
              <span>Mess Mode — Split by days present</span>
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Enter monthly attendance ({workspace.days_in_month} max days) to allocate
              the mess bill proportionally with largest-remainder paise accuracy.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="mess-month-input"
              className="text-xs font-semibold text-[var(--text-muted)]"
            >
              Billing month
            </label>
            <input
              id="mess-month-input"
              type="month"
              value={workspace.cycle_month}
              onChange={(e) => {
                if (e.target.value) onMonthChange(e.target.value);
              }}
              className="theme-focus min-h-[44px] rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3 text-sm text-[var(--text-primary)]"
            />
          </div>
        </div>

        {workspace.finalized && workspace.expense_id && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--accent-bg)]/40 bg-[var(--positive-soft-bg)] px-3.5 py-2.5 text-xs text-[var(--positive-soft-fg)]">
            <span className="inline-flex items-center gap-2 font-bold">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>
                Finalized {workspace.cycle_month} bill (
                {formatINR(workspace.total_bill_paise)})
              </span>
            </span>
            <Link
              to={`/expenses/${workspace.expense_id}`}
              className="font-bold underline"
            >
              View expense
            </Link>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Input
            label="Total monthly bill (₹)"
            inputMode="decimal"
            placeholder="9600.00"
            value={billInput}
            disabled={readOnly}
            onChange={(e) => setBillInput(e.target.value)}
            required
          />

          <div className="space-y-1.5">
            <label
              htmlFor="mess-payer-select"
              className="block text-xs font-semibold text-[var(--text-muted)]"
            >
              Paid by
            </label>
            <select
              id="mess-payer-select"
              value={payerId}
              disabled={readOnly}
              onChange={(e) => setPayerId(e.target.value)}
              className="theme-focus min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3 text-sm text-[var(--text-primary)]"
            >
              {workspace.members.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.user_id === profile?.id ? `${m.full_name} (You)` : m.full_name}
                </option>
              ))}
            </select>
          </div>

          <Input
            label="Notes (optional)"
            placeholder="e.g. rebate for Diwali break"
            value={notes}
            disabled={readOnly}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[var(--text-muted)]">
            <span>Member attendance ({totalDays} total member-days)</span>
            <span>
              {totalDays > 0 && parsedBillPaise > 0
                ? `Approx ${formatINR(Math.round(parsedBillPaise / totalDays))}/day`
                : 'Enter bill & days'}
            </span>
          </div>

          <div className="space-y-2">
            {workspace.members.map((member) => {
              const days = daysByUser[member.user_id] ?? member.days_present;
              const estShare = previewByUser[member.user_id] ?? 0;
              return (
                <div
                  key={member.user_id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Avatar name={member.full_name} src={member.avatar_url} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold">{member.full_name}</p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Leave: {Math.max(0, workspace.days_in_month - days)} days · Est.
                        share:{' '}
                        <strong className="text-[var(--text-primary)]">
                          {formatINR(estShare)}
                        </strong>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <label
                      htmlFor={`mess-days-${member.user_id}`}
                      className="text-xs font-semibold text-[var(--text-muted)]"
                    >
                      Days
                    </label>
                    <input
                      id={`mess-days-${member.user_id}`}
                      type="number"
                      min={0}
                      max={workspace.days_in_month}
                      disabled={readOnly}
                      value={days}
                      onChange={(e) => {
                        const raw = Number.parseInt(e.target.value || '0', 10);
                        const clamped = Number.isNaN(raw)
                          ? 0
                          : Math.max(0, Math.min(workspace.days_in_month, raw));
                        setDaysByUser((prev) => ({ ...prev, [member.user_id]: clamped }));
                      }}
                      className="theme-focus min-h-[44px] w-20 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-center text-sm font-bold tabular-nums text-[var(--text-primary)]"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {formError && (
          <p role="alert" className="text-xs font-semibold text-[var(--negative-fg)]">
            {formError}
          </p>
        )}

        {!readOnly && (
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={!isOnline}
              loading={saveMutation.isPending}
              onClick={() => saveMutation.mutate()}
            >
              Save draft attendance
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={!isOnline}
              loading={finalizeMutation.isPending}
            >
              Finalize monthly mess bill
            </Button>
          </div>
        )}
      </Card>

      {workspace.past_cycles.length > 0 && (
        <Card padding="md" className="space-y-2.5">
          <h3 className="flex items-center gap-2 font-display text-sm font-bold">
            <CalendarDays
              className="h-4 w-4 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <span>Saved monthly cycles</span>
          </h3>
          <div className="flex flex-wrap gap-2">
            {workspace.past_cycles.map((cycle) => (
              <button
                key={cycle.cycle_month}
                type="button"
                onClick={() => onMonthChange(cycle.cycle_month)}
                className={`theme-focus min-h-[44px] rounded-[var(--radius-control)] border px-3 text-xs font-semibold ${
                  cycle.cycle_month === workspace.cycle_month
                    ? 'border-[var(--accent-bg)] bg-[var(--positive-soft-bg)] text-[var(--positive-soft-fg)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-raised)] text-[var(--text-primary)]'
                }`}
              >
                {cycle.cycle_month} · {formatINR(cycle.total_bill_paise)}
                {cycle.finalized ? ' ✓' : ' (Draft)'}
              </button>
            ))}
          </div>
        </Card>
      )}
    </form>
  );
}

export function MessModePanel({ groupId, disabled = false }: MessModePanelProps) {
  const { accessToken } = useAuth();
  const [selectedMonth, setSelectedMonth] = useState<string>(currentIstMonth);

  const messQuery = useQuery({
    queryKey: ['mess', groupId, selectedMonth],
    queryFn: () => {
      if (!accessToken) throw new Error('Not authenticated');
      return fetchMessWorkspace(accessToken, groupId, selectedMonth);
    },
    enabled: Boolean(accessToken),
  });

  if (messQuery.isLoading) {
    return <SkeletonCard />;
  }
  if (!messQuery.data) {
    return (
      <Card padding="lg" className="text-xs text-[var(--text-muted)]">
        Could not load Mess workspace.
      </Card>
    );
  }

  return (
    <MessMonthEditor
      key={`${messQuery.data.cycle_month}-${messQuery.data.finalized}-${messQuery.data.total_bill_paise}`}
      workspace={messQuery.data}
      disabled={disabled}
      onMonthChange={setSelectedMonth}
    />
  );
}

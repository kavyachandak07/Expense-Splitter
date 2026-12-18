import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Minus, Paperclip, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  createExpense,
  fetchGroupDetail,
  updateExpense,
  uploadExpenseReceipt,
  type ExpenseCategoryDto,
  type ExpenseCreatePayload,
  type ExpenseDetailDto,
  type ExpenseSummaryDto,
  type SplitTypeDto,
} from '../../lib/api';
import { EXPENSE_CATEGORIES } from '../../lib/expenseCategories';
import {
  basisPointsToInputString,
  computeEqualSplitPreview,
  distributeByWeightsPaise,
  istInputValueToUtcIso,
  paiseToInputString,
  parsePercentToBasisPoints,
  parseRupeesToPaise,
  utcIsoToIstInputValue,
} from '../../lib/expenseMoney';
import { formatINR, makeIdempotencyKey } from '../../lib/format';
import { validateReceiptFile } from '../../lib/validation';
import { Button, Input, Sheet, useToast } from '../ui';

export interface ParticipantOption {
  user_id: string;
  full_name: string;
}

export interface ExpenseFormSheetProps {
  open: boolean;
  onClose: () => void;
  group?: {
    id: string;
    name: string;
    members: ParticipantOption[];
  };
  friend?: ParticipantOption;
  availableGroups?: Array<{ id: string; name: string; archived_at: string | null }>;
  availableFriends?: ParticipantOption[];
  expense?: ExpenseSummaryDto | ExpenseDetailDto | null;
  onSaved?: (saved: ExpenseDetailDto) => void;
}

const SPLIT_TABS: ReadonlyArray<{ value: SplitTypeDto; label: string }> = [
  { value: 'equal', label: 'Equal' },
  { value: 'exact', label: 'Exact ₹' },
  { value: 'percentage', label: '%' },
  { value: 'shares', label: 'Shares' },
];

function ExpenseFormBody({
  onClose,
  group,
  friend,
  availableGroups = [],
  availableFriends = [],
  expense,
  onSaved,
}: Omit<ExpenseFormSheetProps, 'open'>) {
  const { accessToken, profile } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const isEditing = Boolean(expense);
  const activeGroups = useMemo(
    () => availableGroups.filter((g) => g.archived_at === null),
    [availableGroups]
  );

  const initialScopeMode: 'group' | 'friend' = expense
    ? expense.group_id
      ? 'group'
      : 'friend'
    : group
      ? 'group'
      : friend || activeGroups.length === 0
        ? 'friend'
        : 'group';

  const [scopeMode, setScopeMode] = useState<'group' | 'friend'>(initialScopeMode);
  const [selectedGroupId, setSelectedGroupId] = useState<string>(
    expense?.group_id ?? group?.id ?? activeGroups[0]?.id ?? ''
  );
  const [selectedFriendId, setSelectedFriendId] = useState<string>(() => {
    if (expense && !expense.group_id && profile) {
      const peer =
        expense.splits.find((s) => s.user_id !== profile.id)?.user_id ??
        expense.payers.find((p) => p.user_id !== profile.id)?.user_id ??
        '';
      return peer;
    }
    return friend?.user_id ?? availableFriends[0]?.user_id ?? '';
  });

  const groupDetailQuery = useQuery({
    queryKey: ['group', selectedGroupId],
    queryFn: () => {
      if (!accessToken) throw new Error('Not authenticated');
      return fetchGroupDetail(accessToken, selectedGroupId);
    },
    enabled: Boolean(accessToken && scopeMode === 'group' && selectedGroupId && !group),
  });

  const participants: ParticipantOption[] = useMemo(() => {
    if (scopeMode === 'group') {
      if (group && selectedGroupId === group.id) {
        return group.members;
      }
      if (groupDetailQuery.data) {
        return groupDetailQuery.data.members.map((m) => ({
          user_id: m.user_id,
          full_name: m.full_name,
        }));
      }
      if (expense) {
        const seen = new Map<string, string>();
        for (const p of expense.payers) seen.set(p.user_id, p.full_name);
        for (const s of expense.splits) seen.set(s.user_id, s.full_name);
        return Array.from(seen.entries()).map(([user_id, full_name]) => ({
          user_id,
          full_name,
        }));
      }
      return [];
    }

    const me: ParticipantOption | null = profile
      ? { user_id: profile.id, full_name: profile.full_name }
      : null;
    const pickedFriend =
      friend && selectedFriendId === friend.user_id
        ? friend
        : (availableFriends.find((f) => f.user_id === selectedFriendId) ?? null);
    if (!pickedFriend && expense && profile) {
      const peerFromExp =
        expense.splits.find((s) => s.user_id !== profile.id) ??
        expense.payers.find((p) => p.user_id !== profile.id);
      if (me && peerFromExp) {
        return [me, { user_id: peerFromExp.user_id, full_name: peerFromExp.full_name }];
      }
    }
    if (me && pickedFriend) {
      return [me, pickedFriend];
    }
    return me ? [me] : [];
  }, [
    availableFriends,
    expense,
    friend,
    group,
    groupDetailQuery.data,
    profile,
    scopeMode,
    selectedFriendId,
    selectedGroupId,
  ]);

  const [description, setDescription] = useState(expense?.description ?? '');
  const [amountInput, setAmountInput] = useState(
    expense ? paiseToInputString(expense.amount_paise) : ''
  );
  const [category, setCategory] = useState<ExpenseCategoryDto>(
    expense?.category ?? 'food'
  );
  const [occurredAtIst, setOccurredAtIst] = useState(() =>
    utcIsoToIstInputValue(expense?.occurred_at)
  );
  const [notes, setNotes] = useState(expense?.notes ?? '');

  const [multiPayer, setMultiPayer] = useState(() => (expense?.payers.length ?? 1) > 1);
  const [singlePayerId, setSinglePayerId] = useState<string>(
    expense?.payers[0]?.user_id ?? profile?.id ?? ''
  );
  const [payerAmounts, setPayerAmounts] = useState<Record<string, string>>(() => {
    if (!expense) return {};
    return Object.fromEntries(
      expense.payers.map((p) => [p.user_id, paiseToInputString(p.amount_paise)])
    );
  });

  const [splitType, setSplitType] = useState<SplitTypeDto>(
    expense?.split_type ?? 'equal'
  );
  const [equalSelectedIds, setEqualSelectedIds] = useState<Record<string, boolean>>(
    () => {
      if (expense) {
        return Object.fromEntries(expense.splits.map((s) => [s.user_id, true]));
      }
      return {};
    }
  );
  const [exactInputs, setExactInputs] = useState<Record<string, string>>(() => {
    if (!expense || expense.split_type !== 'exact') return {};
    return Object.fromEntries(
      expense.splits.map((s) => [s.user_id, paiseToInputString(s.amount_paise)])
    );
  });
  const [percentInputs, setPercentInputs] = useState<Record<string, string>>(() => {
    if (!expense || expense.split_type !== 'percentage') return {};
    return Object.fromEntries(
      expense.splits.map((s) => [
        s.user_id,
        s.percentage_bp != null ? basisPointsToInputString(s.percentage_bp) : '',
      ])
    );
  });
  const [shareInputs, setShareInputs] = useState<Record<string, number>>(() => {
    if (!expense || expense.split_type !== 'shares') return {};
    return Object.fromEntries(expense.splits.map((s) => [s.user_id, s.shares ?? 1]));
  });

  const receiptInputRef = useRef<HTMLInputElement>(null);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [idempotencyKey] = useState<string>(() => makeIdempotencyKey());

  const totalPaise = parseRupeesToPaise(amountInput) ?? 0;

  const effectiveSinglePayerId = useMemo(() => {
    if (participants.some((p) => p.user_id === singlePayerId)) {
      return singlePayerId;
    }
    return participants[0]?.user_id ?? profile?.id ?? '';
  }, [participants, profile?.id, singlePayerId]);

  const effectiveEqualSelected = useMemo(() => {
    return participants
      .filter((p) =>
        Object.keys(equalSelectedIds).length === 0
          ? true
          : equalSelectedIds[p.user_id] !== false
      )
      .map((p) => p.user_id);
  }, [equalSelectedIds, participants]);

  const equalPreview = useMemo(
    () => computeEqualSplitPreview(totalPaise, effectiveEqualSelected),
    [effectiveEqualSelected, totalPaise]
  );

  const sharePreview = useMemo(() => {
    const weights = participants.map((p) => ({
      userId: p.user_id,
      weight: shareInputs[p.user_id] ?? (expense ? 0 : 1),
    }));
    return distributeByWeightsPaise(totalPaise, weights);
  }, [expense, participants, shareInputs, totalPaise]);

  const percentPreview = useMemo(() => {
    const weights = participants.map((p) => {
      const bp = parsePercentToBasisPoints(percentInputs[p.user_id] ?? '', {
        allowZero: true,
      });
      return { userId: p.user_id, weight: bp ?? 0 };
    });
    const bpSum = weights.reduce((acc, w) => acc + w.weight, 0);
    return {
      bpSum,
      paiseByUser: bpSum === 10_000 ? distributeByWeightsPaise(totalPaise, weights) : {},
    };
  }, [participants, percentInputs, totalPaise]);

  const exactSumPaise = useMemo(() => {
    let sum = 0;
    for (const p of participants) {
      const val = parseRupeesToPaise(exactInputs[p.user_id] ?? '0', {
        allowZero: true,
      });
      if (val !== null) sum += val;
    }
    return sum;
  }, [exactInputs, participants]);

  const multiPayerSumPaise = useMemo(() => {
    let sum = 0;
    for (const p of participants) {
      const val = parseRupeesToPaise(payerAmounts[p.user_id] ?? '0', {
        allowZero: true,
      });
      if (val !== null) sum += val;
    }
    return sum;
  }, [participants, payerAmounts]);

  const saveMutation = useMutation({
    mutationFn: async (params: {
      payload: ExpenseCreatePayload;
      receipt: File | null;
    }) => {
      if (!accessToken) throw new Error('Not authenticated');
      const saved = expense
        ? await updateExpense(accessToken, expense.id, {
            description: params.payload.description,
            category: params.payload.category,
            split_type: params.payload.split_type,
            amount_paise: params.payload.amount_paise,
            occurred_at: params.payload.occurred_at,
            notes: params.payload.notes,
            payers: params.payload.payers,
            splits: params.payload.splits,
          })
        : await createExpense(accessToken, params.payload, idempotencyKey);

      if (params.receipt) {
        return uploadExpenseReceipt(accessToken, saved.id, params.receipt);
      }
      return saved;
    },
    onSuccess: async (saved) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['expenses'] }),
        queryClient.invalidateQueries({ queryKey: ['activity'] }),
        queryClient.invalidateQueries({ queryKey: ['balances'] }),
        queryClient.invalidateQueries({ queryKey: ['groups'] }),
        queryClient.invalidateQueries({ queryKey: ['friends'] }),
        ...(saved.group_id
          ? [
              queryClient.invalidateQueries({ queryKey: ['group', saved.group_id] }),
              queryClient.invalidateQueries({
                queryKey: ['settle-plan', saved.group_id],
              }),
            ]
          : []),
        ...(expense
          ? [queryClient.invalidateQueries({ queryKey: ['expense', expense.id] })]
          : []),
      ]);
      showToast({
        message: expense
          ? `Updated "${saved.description}"`
          : `Added "${saved.description}"`,
        tone: 'success',
      });
      onSaved?.(saved);
      onClose();
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : 'Unable to save expense.');
    },
  });

  function onReceiptChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const msg = validateReceiptFile(file);
    if (msg) {
      setFormError(msg);
      event.target.value = '';
      return;
    }
    setFormError(null);
    setReceiptFile(file);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const cleanedDesc = description.trim();
    if (cleanedDesc.length < 2) {
      setFormError('Enter an expense description (at least 2 characters).');
      return;
    }
    const parsedAmount = parseRupeesToPaise(amountInput);
    if (parsedAmount === null) {
      setFormError('Enter a valid expense amount greater than ₹0.00 (max 2 decimals).');
      return;
    }

    if (scopeMode === 'group' && !selectedGroupId) {
      setFormError('Select a group for this expense.');
      return;
    }
    if (scopeMode === 'friend' && !selectedFriendId) {
      setFormError('Select an accepted friend for a direct 1:1 expense.');
      return;
    }
    if (participants.length === 0) {
      setFormError('Wait for group members to load before saving.');
      return;
    }

    let payersPayload: Array<{ user_id: string; amount_paise: number }> = [];
    if (!multiPayer) {
      if (!effectiveSinglePayerId) {
        setFormError('Select who paid for this expense.');
        return;
      }
      payersPayload = [{ user_id: effectiveSinglePayerId, amount_paise: parsedAmount }];
    } else {
      let paidSum = 0;
      for (const p of participants) {
        const raw = (payerAmounts[p.user_id] ?? '').trim();
        if (!raw) continue;
        const paise = parseRupeesToPaise(raw, { allowZero: true });
        if (paise === null) {
          setFormError(`Invalid paid amount for ${p.full_name}.`);
          return;
        }
        if (paise > 0) {
          paidSum += paise;
          payersPayload.push({ user_id: p.user_id, amount_paise: paise });
        }
      }
      if (payersPayload.length === 0 || paidSum !== parsedAmount) {
        setFormError(
          `Payer amounts must add up to ${formatINR(parsedAmount)} (currently ${formatINR(paidSum)}).`
        );
        return;
      }
    }

    let splitsPayload: ExpenseCreatePayload['splits'] = [];
    if (splitType === 'equal') {
      if (effectiveEqualSelected.length === 0) {
        setFormError('Select at least one person in the equal split.');
        return;
      }
      splitsPayload = effectiveEqualSelected.map((user_id) => ({ user_id }));
    } else if (splitType === 'exact') {
      let sum = 0;
      for (const p of participants) {
        const raw = (exactInputs[p.user_id] ?? '').trim();
        if (!raw) continue;
        const paise = parseRupeesToPaise(raw, { allowZero: true });
        if (paise === null) {
          setFormError(`Enter a valid exact rupee amount for ${p.full_name}.`);
          return;
        }
        if (paise > 0) {
          sum += paise;
          splitsPayload.push({ user_id: p.user_id, amount_paise: paise });
        }
      }
      if (splitsPayload.length === 0 || sum !== parsedAmount) {
        setFormError(
          `Exact splits must sum to ${formatINR(parsedAmount)} (currently ${formatINR(sum)}).`
        );
        return;
      }
    } else if (splitType === 'percentage') {
      let totalBp = 0;
      for (const p of participants) {
        const raw = (percentInputs[p.user_id] ?? '').trim();
        if (!raw) continue;
        const bp = parsePercentToBasisPoints(raw, { allowZero: true });
        if (bp === null) {
          setFormError(`Enter a valid percentage (up to 2 decimals) for ${p.full_name}.`);
          return;
        }
        if (bp > 0) {
          totalBp += bp;
          splitsPayload.push({ user_id: p.user_id, percentage_bp: bp });
        }
      }
      if (splitsPayload.length === 0 || totalBp !== 10_000) {
        setFormError(
          `Percentages must total 100.00% (currently ${(totalBp / 100).toFixed(2)}%).`
        );
        return;
      }
    } else {
      for (const p of participants) {
        const val = shareInputs[p.user_id] ?? (expense ? 0 : 1);
        if (val > 0) {
          splitsPayload.push({ user_id: p.user_id, shares: val });
        }
      }
      if (splitsPayload.length === 0) {
        setFormError('Give at least one participant at least 1 share.');
        return;
      }
    }

    const targetGroupId = scopeMode === 'group' ? selectedGroupId : null;
    saveMutation.mutate({
      payload: {
        group_id: targetGroupId,
        description: cleanedDesc,
        category,
        split_type: splitType,
        amount_paise: parsedAmount,
        occurred_at: istInputValueToUtcIso(occurredAtIst),
        notes: notes.trim(),
        payers: payersPayload,
        splits: splitsPayload,
        idempotency_key: isEditing ? undefined : idempotencyKey,
      },
      receipt: receiptFile,
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {!isEditing && !group && !friend && (
        <div className="space-y-2">
          <span className="block text-xs font-semibold text-[var(--text-muted)]">
            Expense scope
          </span>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={activeGroups.length === 0}
              onClick={() => setScopeMode('group')}
              className={`theme-focus min-h-[44px] rounded-[var(--radius-control)] border px-3 text-xs font-semibold transition-colors ${
                scopeMode === 'group'
                  ? 'border-[var(--accent-bg)] bg-[var(--positive-soft-bg)] text-[var(--positive-soft-fg)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-raised)] text-[var(--text-muted)]'
              } disabled:opacity-50`}
            >
              In a group
            </button>
            <button
              type="button"
              disabled={availableFriends.length === 0}
              onClick={() => setScopeMode('friend')}
              className={`theme-focus min-h-[44px] rounded-[var(--radius-control)] border px-3 text-xs font-semibold transition-colors ${
                scopeMode === 'friend'
                  ? 'border-[var(--accent-bg)] bg-[var(--positive-soft-bg)] text-[var(--positive-soft-fg)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-raised)] text-[var(--text-muted)]'
              } disabled:opacity-50`}
            >
              1:1 with friend
            </button>
          </div>

          {scopeMode === 'group' && activeGroups.length > 0 && (
            <div className="space-y-1">
              <label
                htmlFor="expense-group-select"
                className="block text-xs font-semibold text-[var(--text-muted)]"
              >
                Group
              </label>
              <select
                id="expense-group-select"
                value={selectedGroupId}
                onChange={(e) => setSelectedGroupId(e.target.value)}
                className="theme-focus min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3 text-sm text-[var(--text-primary)]"
              >
                {activeGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {scopeMode === 'friend' && availableFriends.length > 0 && (
            <div className="space-y-1">
              <label
                htmlFor="expense-friend-select"
                className="block text-xs font-semibold text-[var(--text-muted)]"
              >
                Friend
              </label>
              <select
                id="expense-friend-select"
                value={selectedFriendId}
                onChange={(e) => setSelectedFriendId(e.target.value)}
                className="theme-focus min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3 text-sm text-[var(--text-primary)]"
              >
                {availableFriends.map((f) => (
                  <option key={f.user_id} value={f.user_id}>
                    {f.full_name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Input
          label="Description"
          placeholder="e.g. Baga Beach dinner"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          required
        />
        <Input
          label="Total amount (₹)"
          inputMode="decimal"
          placeholder="0.00"
          value={amountInput}
          onChange={(e) => setAmountInput(e.target.value)}
          required
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label
            htmlFor="expense-category-select"
            className="block text-xs font-semibold text-[var(--text-muted)]"
          >
            Category
          </label>
          <select
            id="expense-category-select"
            value={category}
            onChange={(e) => setCategory(e.target.value as ExpenseCategoryDto)}
            className="theme-focus min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3 text-sm text-[var(--text-primary)]"
          >
            {EXPENSE_CATEGORIES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </div>

        <Input
          label="Date & time (IST)"
          type="datetime-local"
          value={occurredAtIst}
          onChange={(e) => setOccurredAtIst(e.target.value)}
          required
        />
      </div>

      {/* Paid by section */}
      <div className="space-y-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[var(--text-primary)]">
            Paid by
          </span>
          <button
            type="button"
            onClick={() => setMultiPayer((prev) => !prev)}
            className="theme-focus min-h-[36px] rounded-[var(--radius-control)] px-2 text-xs font-semibold text-[var(--positive-fg)] hover:underline"
          >
            {multiPayer ? 'Use single payer' : 'Multiple payers'}
          </button>
        </div>

        {!multiPayer ? (
          <div>
            <label htmlFor="single-payer-select" className="sr-only">
              Who paid
            </label>
            <select
              id="single-payer-select"
              value={effectiveSinglePayerId}
              onChange={(e) => setSinglePayerId(e.target.value)}
              className="theme-focus min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
            >
              {participants.map((p) => (
                <option key={p.user_id} value={p.user_id}>
                  {p.user_id === profile?.id ? `${p.full_name} (You)` : p.full_name}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="space-y-2">
            {participants.map((p) => (
              <div key={p.user_id} className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate text-xs font-medium text-[var(--text-primary)]">
                  {p.user_id === profile?.id ? `${p.full_name} (You)` : p.full_name}
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label={`Paid by ${p.full_name} (₹)`}
                  placeholder="0"
                  value={payerAmounts[p.user_id] ?? ''}
                  onChange={(e) =>
                    setPayerAmounts((prev) => ({
                      ...prev,
                      [p.user_id]: e.target.value,
                    }))
                  }
                  className="theme-focus min-h-[44px] w-28 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-right text-sm tabular-nums text-[var(--text-primary)]"
                />
              </div>
            ))}
            <p className="text-right text-[11px] font-semibold text-[var(--text-muted)]">
              Paid total: {formatINR(multiPayerSumPaise)} / {formatINR(totalPaise)}
            </p>
          </div>
        )}
      </div>

      {/* Split type section */}
      <div className="space-y-3 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-3">
        <div
          role="tablist"
          aria-label="Split type"
          className="grid grid-cols-2 gap-1.5 sm:grid-cols-4"
        >
          {SPLIT_TABS.map((item) => {
            const active = splitType === item.value;
            return (
              <button
                key={item.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSplitType(item.value)}
                className={`theme-focus min-h-[44px] rounded-[var(--radius-control)] px-2 text-xs font-semibold ${
                  active
                    ? 'bg-[var(--accent-bg)] text-[var(--accent-fg)]'
                    : 'border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {splitType === 'equal' && (
          <div className="space-y-2">
            {participants.map((p) => {
              const checked = effectiveEqualSelected.includes(p.user_id);
              const previewAmt = equalPreview[p.user_id] ?? 0;
              return (
                <button
                  key={p.user_id}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  onClick={() =>
                    setEqualSelectedIds((prev) => {
                      const base =
                        Object.keys(prev).length === 0
                          ? Object.fromEntries(
                              participants.map((item) => [item.user_id, true])
                            )
                          : { ...prev };
                      base[p.user_id] = !checked;
                      return base;
                    })
                  }
                  className="theme-focus flex min-h-[44px] w-full items-center justify-between gap-3 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-left"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                        checked
                          ? 'border-[var(--accent-bg)] bg-[var(--accent-bg)] text-[var(--accent-fg)]'
                          : 'border-[var(--border-strong)]'
                      }`}
                    >
                      {checked && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                    </span>
                    <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                      {p.full_name}
                    </span>
                  </span>
                  <span className="font-display text-xs font-bold tabular-nums text-[var(--text-muted)]">
                    {checked ? formatINR(previewAmt) : 'Excluded'}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {splitType === 'exact' && (
          <div className="space-y-2">
            {participants.map((p) => (
              <div key={p.user_id} className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate text-xs font-medium text-[var(--text-primary)]">
                  {p.full_name}
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label={`Exact split amount for ${p.full_name} (₹)`}
                  placeholder="0.00"
                  value={exactInputs[p.user_id] ?? ''}
                  onChange={(e) =>
                    setExactInputs((prev) => ({
                      ...prev,
                      [p.user_id]: e.target.value,
                    }))
                  }
                  className="theme-focus min-h-[44px] w-28 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-right text-sm tabular-nums text-[var(--text-primary)]"
                />
              </div>
            ))}
            <p className="text-right text-[11px] font-semibold text-[var(--text-muted)]">
              Remaining to allocate: {formatINR(totalPaise - exactSumPaise)}
            </p>
          </div>
        )}

        {splitType === 'percentage' && (
          <div className="space-y-2">
            {participants.map((p) => {
              const previewAmt = percentPreview.paiseByUser[p.user_id];
              return (
                <div key={p.user_id} className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="block truncate text-xs font-medium text-[var(--text-primary)]">
                      {p.full_name}
                    </span>
                    {previewAmt !== undefined && (
                      <span className="text-[11px] tabular-nums text-[var(--text-muted)]">
                        {formatINR(previewAmt)}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label={`Percentage split for ${p.full_name}`}
                      placeholder="0"
                      value={percentInputs[p.user_id] ?? ''}
                      onChange={(e) =>
                        setPercentInputs((prev) => ({
                          ...prev,
                          [p.user_id]: e.target.value,
                        }))
                      }
                      className="theme-focus min-h-[44px] w-24 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-right text-sm tabular-nums text-[var(--text-primary)]"
                    />
                    <span className="text-xs font-semibold text-[var(--text-muted)]">
                      %
                    </span>
                  </div>
                </div>
              );
            })}
            <p className="text-right text-[11px] font-semibold text-[var(--text-muted)]">
              Total allocated: {(percentPreview.bpSum / 100).toFixed(2)}% / 100.00%
            </p>
          </div>
        )}

        {splitType === 'shares' && (
          <div className="space-y-2">
            {participants.map((p) => {
              const currentShares = shareInputs[p.user_id] ?? (expense ? 0 : 1);
              const previewAmt = sharePreview[p.user_id] ?? 0;
              return (
                <div
                  key={p.user_id}
                  className="flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <span className="block truncate text-xs font-medium text-[var(--text-primary)]">
                      {p.full_name}
                    </span>
                    <span className="text-[11px] tabular-nums text-[var(--text-muted)]">
                      {currentShares > 0 ? formatINR(previewAmt) : 'Excluded'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={`Decrease shares for ${p.full_name}`}
                      onClick={() =>
                        setShareInputs((prev) => ({
                          ...prev,
                          [p.user_id]: Math.max(0, currentShares - 1),
                        }))
                      }
                      className="theme-focus inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                    >
                      <Minus className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <span className="w-8 text-center font-display text-sm font-bold tabular-nums">
                      {currentShares}
                    </span>
                    <button
                      type="button"
                      aria-label={`Increase shares for ${p.full_name}`}
                      onClick={() =>
                        setShareInputs((prev) => ({
                          ...prev,
                          [p.user_id]: currentShares + 1,
                        }))
                      }
                      className="theme-focus inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Notes & Receipt */}
      <Input
        label="Notes (optional)"
        placeholder="Bill reference, table number, etc."
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3 py-2">
        <div className="flex min-w-0 items-center gap-2 text-xs">
          <Paperclip
            className="h-4 w-4 shrink-0 text-[var(--text-muted)]"
            aria-hidden="true"
          />
          <span className="truncate text-[var(--text-muted)]">
            {receiptFile
              ? receiptFile.name
              : expense?.has_receipt
                ? 'Existing receipt attached (choose file to replace)'
                : 'Attach receipt photo (optional, <= 5 MB)'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={receiptInputRef}
            type="file"
            accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
            className="sr-only"
            aria-label="Receipt image file"
            onChange={onReceiptChange}
          />
          {receiptFile && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label="Clear selected receipt"
              onClick={() => {
                setReceiptFile(null);
                if (receiptInputRef.current) receiptInputRef.current.value = '';
              }}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          )}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => receiptInputRef.current?.click()}
          >
            {receiptFile ? 'Change' : 'Choose image'}
          </Button>
        </div>
      </div>

      {formError && (
        <p role="alert" className="text-xs font-semibold text-[var(--negative-fg)]">
          {formError}
        </p>
      )}

      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" loading={saveMutation.isPending}>
          {isEditing ? 'Save expense' : 'Add expense'}
        </Button>
      </div>
    </form>
  );
}

export function ExpenseFormSheet({
  open,
  onClose,
  group,
  friend,
  availableGroups,
  availableFriends,
  expense,
  onSaved,
}: ExpenseFormSheetProps) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={expense ? 'Edit expense' : 'Add expense'}
      subtitle={
        group
          ? `Splitting inside ${group.name}`
          : friend
            ? `Direct 1:1 split with ${friend.full_name}`
            : 'Exact integer paise arithmetic with IST timestamps.'
      }
    >
      {open && (
        <ExpenseFormBody
          key={`${expense?.id ?? 'new'}-${group?.id ?? ''}-${friend?.user_id ?? ''}`}
          onClose={onClose}
          group={group}
          friend={friend}
          availableGroups={availableGroups}
          availableFriends={availableFriends}
          expense={expense}
          onSaved={onSaved}
        />
      )}
    </Sheet>
  );
}

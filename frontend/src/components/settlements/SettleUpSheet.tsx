import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Banknote,
  Check,
  Copy,
  ExternalLink,
  IndianRupee,
  QrCode,
  Smartphone,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useAuth } from '../../context/AuthContext';
import { useIsDesktopDevice } from '../../hooks/useOfflineAndPwa';
import {
  createSettlement,
  type SettlementDto,
  type SettlementMethodDto,
} from '../../lib/api';
import {
  istInputValueToUtcIso,
  paiseToInputString,
  parseRupeesToPaise,
  utcIsoToIstInputValue,
} from '../../lib/expenseMoney';
import { buildUpiDeepLink, formatINR, makeIdempotencyKey } from '../../lib/format';
import { Button, Input, Sheet, useToast } from '../ui';

export interface SettleParticipantOption {
  user_id: string;
  full_name: string;
  upi_id?: string | null;
}

export interface SettleUpSheetProps {
  open: boolean;
  onClose: () => void;
  groupId?: string | null;
  groupName?: string | null;
  participants: SettleParticipantOption[];
  defaultFromUserId?: string;
  defaultToUserId?: string;
  defaultAmountPaise?: number;
  onSettled?: (settlement: SettlementDto) => void;
}

const CONFETTI_BURST = [
  { x: -58, y: -40, color: '#4ade80' },
  { x: 56, y: -42, color: '#7dd3fc' },
  { x: -64, y: 12, color: '#ffb86b' },
  { x: 64, y: 16, color: '#c4b5fd' },
  { x: -34, y: -62, color: '#7dd3fc' },
  { x: 36, y: -60, color: '#4ade80' },
  { x: -38, y: 46, color: '#4ade80' },
  { x: 40, y: 44, color: '#ffb86b' },
] as const;

function SettleUpBody({
  onClose,
  groupId = null,
  groupName = null,
  participants,
  defaultFromUserId,
  defaultToUserId,
  defaultAmountPaise,
  onSettled,
}: Omit<SettleUpSheetProps, 'open'>) {
  const { accessToken, profile } = useAuth();
  const isDesktopDevice = useIsDesktopDevice();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const reduced = useReducedMotion();

  const initialFromId =
    defaultFromUserId ?? profile?.id ?? participants[0]?.user_id ?? '';
  const initialToId =
    defaultToUserId ??
    participants.find((p) => p.user_id !== initialFromId)?.user_id ??
    participants[0]?.user_id ??
    '';

  const [fromUserId, setFromUserId] = useState(initialFromId);
  const [toUserId, setToUserId] = useState(initialToId);
  const [amountInput, setAmountInput] = useState(
    defaultAmountPaise && defaultAmountPaise > 0
      ? paiseToInputString(defaultAmountPaise)
      : ''
  );
  const [method, setMethod] = useState<SettlementMethodDto>('upi');
  const [note, setNote] = useState('');
  const [settledAtIst, setSettledAtIst] = useState(() => utcIsoToIstInputValue());
  const [formError, setFormError] = useState<string | null>(null);
  const [recorded, setRecorded] = useState<SettlementDto | null>(null);
  const [showUpiQr, setShowUpiQr] = useState(false);
  const [idempotencyKey] = useState(() => makeIdempotencyKey('stl'));

  const recipient = useMemo(
    () => participants.find((p) => p.user_id === toUserId) ?? null,
    [participants, toUserId]
  );

  const parsedPaise = parseRupeesToPaise(amountInput) ?? 0;

  const previewUpiLink = useMemo(() => {
    if (method !== 'upi' || !recipient?.upi_id || parsedPaise <= 0) {
      return null;
    }
    return buildUpiDeepLink({
      payeeVpa: recipient.upi_id,
      payeeName: recipient.full_name,
      amountPaise: parsedPaise,
      note: groupName ? `SplitIt ${groupName}` : 'SplitIt 1:1 Settle up',
    });
  }, [groupName, method, parsedPaise, recipient]);

  const settleMutation = useMutation({
    mutationFn: (payload: {
      group_id: string | null;
      from_user_id: string;
      to_user_id: string;
      amount_paise: number;
      method: SettlementMethodDto;
      note: string;
      settled_at: string;
    }) => {
      if (!accessToken) throw new Error('Not authenticated');
      return createSettlement(accessToken, payload, idempotencyKey);
    },
    onSuccess: async (settlement) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['balances'] }),
        queryClient.invalidateQueries({ queryKey: ['groups'] }),
        queryClient.invalidateQueries({ queryKey: ['friends'] }),
        queryClient.invalidateQueries({ queryKey: ['settlements'] }),
        queryClient.invalidateQueries({ queryKey: ['activity'] }),
        queryClient.invalidateQueries({ queryKey: ['notifications'] }),
        ...(settlement.group_id
          ? [
              queryClient.invalidateQueries({
                queryKey: ['group', settlement.group_id],
              }),
              queryClient.invalidateQueries({
                queryKey: ['settle-plan', settlement.group_id],
              }),
            ]
          : []),
      ]);
      setRecorded(settlement);
      showToast({
        message: `Recorded ${formatINR(settlement.amount_paise)} ${settlement.method.toUpperCase()} payment`,
        tone: 'success',
      });
      onSettled?.(settlement);
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : 'Unable to record settlement.');
    },
  });

  async function copyUpiId(upiId: string) {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(upiId);
      }
      showToast({ message: `Copied UPI ID ${upiId}`, tone: 'success' });
    } catch {
      showToast({ message: `UPI ID: ${upiId}` });
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    if (!fromUserId || !toUserId) {
      setFormError('Select both who paid and who received the payment.');
      return;
    }
    if (fromUserId === toUserId) {
      setFormError('Payer and recipient must be different people.');
      return;
    }
    const paise = parseRupeesToPaise(amountInput);
    if (paise === null) {
      setFormError('Enter a settlement amount greater than ₹0.00 (max 2 decimals).');
      return;
    }

    settleMutation.mutate({
      group_id: groupId,
      from_user_id: fromUserId,
      to_user_id: toUserId,
      amount_paise: paise,
      method,
      note: note.trim(),
      settled_at: istInputValueToUtcIso(settledAtIst),
    });
  }

  if (recorded) {
    return (
      <div className="space-y-5 py-2 text-center" data-testid="settle-success-view">
        <div className="relative mx-auto flex h-20 w-20 items-center justify-center">
          {!reduced &&
            CONFETTI_BURST.map((dot, idx) => (
              <motion.span
                key={idx}
                initial={{ opacity: 0.95, scale: 0.5, x: 0, y: 0 }}
                animate={{ opacity: 0, scale: 1.1, x: dot.x, y: dot.y }}
                transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
                aria-hidden="true"
                className="pointer-events-none absolute h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: dot.color }}
              />
            ))}
          <motion.div
            initial={reduced ? false : { scale: 0.72, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: reduced ? 0 : 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-[var(--accent-bg)] text-[var(--accent-fg)] shadow-lg"
          >
            <Check className="h-8 w-8 stroke-[3]" aria-hidden="true" />
          </motion.div>
        </div>

        <div className="space-y-1">
          <h3 className="font-display text-xl font-bold text-[var(--text-primary)]">
            Payment recorded!
          </h3>
          <p className="text-sm text-[var(--text-muted)]">
            <strong className="text-[var(--text-primary)]">
              {recorded.from_user.full_name}
            </strong>{' '}
            paid{' '}
            <strong className="text-[var(--text-primary)]">
              {recorded.to_user.full_name}
            </strong>{' '}
            <span className="font-display font-bold tabular-nums text-[var(--positive-fg)]">
              {formatINR(recorded.amount_paise)}
            </span>{' '}
            via <span className="uppercase font-semibold">{recorded.method}</span>.
          </p>
        </div>

        <div className="flex justify-center pt-1">
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label
            htmlFor="settle-from-select"
            className="block text-xs font-semibold text-[var(--text-muted)]"
          >
            Who paid
          </label>
          <select
            id="settle-from-select"
            value={fromUserId}
            onChange={(e) => setFromUserId(e.target.value)}
            className="theme-focus min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3 text-sm text-[var(--text-primary)]"
          >
            {participants.map((p) => (
              <option key={p.user_id} value={p.user_id}>
                {p.user_id === profile?.id ? `${p.full_name} (You)` : p.full_name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="settle-to-select"
            className="block text-xs font-semibold text-[var(--text-muted)]"
          >
            Who received
          </label>
          <select
            id="settle-to-select"
            value={toUserId}
            onChange={(e) => setToUserId(e.target.value)}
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

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Input
          label="Amount (₹)"
          inputMode="decimal"
          placeholder="0.00"
          leftIcon={<IndianRupee className="h-4 w-4" aria-hidden="true" />}
          value={amountInput}
          onChange={(e) => setAmountInput(e.target.value)}
          required
        />
        <Input
          label="Date & time (IST)"
          type="datetime-local"
          value={settledAtIst}
          onChange={(e) => setSettledAtIst(e.target.value)}
          required
        />
      </div>

      <div className="space-y-2">
        <span className="block text-xs font-semibold text-[var(--text-muted)]">
          Payment method
        </span>
        <div
          role="radiogroup"
          aria-label="Payment method"
          className="grid grid-cols-2 gap-2"
        >
          <button
            type="button"
            role="radio"
            aria-checked={method === 'upi'}
            onClick={() => setMethod('upi')}
            className={`theme-focus flex min-h-[44px] items-center justify-center gap-2 rounded-[var(--radius-control)] border px-3 text-xs font-bold ${
              method === 'upi'
                ? 'border-[var(--accent-bg)] bg-[var(--positive-soft-bg)] text-[var(--positive-soft-fg)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-raised)] text-[var(--text-muted)]'
            }`}
          >
            <Smartphone className="h-4 w-4" aria-hidden="true" />
            <span>UPI</span>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={method === 'cash'}
            onClick={() => setMethod('cash')}
            className={`theme-focus flex min-h-[44px] items-center justify-center gap-2 rounded-[var(--radius-control)] border px-3 text-xs font-bold ${
              method === 'cash'
                ? 'border-[var(--accent-bg)] bg-[var(--positive-soft-bg)] text-[var(--positive-soft-fg)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-raised)] text-[var(--text-muted)]'
            }`}
          >
            <Banknote className="h-4 w-4" aria-hidden="true" />
            <span>Cash</span>
          </button>
        </div>
      </div>

      {method === 'upi' && (
        <div className="space-y-2.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-3">
          {recipient?.upi_id ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-[var(--text-muted)]">
                    Recipient UPI ID
                  </p>
                  <p className="truncate font-mono text-xs font-bold text-[var(--text-primary)]">
                    {recipient.upi_id}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  leftIcon={<Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={() => void copyUpiId(recipient.upi_id ?? '')}
                >
                  Copy ID
                </Button>
              </div>
              {previewUpiLink && (
                <div className="space-y-3">
                  {isDesktopDevice ? (
                    <>
                      <Button
                        type="button"
                        variant="secondary"
                        className="w-full"
                        aria-expanded={showUpiQr}
                        leftIcon={<QrCode className="h-4 w-4" aria-hidden="true" />}
                        onClick={() => setShowUpiQr((prev) => !prev)}
                      >
                        {showUpiQr ? 'Hide UPI QR' : 'Show UPI QR'}
                      </Button>

                      {showUpiQr && (
                        <div
                          data-testid="upi-qr-panel"
                          className="flex flex-col items-center gap-2.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-center"
                        >
                          <div className="rounded-[var(--radius-control)] bg-white p-3 shadow-sm">
                            <QRCodeSVG
                              value={previewUpiLink}
                              size={176}
                              level="M"
                              bgColor="#FFFFFF"
                              fgColor="#0B1020"
                              title={`UPI QR code to pay ${recipient.full_name} ${formatINR(parsedPaise)}`}
                            />
                          </div>
                          <div className="space-y-0.5">
                            <p className="text-xs font-bold text-[var(--text-primary)]">
                              Pay {recipient.full_name} · {formatINR(parsedPaise)}
                            </p>
                            <p className="text-[11px] text-[var(--text-muted)]">
                              Scan with GPay, PhonePe, Paytm, or any UPI app
                            </p>
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <a
                      href={previewUpiLink}
                      className="theme-focus inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-bold text-[var(--positive-fg)] hover:border-[var(--accent-bg)]"
                    >
                      <span>Pay {formatINR(parsedPaise)} via UPI app</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  )}
                </div>
              )}
              <p className="text-[11px] text-[var(--text-muted)]">
                {isDesktopDevice
                  ? 'Scan the UPI QR on your phone or copy the UPI ID to pay, then click Record payment below.'
                  : 'Complete the UPI payment in your banking app, then click Record payment below.'}
              </p>
            </>
          ) : (
            <p className="text-xs text-[var(--text-muted)]">
              {recipient?.full_name ?? 'Recipient'} hasn&apos;t added a UPI ID yet. You
              can still record this settlement after paying manually.
            </p>
          )}
        </div>
      )}

      <Input
        label="Note (optional)"
        placeholder="e.g. GPay UTR or settled after trip"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />

      {formError && (
        <p role="alert" className="text-xs font-semibold text-[var(--negative-fg)]">
          {formError}
        </p>
      )}

      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" loading={settleMutation.isPending}>
          Record payment
        </Button>
      </div>
    </form>
  );
}

export function SettleUpSheet({
  open,
  onClose,
  groupId,
  groupName,
  participants,
  defaultFromUserId,
  defaultToUserId,
  defaultAmountPaise,
  onSettled,
}: SettleUpSheetProps) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Settle up"
      subtitle={
        groupName
          ? `Record a separate payment inside ${groupName}`
          : 'Record a 1:1 cash or UPI settlement'
      }
    >
      {open && (
        <SettleUpBody
          key={`${groupId ?? 'direct'}-${defaultFromUserId ?? ''}-${defaultToUserId ?? ''}-${defaultAmountPaise ?? ''}`}
          onClose={onClose}
          groupId={groupId}
          groupName={groupName}
          participants={participants}
          defaultFromUserId={defaultFromUserId}
          defaultToUserId={defaultToUserId}
          defaultAmountPaise={defaultAmountPaise}
          onSettled={onSettled}
        />
      )}
    </Sheet>
  );
}

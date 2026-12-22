/** The Settle-Up plan, recording a payment, and the payments made so far. */

import { useCallback, useState } from "react";

import { errorText } from "../api/client";
import { listSettlements, recordSettlement, undoSettlement } from "../api/settlements";
import type { Balances, Debt, GroupDetail, Settlement, SettlementInput, User } from "../api/types";
import { useCurrentUser } from "../auth/authContext";
import { Button, Card, ErrorMessage, LoadingMessage, RowButton } from "../components/ui";
import { shortDate } from "../dates";
import { useApiData, type LoadState } from "../hooks/useApiData";
import { formatRupees } from "../money";
import { capitalised, makeNameOf } from "./names";
import { emptyPayment, paymentFromPlan } from "./paymentDraft";
import { PaymentForm } from "./PaymentForm";

interface SettleUpSectionProps {
  group: GroupDetail;
  balances: LoadState<Balances>;
  /** Called after a payment was recorded or undone, because the balances change with it. */
  onChanged: () => void;
}

export function SettleUpSection({ group, balances, onChanged }: SettleUpSectionProps) {
  const me = useCurrentUser();
  const load = useCallback(() => listSettlements(group.id), [group.id]);
  const [payments, setPayments] = useApiData(load);
  const [addingOther, setAddingOther] = useState(false);

  function updateList(change: (list: Settlement[]) => Settlement[]) {
    setPayments((state) => (state.status === "ready" ? { ...state, data: change(state.data) } : state));
    onChanged();
  }

  async function savePayment(input: SettlementInput) {
    const recorded = await recordSettlement(group.id, input);
    updateList((list) => [recorded, ...list]);
  }

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Settle up</h2>

      {/* The plan is part of the balances, so while they load or fail, the section above says so. */}
      {balances.status === "ready" && (
        <Plan
          plan={balances.data.settle_up}
          outdated={balances.outdated ?? false}
          members={group.members}
          savePayment={savePayment}
        />
      )}

      {addingOther && (
        <Card>
          <PaymentForm
            members={group.members}
            start={emptyPayment(me.id)}
            save={async (input) => {
              await savePayment(input);
              setAddingOther(false);
            }}
            onCancel={() => setAddingOther(false)}
          />
        </Card>
      )}
      {!addingOther && group.members.length > 1 && (
        <Button variant="secondary" onClick={() => setAddingOther(true)}>
          Record another payment
        </Button>
      )}

      {payments.status === "loading" && <LoadingMessage>Loading payments…</LoadingMessage>}
      {payments.status === "error" && <ErrorMessage>{payments.message}</ErrorMessage>}
      {payments.status === "ready" && payments.data.length > 0 && (
        <div>
          <h3 className="mb-2 font-semibold">Payments so far</h3>
          <ul
            aria-label="Payments so far"
            className="divide-y divide-slate-200 rounded-xl bg-white shadow-sm ring-1 ring-slate-200"
          >
            {payments.data.map((payment) => (
              <PaymentRow
                key={payment.id}
                payment={payment}
                group={group}
                onUndone={() => updateList((list) => list.filter((old) => old.id !== payment.id))}
              />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

interface PlanProps {
  plan: Debt[];
  outdated: boolean;
  members: User[];
  savePayment: (input: SettlementInput) => Promise<void>;
}

function Plan({ plan, outdated, members, savePayment }: PlanProps) {
  if (plan.length === 0) {
    return <Card className="text-slate-600">Everyone is settled up. Nothing to pay.</Card>;
  }
  return (
    <div>
      <p className="mb-2 text-sm text-slate-600">
        {plan.length === 1 ? "This payment clears" : `These ${plan.length} payments clear`} every debt in the group.
      </p>
      <ul
        aria-label="Settle-Up plan"
        className="divide-y divide-slate-200 rounded-xl bg-white shadow-sm ring-1 ring-slate-200"
      >
        {plan.map((debt) => (
          <PlanRow
            key={`${debt.from_user_id}-${debt.to_user_id}`}
            debt={debt}
            outdated={outdated}
            members={members}
            savePayment={savePayment}
          />
        ))}
      </ul>
    </div>
  );
}

interface PlanRowProps extends Omit<PlanProps, "plan"> {
  debt: Debt;
}

function PlanRow({ debt, outdated, members, savePayment }: PlanRowProps) {
  const me = useCurrentUser();
  const nameOf = makeNameOf(members, me.id);
  const [recording, setRecording] = useState(false);
  // The same rule as the backend: only the two people involved know that the money arrived.
  const isMine = debt.from_user_id === me.id || debt.to_user_id === me.id;

  return (
    <li className="px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 break-words">
          {capitalised(nameOf(debt.from_user_id))} {debt.from_user_id === me.id ? "pay" : "pays"}{" "}
          {nameOf(debt.to_user_id)} <strong>{formatRupees(debt.amount_paise)}</strong>
        </p>
        {isMine && !recording && (
          // Off while the plan is outdated, so a quick second tap can't record the same payment twice.
          <RowButton className="shrink-0" disabled={outdated} onClick={() => setRecording(true)}>
            Record payment
          </RowButton>
        )}
      </div>
      {recording && (
        <div className="mt-3">
          <PaymentForm
            members={members}
            start={paymentFromPlan(debt)}
            save={async (input) => {
              await savePayment(input);
              setRecording(false);
            }}
            onCancel={() => setRecording(false)}
          />
        </div>
      )}
    </li>
  );
}

interface PaymentRowProps {
  payment: Settlement;
  group: GroupDetail;
  onUndone: () => void;
}

function PaymentRow({ payment, group, onUndone }: PaymentRowProps) {
  const me = useCurrentUser();
  const nameOf = makeNameOf(group.members, me.id);
  const [undoing, setUndoing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isMine = payment.from_user_id === me.id || payment.to_user_id === me.id;
  const sentence = `${capitalised(nameOf(payment.from_user_id))} paid ${nameOf(payment.to_user_id)}`;

  async function handleUndo() {
    const question = `Undo "${sentence} ${formatRupees(payment.amount_paise)}"? The balances go back to what they were.`;
    if (!window.confirm(question)) return;
    setError(null);
    setUndoing(true);
    try {
      await undoSettlement(group.id, payment.id);
      onUndone(); // this row disappears, so there is no state left to reset
    } catch (caught) {
      setError(errorText(caught));
      setUndoing(false);
    }
  }

  return (
    <li className="px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 break-words">
          {sentence} <strong>{formatRupees(payment.amount_paise)}</strong>
          <span className="block text-sm text-slate-500">{shortDate(payment.created_at)}</span>
        </p>
        {isMine && (
          <RowButton className="shrink-0" disabled={undoing} onClick={handleUndo}>
            {undoing ? "Undoing…" : "Undo"}
          </RowButton>
        )}
      </div>
      {error && <ErrorMessage>{error}</ErrorMessage>}
    </li>
  );
}

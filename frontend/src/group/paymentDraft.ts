/** The payment form while it is being filled in, and the checks that turn it into a request. */

import type { Debt, SettlementInput } from "../api/types";
import { hundredthsToText, readAmount } from "../money";

export interface PaymentDraft {
  fromId: number | null; // null: nobody chosen yet
  toId: number | null;
  amount: string;
}

/** A payment that isn't in the plan. Usually I am the one who paid. */
export function emptyPayment(myId: number): PaymentDraft {
  return { fromId: myId, toId: null, amount: "" };
}

/** A payment from the Settle-Up plan. The amount can still be changed, for paying a part of it. */
export function paymentFromPlan(debt: Debt): PaymentDraft {
  return { fromId: debt.from_user_id, toId: debt.to_user_id, amount: hundredthsToText(debt.amount_paise) };
}

export type PaymentResult = { ok: true; input: SettlementInput } | { ok: false; message: string };

/** Either the request to send, or one sentence saying what to fix first. */
export function checkPayment(draft: PaymentDraft, myId: number): PaymentResult {
  const { fromId, toId } = draft;
  if (fromId === null || toId === null) return { ok: false, message: "Choose who paid and who was paid" };
  if (fromId === toId) return { ok: false, message: "Choose two different people" };
  if (fromId !== myId && toId !== myId) {
    return { ok: false, message: "You can only record payments that you made or received" };
  }
  const amount = readAmount(draft.amount);
  if (typeof amount === "string") return { ok: false, message: amount };
  return { ok: true, input: { from_user_id: fromId, to_user_id: toId, amount_paise: amount } };
}

import type { Activity } from "../api/types";
import { formatRupees } from "../money";
import { capitalised } from "./names";

/** One line of the history as a sentence, like: Riya added "Chai" (₹40.00), paid by you. */
export function activityText(activity: Activity, nameOf: (userId: number) => string): string {
  const who = capitalised(nameOf(activity.actor_id));
  const amount = formatRupees(activity.amount_paise ?? 0);
  const expense = `"${activity.description ?? ""}"`;
  const payer = nameOf(activity.payer_id ?? 0);
  const person = nameOf(activity.person_id ?? 0);

  switch (activity.kind) {
    case "group_created":
      return `${who} created the group`;
    case "member_added":
      return `${who} added ${person} to the group`;
    case "member_left":
      return `${who} left the group`;
    case "expense_added":
      // "Riya added …, paid by Riya" would say the same thing twice.
      return `${who} added ${expense} (${amount})${activity.payer_id === activity.actor_id ? "" : `, paid by ${payer}`}`;
    case "expense_edited": {
      const old = activity.old_amount_paise;
      const change = old === null || old === activity.amount_paise ? amount : `${formatRupees(old)} → ${amount}`;
      return `${who} changed ${expense} (${change})`;
    }
    case "expense_deleted":
      return `${who} deleted ${expense} (${amount})`;
    case "payment_recorded":
      return `${who} recorded a payment: ${payer} paid ${person} ${amount}`;
    case "payment_undone":
      return `${who} undid a payment: ${payer} paid ${person} ${amount}`;
    default:
      return `${who} changed something`; // a kind that a newer server knows and this page doesn't
  }
}

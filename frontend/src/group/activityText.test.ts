import { describe, expect, it } from "vitest";

import type { Activity } from "../api/types";
import { aman, karan, riya } from "../test/renderApp";
import { activityText } from "./activityText";
import { makeNameOf } from "./names";

const nameOf = makeNameOf([aman, riya, karan], aman.id); // Aman is looking at it

function text(changes: Partial<Activity>): string {
  const activity: Activity = {
    id: 1,
    kind: "group_created",
    actor_id: riya.id,
    description: null,
    amount_paise: null,
    old_amount_paise: null,
    payer_id: null,
    person_id: null,
    created_at: "2026-12-24T14:30:00Z",
    ...changes,
  };
  return activityText(activity, nameOf);
}

const chai = { description: "Chai", amount_paise: 4000, payer_id: riya.id };
const payment = { amount_paise: 5000, payer_id: aman.id, person_id: riya.id };

describe("activityText", () => {
  it.each<[Partial<Activity>, string]>([
    [{ kind: "group_created" }, "Riya created the group"],
    [{ kind: "member_added", person_id: karan.id }, "Riya added Karan to the group"],
    [{ kind: "member_added", person_id: aman.id }, "Riya added you to the group"],
    [{ kind: "expense_added", ...chai }, 'Riya added "Chai" (₹40.00)'],
    [{ kind: "expense_added", ...chai, payer_id: aman.id }, 'Riya added "Chai" (₹40.00), paid by you'],
    [{ kind: "expense_edited", ...chai, old_amount_paise: 3000 }, 'Riya changed "Chai" (₹30.00 → ₹40.00)'],
    [{ kind: "expense_edited", ...chai, old_amount_paise: 4000 }, 'Riya changed "Chai" (₹40.00)'],
    [{ kind: "expense_deleted", ...chai, actor_id: aman.id }, 'You deleted "Chai" (₹40.00)'],
    [{ kind: "payment_recorded", ...payment }, "Riya recorded a payment: you paid Riya ₹50.00"],
    [{ kind: "payment_undone", ...payment }, "Riya undid a payment: you paid Riya ₹50.00"],
    [{ kind: "something_new" as Activity["kind"] }, "Riya changed something"],
  ])("%j", (changes, sentence) => {
    expect(text(changes)).toBe(sentence);
  });
});

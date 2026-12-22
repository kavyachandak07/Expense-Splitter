import { describe, expect, it } from "vitest";

import { checkPayment, emptyPayment, paymentFromPlan, type PaymentDraft } from "./paymentDraft";

const me = 1;

describe("checkPayment", () => {
  it("sends a payment from the plan as it is", () => {
    const debt = { from_user_id: 2, to_user_id: me, amount_paise: 7050 };
    expect(checkPayment(paymentFromPlan(debt), me)).toEqual({ ok: true, input: debt });
  });

  it.each<[string, PaymentDraft, string]>([
    ["nobody chosen", emptyPayment(me), "Choose who paid and who was paid"],
    ["the same person twice", { fromId: me, toId: me, amount: "50" }, "Choose two different people"],
    ["a payment between two others", { fromId: 2, toId: 3, amount: "50" }, "payments that you made or received"],
    ["no amount", { fromId: me, toId: 2, amount: "" }, "Enter the amount in rupees"],
    ["zero", { fromId: me, toId: 2, amount: "0" }, "more than zero"],
  ])("explains %s", (_name, draft, expected) => {
    expect(checkPayment(draft, me)).toEqual({ ok: false, message: expect.stringContaining(expected) });
  });
});

import { describe, expect, it } from "vitest";

import type { Expense } from "../api/types";
import { aman, karan, riya } from "../test/renderApp";
import { checkDraft, draftFromExpense, emptyDraft, splitHint, type ExpenseDraft } from "./expenseDraft";

/** A valid ₹300 dinner split equally between three, with any changes the test needs. */
function draft(changes: Partial<ExpenseDraft> = {}): ExpenseDraft {
  return { ...emptyDraft([aman, riya, karan], aman.id), description: "Dinner", amount: "300", ...changes };
}

function messageFor(changes: Partial<ExpenseDraft>): string {
  const result = checkDraft(draft(changes));
  return result.ok ? "no problem found" : result.message;
}

describe("checkDraft", () => {
  it("starts with me as the payer and everyone sharing", () => {
    expect(checkDraft(draft())).toEqual({
      ok: true,
      input: {
        description: "Dinner",
        amount_paise: 30000,
        paid_by_id: aman.id,
        split: { type: "equal", user_ids: [aman.id, riya.id, karan.id] },
      },
    });
  });

  it("sends exact shares in paise and leaves out empty and zero boxes", () => {
    const result = checkDraft(draft({ splitType: "exact", exactShares: { 1: "120.50", 2: "179.5", 3: "" } }));
    expect(result).toMatchObject({
      ok: true,
      input: {
        split: {
          type: "exact",
          shares: [
            { user_id: 1, share_paise: 12050 },
            { user_id: 2, share_paise: 17950 },
          ],
        },
      },
    });
    expect(checkDraft(draft({ splitType: "exact", exactShares: { 1: "300", 2: "0" } }))).toMatchObject({
      input: { split: { shares: [{ user_id: 1, share_paise: 30000 }] } },
    });
  });

  it("sends percentages in basis points", () => {
    const result = checkDraft(draft({ splitType: "percent", percents: { 1: "33.33", 2: "33.33", 3: "33.34" } }));
    expect(result).toMatchObject({
      ok: true,
      input: { split: { type: "percent", shares: [{ percent_bp: 3333 }, { percent_bp: 3333 }, { percent_bp: 3334 }] } },
    });
  });

  it.each<[string, Partial<ExpenseDraft>, string]>([
    ["no description", { description: "   " }, "Say what the expense was for"],
    ["no amount", { amount: "" }, "Enter the amount in rupees"],
    ["three decimals", { amount: "10.555" }, "Enter the amount in rupees"],
    ["zero", { amount: "0.00" }, "more than zero"],
    ["over a crore", { amount: "10000000.01" }, "at most ₹1,00,00,000.00"],
    ["nobody ticked", { sharedBy: [] }, "Choose at least one person"],
    ["shares too small", { splitType: "exact", exactShares: { 1: "100" } }, "add up to ₹100.00, but the expense is ₹300.00"],
    ["a share that isn't a number", { splitType: "exact", exactShares: { 1: "abc" } }, "Enter each share"],
    ["percentages over 100", { splitType: "percent", percents: { 1: "60", 2: "40.5" } }, "add up to 100.50%, not 100%"],
    ["a percentage that isn't a number", { splitType: "percent", percents: { 1: "x" } }, "Enter each percentage"],
  ])("explains %s", (_name, changes, expected) => {
    expect(messageFor(changes)).toContain(expected);
  });
});

describe("draftFromExpense", () => {
  const saved: Expense = {
    id: 1,
    description: "Pizza",
    amount_paise: 10050,
    paid_by_id: 2,
    split_type: "percent",
    splits: [
      { user_id: 1, share_paise: 2513, percent_bp: 2500 },
      { user_id: 2, share_paise: 7537, percent_bp: 7500 },
    ],
    created_by_id: 2,
    created_at: "2026-12-20T10:00:00Z",
    updated_at: "2026-12-20T10:00:00Z",
  };

  it("gives back the same expense if nothing is changed", () => {
    expect(checkDraft(draftFromExpense(saved))).toEqual({
      ok: true,
      input: {
        description: "Pizza",
        amount_paise: 10050,
        paid_by_id: 2,
        split: {
          type: "percent",
          shares: [
            { user_id: 1, percent_bp: 2500 },
            { user_id: 2, percent_bp: 7500 },
          ],
        },
      },
    });
  });

  it("also fills in the other kinds of split, so switching starts from the same people", () => {
    const changed = { ...draftFromExpense(saved), splitType: "exact" as const };
    expect(checkDraft(changed)).toMatchObject({
      input: { split: { shares: [{ share_paise: 2513 }, { share_paise: 7537 }] } },
    });
  });
});

describe("splitHint", () => {
  it.each<[Partial<ExpenseDraft>, string]>([
    [{}, "₹100.00 each"],
    [{ amount: "100" }, "About ₹33.33 each"],
    [{ amount: "" }, ""],
    [{ sharedBy: [] }, ""],
    [{ splitType: "exact", exactShares: { 1: "120" } }, "₹180.00 left to share out"],
    [{ splitType: "exact", exactShares: { 1: "310" } }, "₹10.00 too much"],
    [{ splitType: "exact", exactShares: { 1: "300" } }, "Adds up exactly"],
    [{ splitType: "percent", percents: { 1: "33.33" } }, "66.67% left to share out"],
    [{ splitType: "percent", percents: { 1: "oops" } }, ""],
  ])("for %j says %j", (changes, expected) => {
    expect(splitHint(draft(changes))).toBe(expected);
  });
});

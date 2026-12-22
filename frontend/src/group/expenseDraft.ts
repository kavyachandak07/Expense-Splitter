/**
 * The expense form while it is being filled in, and the checks that turn it into a request.
 *
 * These are plain functions with no React in them, so every rule can be tested without a page.
 * The server checks everything again. Checking here only means a quicker and friendlier answer.
 */

import type { Expense, ExpenseInput, SplitType, User } from "../api/types";
import { formatRupees, hundredthsToText, MAX_AMOUNT_PAISE, parseHundredths } from "../money";

const FULL_PERCENT = 100_00; // 100% in basis points

/** Text a person typed for each member, by user id. A missing entry is an empty box. */
export type TextByUser = Record<number, string>;

export interface ExpenseDraft {
  description: string;
  amount: string;
  paidById: number;
  splitType: SplitType;
  // One field per kind of split, so switching between them and back loses nothing.
  sharedBy: number[]; // equal: who is ticked
  exactShares: TextByUser; // exact: rupees
  percents: TextByUser; // percent
}

/** A new expense: I paid, split equally between everyone. That is the most common case. */
export function emptyDraft(members: User[], myId: number): ExpenseDraft {
  return {
    description: "",
    amount: "",
    paidById: myId,
    splitType: "equal",
    sharedBy: members.map((member) => member.id),
    exactShares: {},
    percents: {},
  };
}

/** The form filled in with a saved expense, for editing. */
export function draftFromExpense(expense: Expense): ExpenseDraft {
  const exactShares: TextByUser = {};
  const percents: TextByUser = {};
  for (const split of expense.splits) {
    exactShares[split.user_id] = hundredthsToText(split.share_paise);
    if (split.percent_bp !== null) {
      percents[split.user_id] = hundredthsToText(split.percent_bp);
    }
  }
  return {
    description: expense.description,
    amount: hundredthsToText(expense.amount_paise),
    paidById: expense.paid_by_id,
    splitType: expense.split_type,
    sharedBy: expense.splits.map((split) => split.user_id),
    exactShares,
    percents,
  };
}

export type DraftResult = { ok: true; input: ExpenseInput } | { ok: false; message: string };

/** Either the request to send, or one sentence saying what to fix first. */
export function checkDraft(draft: ExpenseDraft): DraftResult {
  const description = draft.description.trim();
  if (description === "") return problem("Say what the expense was for");

  const amount = parseHundredths(draft.amount);
  if (amount === null) return problem("Enter the amount in rupees, like 250 or 99.50");
  if (amount === 0) return problem("The amount must be more than zero");
  if (amount > MAX_AMOUNT_PAISE) return problem(`The amount can be at most ${formatRupees(MAX_AMOUNT_PAISE)}`);

  const split = checkSplit(draft, amount);
  if (typeof split === "string") return problem(split);
  return { ok: true, input: { description, amount_paise: amount, paid_by_id: draft.paidById, split } };
}

function problem(message: string): DraftResult {
  return { ok: false, message };
}

/** The "split" part of the request, or a sentence if it can't be sent yet. */
function checkSplit(draft: ExpenseDraft, amount: number): ExpenseInput["split"] | string {
  if (draft.splitType === "equal") {
    if (draft.sharedBy.length === 0) return "Choose at least one person to split between";
    return { type: "equal", user_ids: draft.sharedBy };
  }

  const isExact = draft.splitType === "exact";
  const values = readValues(isExact ? draft.exactShares : draft.percents);
  if (values === null) {
    return isExact ? "Enter each share in rupees, like 80 or 80.50" : "Enter each percentage as a number, like 25 or 33.33";
  }
  const total = sum(values);
  if (isExact) {
    if (total !== amount) {
      return `The shares add up to ${formatRupees(total)}, but the expense is ${formatRupees(amount)}`;
    }
    return { type: "exact", shares: values.map(([user_id, share_paise]) => ({ user_id, share_paise })) };
  }
  if (total !== FULL_PERCENT) return `The percentages add up to ${hundredthsToText(total)}%, not 100%`;
  return { type: "percent", shares: values.map(([user_id, percent_bp]) => ({ user_id, percent_bp })) };
}

/** [user id, hundredths] for everyone who has a share. An empty box or 0 leaves that person out. */
function readValues(texts: TextByUser): [number, number][] | null {
  const values: [number, number][] = [];
  for (const [userId, text] of Object.entries(texts)) {
    if (text.trim() === "") continue;
    const value = parseHundredths(text);
    if (value === null) return null;
    if (value > 0) values.push([Number(userId), value]);
  }
  return values;
}

function sum(values: [number, number][]): number {
  return values.reduce((total, [, value]) => total + value, 0);
}

/** The line under the split boxes: how much is still to be shared out. Empty if we can't say yet. */
export function splitHint(draft: ExpenseDraft): string {
  const amount = parseHundredths(draft.amount);

  if (draft.splitType === "percent") {
    const values = readValues(draft.percents);
    return values === null ? "" : leftOver(FULL_PERCENT - sum(values), (bp) => `${hundredthsToText(bp)}%`);
  }
  if (amount === null || amount === 0) return "";
  if (draft.splitType === "exact") {
    const values = readValues(draft.exactShares);
    return values === null ? "" : leftOver(amount - sum(values), formatRupees);
  }

  const people = draft.sharedBy.length;
  if (people === 0) return "";
  // The server decides who pays the odd paisa, so only promise an exact figure when there is none.
  const each = formatRupees(Math.floor(amount / people));
  return amount % people === 0 ? `${each} each` : `About ${each} each`;
}

function leftOver(left: number, format: (value: number) => string): string {
  if (left === 0) return "Adds up exactly";
  return left > 0 ? `${format(left)} left to share out` : `${format(-left)} too much`;
}

/**
 * A scanned bill while it is being checked, and the maths that turns it into an exact split.
 *
 * Plain functions without React, like expenseDraft.ts.
 */

import type { ExpenseInput, ScannedBill, User } from "../api/types";
import {
  formatRupees,
  hundredthsToText,
  MAX_AMOUNT_PAISE,
  parseHundredths,
  parseSignedHundredths,
  signedHundredthsToText,
} from "../money";
import { emptyDraft, type ExpenseDraft } from "./expenseDraft";

export interface BillLine {
  id: number; // only for React, to keep the lines apart when one is removed
  name: string;
  price: string;
  sharedBy: number[]; // user ids
}

export interface BillDraft {
  description: string;
  paidById: number;
  lines: BillLine[];
  charges: string; // GST, service, packing, minus discounts. May be negative
  printedTotal: number | null; // paise, as read from the bill. Only used to warn
}

/** Everyone shares every item at first: unticking a few is quicker than ticking them all. */
export function draftFromScan(bill: ScannedBill, members: User[], myId: number): BillDraft {
  return {
    description: bill.description,
    paidById: myId,
    lines: bill.items.map((item, index) => ({
      id: index,
      name: item.name,
      price: item.price_paise === null ? "" : hundredthsToText(item.price_paise),
      sharedBy: members.map((member) => member.id),
    })),
    charges: signedHundredthsToText(bill.charges_paise),
    printedTotal: bill.total_paise,
  };
}

/** An empty line for something the scan missed. */
export function addLine(draft: BillDraft, members: User[]): BillDraft {
  const id = Math.max(-1, ...draft.lines.map((line) => line.id)) + 1;
  const line = { id, name: "", price: "", sharedBy: members.map((member) => member.id) };
  return { ...draft, lines: [...draft.lines, line] };
}

/** Items plus charges, in paise. null while a price or the charges can't be read as a number. */
export function billTotal(draft: BillDraft): number | null {
  const charges = parseSignedHundredths(draft.charges);
  if (charges === null) return null;
  let total = charges;
  for (const line of draft.lines) {
    const price = parseHundredths(line.price);
    if (price === null) return null;
    total += price;
  }
  return total;
}

/** A warning when the lines don't add up to what is printed: then something was misread. */
export function totalWarning(draft: BillDraft): string | null {
  const total = billTotal(draft);
  if (total === null || draft.printedTotal === null || total === draft.printedTotal) return null;
  return (
    `This adds up to ${formatRupees(total)}, but the bill says ${formatRupees(draft.printedTotal)}. ` +
    "Compare the prices and charges with the bill."
  );
}

/**
 * What each person pays, in paise: { userId: share }. The shares add up to exactly `total`.
 *
 * Someone who had 40% of the food also pays 40% of the tax. So a person's share is
 *
 *     total × (their part of the items) / (all items)
 *
 * and tax needs no step of its own. Their part of an item for k people is price / k, which is not
 * always a whole number. Multiplying everything by a number that every k divides makes all parts
 * whole, and doesn't change the proportions. So nothing is rounded until the very end.
 *
 * BigInt, because these products can be larger than the biggest whole number (2^53) that a normal
 * JavaScript number holds exactly.
 */
export function shareBill(
  lines: { price: number; sharedBy: number[] }[],
  total: number,
): Map<number, number> {
  const multiple = lines.reduce((sofar, line) => leastCommonMultiple(sofar, BigInt(line.sharedBy.length)), 1n);
  const parts = new Map<number, bigint>();
  for (const line of lines) {
    const part = (BigInt(line.price) * multiple) / BigInt(line.sharedBy.length); // divides exactly
    for (const userId of line.sharedBy) {
      parts.set(userId, (parts.get(userId) ?? 0n) + part);
    }
  }
  return shareOut(BigInt(total), parts);
}

/** The same "largest remainder" rule as _share_out in backend/app/splits.py. */
function shareOut(total: bigint, parts: Map<number, bigint>): Map<number, number> {
  const allParts = [...parts.values()].reduce((sum, part) => sum + part, 0n);
  const people = [...parts].map(([userId, part]) => ({
    userId,
    share: Number((total * part) / allParts), // BigInt division rounds down
    remainder: (total * part) % allParts,
  }));
  const leftover = Number(total) - people.reduce((sum, person) => sum + person.share, 0);
  // One paisa more for those who lost the most to rounding. Ties go to the lower user id.
  people.sort((a, b) => (a.remainder === b.remainder ? a.userId - b.userId : a.remainder > b.remainder ? -1 : 1));
  people.slice(0, leftover).forEach((person) => (person.share += 1));
  return new Map(people.sort((a, b) => a.userId - b.userId).map(({ userId, share }) => [userId, share]));
}

function leastCommonMultiple(a: bigint, b: bigint): bigint {
  let [x, y] = [a, b];
  while (y > 0n) [x, y] = [y, x % y]; // Euclid: x ends as the greatest common divisor
  return (a / x) * b;
}

export type BillResult = { ok: true; input: ExpenseInput } | { ok: false; message: string };

/** Either the request to send, or one sentence saying what to fix first. */
export function checkBill(draft: BillDraft): BillResult {
  const problem = (message: string): BillResult => ({ ok: false, message });

  const description = draft.description.trim();
  if (description === "") return problem("Say what the expense was for");
  if (draft.lines.length === 0) return problem("Add at least one item");

  const lines: { price: number; sharedBy: number[] }[] = [];
  for (const [index, line] of draft.lines.entries()) {
    const name = line.name.trim() || `item ${index + 1}`;
    const price = parseHundredths(line.price);
    if (price === null) return problem(`Enter the price of ${name}, like 80 or 80.50`);
    if (line.sharedBy.length === 0) return problem(`Choose who shared ${name}`);
    lines.push({ price, sharedBy: line.sharedBy });
  }
  const total = billTotal(draft);
  if (total === null) return problem("Enter the charges in rupees, like 12.50, or -20 for a discount");
  if (total <= 0 || lines.every((line) => line.price === 0)) return problem("The total must be more than zero");
  if (total > MAX_AMOUNT_PAISE) return problem(`The amount can be at most ${formatRupees(MAX_AMOUNT_PAISE)}`);

  const shares = [...shareBill(lines, total)].filter(([, share]) => share > 0);
  return {
    ok: true,
    input: {
      description,
      amount_paise: total,
      paid_by_id: draft.paidById,
      split: { type: "exact", shares: shares.map(([user_id, share_paise]) => ({ user_id, share_paise })) },
    },
  };
}

/** For the normal expense form, if nobody wants to go through the items. */
export function onlyTheTotal(draft: BillDraft, members: User[], myId: number): ExpenseDraft {
  const total = draft.printedTotal ?? billTotal(draft);
  return {
    ...emptyDraft(members, myId),
    description: draft.description,
    paidById: draft.paidById,
    amount: total !== null && total > 0 ? hundredthsToText(total) : "",
  };
}

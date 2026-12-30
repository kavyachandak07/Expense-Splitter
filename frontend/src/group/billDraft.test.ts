import { describe, expect, it } from "vitest";

import type { ScannedBill } from "../api/types";
import { aman, karan, riya } from "../test/renderApp";
import {
  addLine,
  billTotal,
  checkBill,
  draftFromScan,
  onlyTheTotal,
  shareBill,
  totalWarning,
  type BillDraft,
} from "./billDraft";

const members = [aman, riya, karan];

/** Thali ₹200 and coffee ₹100, plus ₹30 tax. */
const scanned: ScannedBill = {
  description: "Ravindra Canteen",
  items: [
    { name: "Thali", price_paise: 20000 },
    { name: "Coffee", price_paise: 10000 },
  ],
  charges_paise: 3000,
  total_paise: 33000,
};

function draft(changes: Partial<BillDraft> = {}): BillDraft {
  return { ...draftFromScan(scanned, members, aman.id), ...changes };
}

function line(price: string, sharedBy: number[], name = "Tea") {
  return { id: 0, name, price, sharedBy };
}

function messageFor(changes: Partial<BillDraft>): string {
  const result = checkBill(draft(changes));
  return result.ok ? "no problem found" : result.message;
}

describe("shareBill", () => {
  it("gives everyone their items, and tax in proportion to them", () => {
    // Aman had the ₹200 thali and Riya the ₹100 coffee, so Aman also pays two thirds of the tax.
    const shares = shareBill(
      [
        { price: 20000, sharedBy: [aman.id] },
        { price: 10000, sharedBy: [riya.id] },
      ],
      33000,
    );
    expect([...shares]).toEqual([
      [aman.id, 22000],
      [riya.id, 11000],
    ]);
  });

  it("gives the shares that docs/DEMO_SCRIPT.md promises for its sample bill", () => {
    const [aman, riya, karan, neha] = [1, 2, 3, 4];
    const everyone = [aman, riya, karan, neha];
    const lines = [
      { price: 36000, sharedBy: everyone }, // paneer
      { price: 24000, sharedBy: everyone }, // naan
      { price: 28000, sharedBy: [aman, riya, karan] }, // chicken, which Neha didn't have
      { price: 8000, sharedBy: everyone }, // chai
    ];
    expect([...shareBill(lines, 100800).values()]).toEqual([27650, 27650, 27650, 17850]);
  });

  it("takes a discount off in proportion too", () => {
    const lines = [
      { price: 20000, sharedBy: [aman.id] },
      { price: 10000, sharedBy: [riya.id] },
    ];
    expect([...shareBill(lines, 27000).values()]).toEqual([18000, 9000]);
  });

  it("gives the odd paisa to the lower id when it is a tie", () => {
    expect([...shareBill([{ price: 10000, sharedBy: [3, 2, 1] }], 10000)]).toEqual([
      [1, 3334],
      [2, 3333],
      [3, 3333],
    ]);
  });

  it("rounds once for the whole bill, so many small items don't add up against one person", () => {
    // Ten items of ₹1 for three people. Rounding each item would cost person 1 ten paise extra.
    const lines = Array.from({ length: 10 }, () => ({ price: 100, sharedBy: [1, 2, 3] }));
    expect([...shareBill(lines, 1000).values()]).toEqual([334, 333, 333]);
  });

  it("stays exact at the largest amount and with many people", () => {
    const everyone = Array.from({ length: 23 }, (_, index) => index + 1);
    const lines = everyone.map((id) => ({ price: 43478261 - id, sharedBy: everyone.slice(0, id) }));
    const total = 1_000_000_000;
    const shares = shareBill(lines, total);
    expect([...shares.values()].reduce((sum, share) => sum + share, 0)).toBe(total);
  });

  it("always adds up, and is never a paisa or more away from the exact share", () => {
    let seed = 7;
    const random = (limit: number) => (seed = (seed * 48271) % 2147483647) % limit;
    for (let round = 0; round < 300; round++) {
      const lines = Array.from({ length: 1 + random(8) }, () => ({
        price: 1 + random(50000),
        sharedBy: [1, 2, 3, 4, 5].filter((id) => id === 1 + random(5) || random(2) === 0),
      })).map((item) => (item.sharedBy.length === 0 ? { ...item, sharedBy: [1] } : item));
      const items = lines.reduce((sum, item) => sum + item.price, 0);
      const total = items + random(5000);

      const shares = shareBill(lines, total);
      expect([...shares.values()].reduce((sum, share) => sum + share, 0)).toBe(total);
      for (const [userId, share] of shares) {
        const mine = lines
          .filter((item) => item.sharedBy.includes(userId))
          .reduce((sum, item) => sum + item.price / item.sharedBy.length, 0);
        expect(Math.abs(share - (total * mine) / items)).toBeLessThan(1.0001);
      }
    }
  });
});

describe("checkBill", () => {
  it("starts with everyone sharing everything, paid by me", () => {
    expect(checkBill(draft())).toEqual({
      ok: true,
      input: {
        description: "Ravindra Canteen",
        amount_paise: 33000,
        paid_by_id: aman.id,
        split: { type: "exact", shares: members.map(({ id }) => ({ user_id: id, share_paise: 11000 })) },
      },
    });
  });

  it("leaves out people who shared nothing, or only something free", () => {
    const result = checkBill(draft({ lines: [line("50", [riya.id]), line("0", [karan.id])], charges: "" }));
    expect(result).toMatchObject({ input: { split: { shares: [{ user_id: riya.id, share_paise: 5000 }] } } });
  });

  it.each<[Partial<BillDraft>, string]>([
    [{ description: " " }, "Say what"],
    [{ lines: [] }, "Add at least one item"],
    [{ lines: [line("", [1])] }, "Enter the price of Tea"],
    [{ lines: [line("x", [1], " ")] }, "Enter the price of item 1"],
    [{ lines: [line("-5", [1])] }, "Enter the price of Tea"],
    [{ lines: [line("50", [])] }, "Choose who shared Tea"],
    [{ charges: "abc" }, "Enter the charges"],
    [{ charges: "-300" }, "more than zero"],
    [{ lines: [line("0", [1])], charges: "30" }, "more than zero"],
    [{ lines: [line("99999999999", [1])] }, "at most"],
  ])("explains what is wrong with %j", (changes, message) => {
    expect(messageFor(changes)).toContain(message);
  });
});

describe("the draft", () => {
  it("leaves the box empty for a price that couldn't be read", () => {
    const unreadable = { ...scanned, items: [{ name: "Thali", price_paise: null }] };
    const start = draftFromScan(unreadable, members, aman.id);
    expect(start.lines[0]!.price).toBe("");
    expect(billTotal(start)).toBeNull();
    expect(totalWarning(start)).toBeNull(); // the empty box is the thing to fix first
  });

  it("warns when the lines don't add up to the printed total", () => {
    expect(totalWarning(draft())).toBeNull();
    expect(totalWarning(draft({ printedTotal: null }))).toBeNull();
    expect(totalWarning(draft({ charges: "" }))).toContain("adds up to ₹300.00, but the bill says ₹330.00");
  });

  it("gives a new line an id of its own", () => {
    const longer = addLine(draft(), members);
    expect(longer.lines.map((item) => item.id)).toEqual([0, 1, 2]);
    expect(addLine(draft({ lines: [] }), members).lines[0]!.id).toBe(0);
  });

  it("can continue as a normal expense with only the total", () => {
    const start = onlyTheTotal(draft({ paidById: riya.id }), members, aman.id);
    expect(start).toMatchObject({ amount: "330", paidById: riya.id, splitType: "equal" });
    expect(onlyTheTotal(draft({ printedTotal: null }), members, aman.id).amount).toBe("330");
  });
});

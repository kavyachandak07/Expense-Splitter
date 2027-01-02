import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  MAX_EXPENSE_PAISE,
  formatPaise,
  getAmountValidationError,
  parsePercentageToBps,
  parseRupeesToPaise,
  previewSplits,
} from "./money.js";

describe("parseRupeesToPaise", () => {
  it("parses valid rupee strings cleanly without float drift", () => {
    assert.equal(parseRupeesToPaise("100"), 10000);
    assert.equal(parseRupeesToPaise("19.99"), 1999);
    assert.equal(parseRupeesToPaise(" 1250.5 "), 125050);
    assert.equal(parseRupeesToPaise("0", { allowZero: true }), 0);
    assert.equal(parseRupeesToPaise("1000000.00"), MAX_EXPENSE_PAISE);
  });

  it("rejects empty, negative, >2 decimals, and values above MAX_EXPENSE_PAISE", () => {
    assert.equal(parseRupeesToPaise(""), null);
    assert.equal(parseRupeesToPaise("0"), null);
    assert.equal(parseRupeesToPaise("-50"), null);
    assert.equal(parseRupeesToPaise("10.123"), null);
    assert.equal(parseRupeesToPaise("abc"), null);
    assert.equal(parseRupeesToPaise("1000000.01"), null);
    assert.equal(
      getAmountValidationError("1000000.01"),
      "Amount cannot exceed ₹10,00,000.00"
    );
  });
});

describe("parsePercentageToBps", () => {
  it("converts percentages to exact integer basis points", () => {
    assert.equal(parsePercentageToBps("33.33"), 3333);
    assert.equal(parsePercentageToBps("100"), 10000);
    assert.equal(parsePercentageToBps("0"), 0);
  });

  it("rejects >2 decimals and out-of-range values", () => {
    assert.equal(parsePercentageToBps("33.333"), null);
    assert.equal(parsePercentageToBps("-1"), null);
    assert.equal(parsePercentageToBps("100.01"), null);
  });
});

describe("formatPaise", () => {
  it("formats Indian rupee grouping and optional signs", () => {
    assert.equal(formatPaise(125050), "₹1,250.50");
    assert.equal(formatPaise(10000000), "₹1,00,000.00");
    assert.equal(formatPaise(-50000), "-₹500.00");
    assert.equal(formatPaise(50000, { showSign: true }), "+₹500.00");
    assert.equal(formatPaise(0, { showSign: true }), "₹0.00");
  });
});

describe("previewSplits parity with backend", () => {
  it("distributes equal remainders deterministically regardless of input order", () => {
    const res1 = previewSplits(10000, "equal", [
      { user_id: 3, included: true },
      { user_id: 1, included: true },
      { user_id: 2, included: true },
    ]);
    const res2 = previewSplits(10000, "equal", [
      { user_id: 1, included: true },
      { user_id: 2, included: true },
      { user_id: 3, included: true },
    ]);
    assert.equal(res1.valid, true);
    assert.deepEqual(res1.sharesByUserId, { 1: 3334, 2: 3333, 3: 3333 });
    assert.deepEqual(res1.sharesByUserId, res2.sharesByUserId);

    const small = previewSplits(5, "equal", [
      { user_id: 2, included: true },
      { user_id: 3, included: true },
      { user_id: 1, included: true },
    ]);
    assert.deepEqual(small.sharesByUserId, { 1: 2, 2: 2, 3: 1 });
  });

  it("tracks exact split match and mismatch delta", () => {
    const ok = previewSplits(10000, "exact", [
      { user_id: 1, amountInput: "65.00" },
      { user_id: 2, amountInput: "35.00" },
    ]);
    assert.equal(ok.valid, true);
    assert.equal(ok.deltaPaise, 0);

    const mismatch = previewSplits(10000, "exact", [
      { user_id: 1, amountInput: "60.00" },
      { user_id: 2, amountInput: "35.00" },
    ]);
    assert.equal(mismatch.valid, false);
    assert.equal(mismatch.deltaPaise, 500);
  });

  it("applies Largest Remainder Method for percentage splits", () => {
    const thirds = previewSplits(1000, "percentage", [
      { user_id: 1, percentageInput: "33.33" },
      { user_id: 2, percentageInput: "33.33" },
      { user_id: 3, percentageInput: "33.34" },
    ]);
    assert.equal(thirds.valid, true);
    assert.deepEqual(thirds.sharesByUserId, { 1: 333, 2: 333, 3: 334 });

    const small = previewSplits(50, "percentage", [
      { user_id: 1, percentageInput: "1" },
      { user_id: 2, percentageInput: "1" },
      { user_id: 3, percentageInput: "98" },
    ]);
    assert.equal(small.valid, true);
    assert.deepEqual(small.sharesByUserId, { 1: 1, 2: 0, 3: 49 });
  });
});

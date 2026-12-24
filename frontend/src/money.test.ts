import { describe, expect, it } from "vitest";

import {
  formatRupees,
  hundredthsToText,
  parseHundredths,
  parseSignedHundredths,
  signedHundredthsToText,
} from "./money";

describe("parseHundredths", () => {
  it.each([
    ["300", 30000],
    ["0", 0],
    ["1.15", 115], // 1.15 * 100 is 114.99999999999999
    ["4.5", 450],
    [" 99.99 ", 9999],
    ["1,500", 150000],
    ["1,00,000.05", 10000005],
  ])("reads %j as %i", (text, expected) => {
    expect(parseHundredths(text)).toBe(expected);
  });

  it.each(["", "abc", "-5", "1.234", "1.", ".5", "12,50", "1e3", "₹5", "5 0"])("refuses %j", (text) => {
    expect(parseHundredths(text)).toBeNull();
  });
});

describe("hundredthsToText", () => {
  it.each([
    [30000, "300"],
    [115, "1.15"],
    [5, "0.05"],
  ])("writes %i as %j", (hundredths, expected) => {
    expect(hundredthsToText(hundredths)).toBe(expected);
  });

  it("can be read back without losing a paisa", () => {
    for (let paise = 0; paise < 2000; paise++) {
      expect(parseHundredths(hundredthsToText(paise))).toBe(paise);
    }
  });
});

describe("amounts that may be negative", () => {
  it.each([
    ["-20.50", -2050],
    ["8.28", 828],
    ["", 0],
    ["-0", 0],
  ])("reads %j as %i", (text, expected) => {
    expect(parseSignedHundredths(text)).toBe(expected);
  });

  it.each(["--5", "- ", "5-", "abc"])("refuses %j", (text) => {
    expect(parseSignedHundredths(text)).toBeNull();
  });

  it("can be read back", () => {
    for (const paise of [-2050, -5, 0, 828]) {
      expect(parseSignedHundredths(signedHundredthsToText(paise))).toBe(paise);
    }
  });
});

describe("formatRupees", () => {
  it.each([
    [0, "₹0.00"],
    [5, "₹0.05"],
    [12345678, "₹1,23,456.78"],
    [-7050, "-₹70.50"],
  ])("shows %i paise as %s", (paise, expected) => {
    expect(formatRupees(paise)).toBe(expected);
  });
});

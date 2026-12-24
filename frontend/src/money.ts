/**
 * Money and percentages as text, without ever using a fraction.
 *
 * Both have two decimals, so both are kept as whole "hundredths": ₹123.45 is 12345 paise and
 * 33.33% is 3333 basis points. The text is taken apart digit by digit, because arithmetic like
 * 1.15 * 100 gives 114.99999999999999 in JavaScript.
 */

/** The backend's limit (MAX_AMOUNT_PAISE in schemas.py): ₹1 crore. */
export const MAX_AMOUNT_PAISE = 1_00_00_000 * 100;

// Digits, with or without commas (1500, 1,500 or 1,00,000), then up to two decimals.
const NUMBER_WITH_TWO_DECIMALS = /^(\d+|\d{1,3}(?:,\d{2,3})*,\d{3})(?:\.(\d{1,2}))?$/;

/** "123.4" → 12340. Returns null for anything that isn't a plain number with up to two decimals. */
export function parseHundredths(text: string): number | null {
  const match = NUMBER_WITH_TWO_DECIMALS.exec(text.trim());
  if (match === null) return null;
  const whole = match[1]!.replaceAll(",", "");
  const decimals = (match[2] ?? "").padEnd(2, "0"); // "4" means 40 paise, not 4
  return Number(whole) * 100 + Number(decimals);
}

/** Reads an amount box: the amount in paise, or a sentence saying what is wrong with it. */
export function readAmount(text: string): number | string {
  const amount = parseHundredths(text);
  if (amount === null) return "Enter the amount in rupees, like 250 or 99.50";
  if (amount === 0) return "The amount must be more than zero";
  if (amount > MAX_AMOUNT_PAISE) return `The amount can be at most ${formatRupees(MAX_AMOUNT_PAISE)}`;
  return amount;
}

/** 12340 → "123.40" and 12300 → "123": what to put back in a text box when editing. */
export function hundredthsToText(hundredths: number): string {
  const whole = Math.floor(hundredths / 100);
  const decimals = hundredths % 100;
  return decimals === 0 ? String(whole) : `${whole}.${String(decimals).padStart(2, "0")}`;
}

/** The same for an amount that may be negative, like a discount: -2050 → "-20.50". */
export function signedHundredthsToText(hundredths: number): string {
  return hundredths < 0 ? `-${hundredthsToText(-hundredths)}` : hundredthsToText(hundredths);
}

/** Reads "-20.50" as well as "20.50". An empty box is 0. null for anything else. */
export function parseSignedHundredths(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === "") return 0;
  const size = parseHundredths(trimmed.replace(/^-/, ""));
  if (size === null || size === 0) return size; // not -0, which toEqual and Object.is tell apart
  return trimmed.startsWith("-") ? -size : size;
}

/** 12345678 → "₹1,23,456.78", with commas the Indian way. */
export function formatRupees(paise: number): string {
  const sign = paise < 0 ? "-" : "";
  const size = Math.abs(paise);
  const rupees = Math.floor(size / 100).toLocaleString("en-IN");
  return `${sign}₹${rupees}.${String(size % 100).padStart(2, "0")}`;
}

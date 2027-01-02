/**
 * Formats integer paise into a rupee string (e.g., 1050 -> "₹10.50").
 */
export function formatPaise(paise) {
  const absRupees = (Math.abs(Number(paise) || 0) / 100).toFixed(2);
  return `₹${absRupees}`;
}

/**
 * Converts a rupee input string/number to integer paise.
 * Returns NaN if the input is not a valid finite number.
 */
export function rupeesToPaise(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return NaN;
  return Math.round(num * 100);
}

/**
 * Converts integer paise to a 2-decimal rupee string for form inputs.
 */
export function paiseToRupeesInput(paise) {
  return ((Number(paise) || 0) / 100).toFixed(2);
}

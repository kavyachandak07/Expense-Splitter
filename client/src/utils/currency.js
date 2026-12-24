/**
 * Parses a positive rupee input string (up to 2 decimals) into integer paise.
 * Returns null if the input is empty or invalid.
 */
export function parseRupeesToPaise(value, { allowZero = false } = {}) {
  const str = String(value ?? '').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(str)) {
    return null;
  }
  const [whole, frac = ''] = str.split('.');
  const paise = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  if (!Number.isSafeInteger(paise)) {
    return null;
  }
  if (!allowZero && paise <= 0) {
    return null;
  }
  return paise;
}

/**
 * Formats integer paise as Indian Rupees (e.g., 10050 -> "₹100.50").
 */
export function formatPaise(paise) {
  const value = Number(paise || 0) / 100;
  return `₹${value.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Formats an integer paise value as an Indian Rupee string, e.g. 10050 -> "₹100.50".
 */
export function formatPaise(paise) {
  const num = Number(paise) || 0;
  const sign = num < 0 ? '-' : '';
  const abs = Math.abs(Math.round(num));
  const rupees = Math.floor(abs / 100);
  const rem = abs % 100;
  return `${sign}₹${rupees}.${String(rem).padStart(2, '0')}`;
}

/**
 * Converts a rupee string/number (max 2 decimal places) to exact integer paise.
 * Returns null when invalid.
 */
export function parseRupeesToPaise(input) {
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input < 0) return null;
    input = String(input);
  }
  if (typeof input !== 'string') return null;

  const trimmed = input.trim();
  if (!trimmed) return null;
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(trimmed);
  if (!match) return null;

  const rupees = Number(match[1]);
  const paisePart = Number((match[2] || '').padEnd(2, '0'));
  const total = rupees * 100 + paisePart;
  return Number.isSafeInteger(total) ? total : null;
}

/**
 * Formats integer paise for a numeric input field (e.g., 1050 -> "10.50").
 */
export function paiseToInput(paise) {
  const abs = Math.max(0, Math.round(Number(paise) || 0));
  const rupees = Math.floor(abs / 100);
  const rem = abs % 100;
  return `${rupees}.${String(rem).padStart(2, '0')}`;
}

/**
 * Parses percentage string (0-100, up to 2 decimal places) into integer basis points (0-10000).
 */
export function parsePercentToBps(input) {
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input < 0) return null;
    input = String(input);
  }
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;
  const match = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(trimmed);
  if (!match) return null;
  const bps = Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0'));
  return bps >= 0 && bps <= 10000 ? bps : null;
}

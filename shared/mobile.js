// Accept Indian national and +91 formats. This checks syntax, not ownership.
export function normalizeMobile(value) {
  if (typeof value !== 'string' || value.length > 24) return null;
  const input = value.trim();
  if (!/^\+?\d+(?:[ -]\d+)*$/.test(input)) return null;
  const digits = input.replace(/[ -]/g, '');
  const match = /^(?:\+?91|0)?([6-9]\d{9})$/.exec(digits);
  return match ? '+91' + match[1] : null;
}

export const mobileError = 'Enter a 10-digit Indian mobile number, with or without +91.';

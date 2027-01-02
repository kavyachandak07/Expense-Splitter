const TWO_DECIMAL_PATTERN = /^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/

function parseScaledInt(raw, label) {
  if (typeof raw !== 'string') {
    return { value: null, error: `${label} must be a number.` }
  }

  const trimmed = raw.trim()
  if (!trimmed) {
    return { value: null, error: `${label} is required.` }
  }

  if (!TWO_DECIMAL_PATTERN.test(trimmed)) {
    return {
      value: null,
      error: `${label} must be a non-negative number with at most 2 decimals.`,
    }
  }

  const [wholePart = '0', fracPart = ''] = trimmed.split('.')
  const whole = Number(wholePart || '0')
  const frac = Number(fracPart.padEnd(2, '0'))
  const scaled = whole * 100 + frac

  if (!Number.isSafeInteger(scaled)) {
    return { value: null, error: `${label} is too large.` }
  }

  return { value: scaled, error: null }
}

export function parseRupeesToPaise(raw) {
  return parseScaledInt(raw, 'Amount')
}

export function parsePercentToBps(raw) {
  return parseScaledInt(raw, 'Percentage')
}

export function formatPaise(paise) {
  const safe = Number.isInteger(paise) ? paise : 0
  const abs = Math.abs(safe)
  const rupees = Math.floor(abs / 100)
  const rem = String(abs % 100).padStart(2, '0')
  const sign = safe < 0 ? '-' : ''
  return `${sign}₹${rupees.toLocaleString('en-IN')}.${rem}`
}

export function formatBps(bps) {
  const safe = Number.isInteger(bps) ? bps : 0
  const abs = Math.abs(safe)
  const whole = Math.floor(abs / 100)
  const rem = String(abs % 100).padStart(2, '0')
  const sign = safe < 0 ? '-' : ''
  return `${sign}${whole}.${rem}%`
}

export function paiseToRupeesInput(paise) {
  if (!Number.isInteger(paise) || paise < 0) return ''
  const rupees = Math.floor(paise / 100)
  const rem = String(paise % 100).padStart(2, '0')
  return `${rupees}.${rem}`
}

export function formatCurrency(amount, currency = 'USD') {
  const numericAmount = Number(amount ?? 0)
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(numericAmount) ? numericAmount : 0)
}

export function formatPaise(paise) {
  const value = Number(paise ?? 0)
  if (!Number.isFinite(value)) return '₹0.00'
  const rounded = Math.round(value)
  const isNegative = rounded < 0
  const abs = Math.abs(rounded)
  const whole = Math.floor(abs / 100)
  const frac = String(abs % 100).padStart(2, '0')
  const formattedWhole = new Intl.NumberFormat('en-IN').format(whole)
  return `${isNegative ? '-' : ''}₹${formattedWhole}.${frac}`
}

export function rupeesToPaise(raw) {
  const cleaned = String(raw ?? '').trim().replace(/,/g, '')
  if (!cleaned) return null
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null
  const [whole, frac = ''] = cleaned.split('.')
  const paise = Number(whole) * 100 + Number(frac.padEnd(2, '0'))
  return Number.isSafeInteger(paise) ? paise : null
}

export function paiseToRupeesInput(paise) {
  const value = Number(paise)
  if (!Number.isSafeInteger(value) || value < 0) return ''
  const whole = Math.floor(value / 100)
  const frac = String(value % 100).padStart(2, '0')
  return `${whole}.${frac}`
}

export function percentToBps(raw) {
  const cleaned = String(raw ?? '').trim()
  if (!cleaned) return null
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null
  const [whole, frac = ''] = cleaned.split('.')
  const bps = Number(whole) * 100 + Number(frac.padEnd(2, '0'))
  if (!Number.isSafeInteger(bps) || bps < 0 || bps > 10000) return null
  return bps
}

export function bpsToPercentString(bps) {
  const value = Number(bps ?? 0)
  if (!Number.isSafeInteger(value)) return '0.00'
  const whole = Math.floor(value / 100)
  const frac = String(Math.abs(value) % 100).padStart(2, '0')
  return `${whole}.${frac}`
}

export function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'ES'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

export function formatDate(value) {
  if (!value) return ''
  const date =
    typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? new Date(`${value}T00:00:00`)
      : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('en-IN', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date)
}

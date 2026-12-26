export function hundredths(value) {
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return null
  const [whole, fraction = ''] = value.split('.')
  const amount = Number(whole + fraction.padEnd(2, '0'))
  return Number.isSafeInteger(amount) ? amount : null
}

export function previewSplit(total, method, entries) {
  if (!total || !entries.length) return null
  if (method === 'equal') {
    const n = entries.length
    return entries.map((_, i) => Math.floor(total / n) + (i < total % n ? 1 : 0))
  }
  if (entries.some(x => !Number.isSafeInteger(x) || x < 0)) return null
  if (entries.reduce((a, b) => a + b, 0) !== (method === 'exact' ? total : 10000)) return null
  if (method === 'exact') return entries

  // Match the database even when multiplying by 10000 exceeds safe integers.
  const products = entries.map(x => BigInt(total) * BigInt(x))
  const shares = products.map(x => Number(x / 10000n))
  const left = total - shares.reduce((a, b) => a + b, 0)
  const order = products.map((x, i) => ({ i, remainder: Number(x % 10000n) }))
  order.sort((a, b) => b.remainder - a.remainder || a.i - b.i)
  for (const { i } of order.slice(0, left)) shares[i]++
  return shares
}

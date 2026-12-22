export function summarizeBalances(rows, userId) {
  let owed = 0n
  let owe = 0n
  const groups = new Map()
  for (const row of rows) {
    const amount = BigInt(row.paise)
    if (!groups.has(row.group_id)) groups.set(row.group_id, new Map())
    groups.get(row.group_id).set(row.user_id, amount)
    // Keep separate groups independent when summing the dashboard totals.
    if (row.user_id === userId) {
      if (amount > 0n) owed += amount
      else owe -= amount
    }
  }
  return { groups, owed, owe }
}

export function rupees(paise) {
  const value = paise < 0n ? -paise : paise
  return '₹' + (value / 100n).toLocaleString('en-IN') + '.' + String(value % 100n).padStart(2, '0')
}

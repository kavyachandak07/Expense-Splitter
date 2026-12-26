const exactLimit = 16

// A zero-sum block of k members needs at most k - 1 payments.
// Maximizing the number of independent blocks minimizes the total.
function partition(members) {
  const size = 1 << members.length
  const sums = Array(size).fill(0n)
  const best = new Uint8Array(size)
  const last = new Uint8Array(size)

  for (let mask = 1; mask < size; mask++) {
    const bit = mask & -mask
    sums[mask] = sums[mask ^ bit] + members[Math.log2(bit)].amount
    // Choose an ordering with the most zero-sum prefixes.
    for (let bits = mask; bits; bits &= bits - 1) {
      const candidate = bits & -bits
      const score = best[mask ^ candidate] + Number(sums[mask] === 0n)
      if (score >= best[mask]) {
        best[mask] = score
        last[mask] = Math.log2(candidate)
      }
    }
  }

  const blocks = []
  let block = []
  for (let mask = size - 1; mask;) {
    const index = last[mask]
    block.push(members[index])
    mask ^= 1 << index
    if (sums[mask] === 0n) {
      blocks.push(block)
      block = []
    }
  }
  return blocks
}

function match(block) {
  const payers = block.filter(m => m.amount < 0n)
  const recipients = block.filter(m => m.amount > 0n)
  const payments = []
  while (payers.length && recipients.length) {
    const payer = payers.at(-1)
    const recipient = recipients.at(-1)
    const amount = -payer.amount < recipient.amount ? -payer.amount : recipient.amount
    payments.push({ from: payer.id, to: recipient.id, amount })
    payer.amount += amount
    recipient.amount -= amount
    if (!payer.amount) payers.pop()
    if (!recipient.amount) recipients.pop()
  }
  return payments
}

export function settle(balances) {
  const members = Array.from(balances, ([id, amount]) => ({ id, amount }))
    .filter(m => m.amount !== 0n)
    .sort((a, b) => a.id.localeCompare(b.id))
  if (members.reduce((sum, m) => sum + m.amount, 0n) !== 0n) {
    throw new Error('Group balances do not sum to zero')
  }
  const exact = members.length <= exactLimit
  const blocks = exact ? partition(members) : [members]
  return { exact, payments: blocks.flatMap(match) }
}

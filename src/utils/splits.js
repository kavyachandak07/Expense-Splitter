// Convert rupee string/number (e.g. "125.50") -> integer paise (12550)
export function toPaise(rupees) {
    const num = Number(rupees)
    if (!Number.isFinite(num)) return 0
    return Math.round(num * 100)
  }
  
  export function formatINR(paise) {
    const sign = paise < 0 ? '-' : ''
    const abs = Math.abs(paise)
    return `${sign}₹${(abs / 100).toFixed(2)}`
  }
  
  /**
   * Calculates per-member integer-paise splits guaranteed to sum to totalPaise.
   * @param {number} totalPaise
   * @param {Array<{id: string, name: string}>} members
   * @param {'equal'|'exact'|'percentage'} splitType
   * @param {Record<string, string|number>} values - map of user_id -> rupees (exact) or % (percentage)
   * @returns {Array<{user_id: string, share_paise: number, percentage: number|null}>}
   */
  export function calculateSplits(totalPaise, members, splitType, values = {}) {
    if (!Number.isInteger(totalPaise) || totalPaise <= 0) {
      throw new Error('Enter a valid amount greater than ₹0.')
    }
    if (!members || members.length === 0) {
      throw new Error('Add at least one member to the group first.')
    }
  
    if (splitType === 'equal') {
        const n = members.length
        const base = Math.floor(totalPaise / n)
        const remainder = totalPaise % n
      
        return members.map((member, index) => ({
          user_id: member.id,
          share_paise: base + (index < remainder ? 1 : 0),
          percentage: null,
        }))
      }
  
    if (splitType === 'exact') {
      const rows = members.map((member) => {
        const raw = values[member.id]
        const paise = raw === '' || raw == null ? 0 : toPaise(raw)
        if (paise < 0) throw new Error('Exact amounts cannot be negative.')
        return {
          user_id: member.id,
          share_paise: paise,
          percentage: null,
        }
      })
      const sum = rows.reduce((acc, row) => acc + row.share_paise, 0)
      if (sum !== totalPaise) {
        throw new Error(
          `Exact amounts add up to ${formatINR(sum)}, but the total is ${formatINR(totalPaise)}.`,
        )
      }
      return rows
    }
  
    if (splitType === 'percentage') {
      const pcts = members.map((member) => {
        const pct = Number(values[member.id] || 0)
        if (!Number.isFinite(pct) || pct < 0) {
          throw new Error('Percentages must be zero or positive numbers.')
        }
        return { member, pct }
      })
      const totalPct = pcts.reduce((acc, item) => acc + item.pct, 0)
      if (Math.abs(totalPct - 100) > 0.01) {
        throw new Error(`Percentages add up to ${totalPct.toFixed(2)}%, but must equal 100%.`)
      }
      const rows = pcts.map(({ member, pct }) => ({
        user_id: member.id,
        share_paise: Math.floor((totalPaise * pct) / 100),
        percentage: pct,
      }))
      const assigned = rows.reduce((acc, row) => acc + row.share_paise, 0)
      if (rows.length > 0) {
        rows[0].share_paise += totalPaise - assigned // absorb rounding remainder
      }
      return rows
    }
  
    throw new Error('Choose Equal, Exact, or Percentage split.')
  }
  
  /**
   * Computes net balance in integer paise per member.
   * Positive = gets back, Negative = owes. Sum is always 0.
   */
  export function computeBalances(members, expenses) {
    const balances = {}
    for (const member of members) {
      balances[member.id] = 0
    }
    for (const expense of expenses) {
      balances[expense.paid_by] = (balances[expense.paid_by] ?? 0) + expense.amount_paise
      for (const split of expense.splits ?? []) {
        balances[split.user_id] = (balances[split.user_id] ?? 0) - split.share_paise
      }
    }
    return balances
  }

  export function applySettlementsToBalances(members, expenseBalancesPaise, settlements = []) {
    const next = {}
    for (const m of members) {
      next[m.id] = expenseBalancesPaise[m.id] ?? 0
    }
  
    for (const s of settlements ?? []) {
      const amt = Number(s.amount_paise ?? 0)
      if (!amt) continue
      next[s.from_user] = (next[s.from_user] ?? 0) + amt
      next[s.to_user] = (next[s.to_user] ?? 0) - amt
    }
  
    return next
  }
  
  export function computeSettlements(members, balancesPaise) {
    const debtors = []
    const creditors = []
  
    for (const m of members) {
      const net = Math.round(balancesPaise[m.id] ?? 0)
      if (net < 0) debtors.push({ userId: m.id, amount: -net })
      if (net > 0) creditors.push({ userId: m.id, amount: net })
    }
  
    debtors.sort((a, b) => b.amount - a.amount)
    creditors.sort((a, b) => b.amount - a.amount)
  
    const transfers = []
    let i = 0
    let j = 0
  
    while (i < debtors.length && j < creditors.length) {
      const d = debtors[i]
      const c = creditors[j]
      const pay = Math.min(d.amount, c.amount)
  
      if (pay > 0) {
        transfers.push({ from: d.userId, to: c.userId, amountPaise: pay })
      }
  
      d.amount -= pay
      c.amount -= pay
      if (d.amount === 0) i++
      if (c.amount === 0) j++
    }
  
    return transfers
  }
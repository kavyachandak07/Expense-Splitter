import { useEffect, useState } from 'react'
import { rupees, summarizeBalances } from './balanceMath'

export function useBalances(supabase, userId, revision = 0) {
  const [data, setData] = useState(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    let pending = false
    async function load() {
      if (pending || document.hidden) return
      pending = true
      try {
        const { data: rows, error } = await supabase.rpc('group_balances')
        if (error) throw error
        if (active) {
          setData(summarizeBalances(rows, userId))
          setFailed(false)
        }
      } catch {
        if (active) setFailed(true)
      } finally {
        pending = false
      }
    }
    load()
    const timer = setInterval(load, 30000)
    window.addEventListener('focus', load)
    document.addEventListener('visibilitychange', load)
    return () => {
      active = false
      clearInterval(timer)
      window.removeEventListener('focus', load)
      document.removeEventListener('visibilitychange', load)
    }
  }, [supabase, userId, revision, attempt])

  return { data: failed ? null : data, failed, retry: () => setAttempt(n => n + 1) }
}

export function BalanceStatus({ balances }) {
  if (balances.failed) return <p role="alert">Balances unavailable.{' '}
    <button className="underline" onClick={balances.retry}>Retry</button>
  </p>
  return balances.data ? null : <p role="status">Loading balances…</p>
}

export function MemberBalance({ amount }) {
  if (amount === undefined) return null
  if (amount === 0n) return <span className="block text-slate-600">Settled up</span>
  return <span className={amount > 0n ? 'block text-emerald-800' : 'block text-amber-900'}>
    {amount > 0n ? 'To receive' : 'To pay'} {rupees(amount)}
  </span>
}

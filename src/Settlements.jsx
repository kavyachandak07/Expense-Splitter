import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { BalanceStatus, useBalances } from './Balances'
import { rupees } from './balanceMath'
import { settle } from './settle'

function Plan({ group, amounts, userId }) {
  const plan = useMemo(() => {
    if (!amounts || amounts.size !== group.group_members.length ||
        group.group_members.some(m => !amounts.has(m.user_id))) return null
    try {
      return settle(amounts)
    } catch {
      return null
    }
  }, [amounts, group])

  if (!plan) return <p role="alert">Group data is out of sync. Refresh the page to try again.</p>
  if (!plan.payments.length) return <p>All settled up. Nobody owes anything in this group.</p>

  const names = new Map()
  for (const member of group.group_members) {
    const name = member.profiles?.display_name
    const duplicate = group.group_members.some(other =>
      other !== member && other.profiles?.display_name === name)
    const suffix = member.user_id.slice(0, 6)
    const label = !name || duplicate ? (name || 'Member') + ' · ' + suffix : name
    names.set(member.user_id, member.user_id === userId ? 'You' : label)
  }

  return <>
    <h2 className="text-lg font-semibold">
      {plan.payments.length} {plan.payments.length === 1 ? 'payment' : 'payments'} to settle up
    </h2>
    <p className="mt-1 text-sm text-stone-600">
      {plan.exact ? 'Minimum number of payments for this group.' :
        'Suggested plan for a large group. Fewer payments may be possible.'}
    </p>
    <ol className="mt-4 divide-y divide-stone-200">
      {plan.payments.map(({ from, to, amount }) =>
        <li key={from + to} className="flex flex-wrap items-center justify-between gap-3 py-4">
          <span className="min-w-0 wrap-anywhere">
            <strong>{names.get(from)}</strong> {from === userId ? 'pay' : 'pays'} <strong>{names.get(to)}</strong>
          </span>
          <strong className="text-lg tabular-nums">{rupees(amount)}</strong>
        </li>)}
    </ol>
    <p className="text-sm text-stone-600">These suggestions don't transfer money or change your balances.</p>
  </>
}

export function Settlements({ supabase, userId }) {
  const balances = useBalances(supabase, userId)
  const [groups, setGroups] = useState(null)
  const [selected, setSelected] = useState('')
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    async function load() {
      setError(false)
      try {
        const result = await supabase.from('groups')
          .select('id, name, group_members(user_id, profiles(display_name))')
          .order('created_at', { ascending: false })
        if (result.error) throw result.error
        if (active) setGroups(result.data)
      } catch {
        if (active) setError(true)
      }
    }
    load()
    return () => { active = false }
  }, [supabase, attempt])

  if (error) return <p role="alert">Couldn't load groups.{' '}
    <button className="underline" onClick={() => setAttempt(n => n + 1)}>Retry</button>
  </p>
  if (!groups) return <p role="status">Loading groups…</p>
  if (!groups.length) return <Link className="underline" to="/groups">Create or join a group first</Link>
  const group = groups.find(g => g.id === selected) ?? groups[0]

  return <section className="max-w-2xl">
    <label className="block font-semibold">Group
      <select className="auth-input bg-white font-normal" value={group.id} onChange={e => setSelected(e.target.value)}>
        {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select>
    </label>
    <div className="mt-5 border-y border-stone-300 py-6">
      <BalanceStatus balances={balances}/>
      {balances.data && <Plan group={group} amounts={balances.data.groups.get(group.id)} userId={userId}/>}
    </div>
  </section>
}

import ConfirmAction from './ConfirmAction'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { BalanceStatus, useBalances } from './Balances'
import { rupees } from './balanceMath'
import { settle } from './settle'

function Plan({ group, amounts, userId, names, record, busy }) {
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

  return <>
    <h2 className="text-lg font-semibold">
      {plan.payments.length} {plan.payments.length === 1 ? 'payment' : 'payments'} to settle up
    </h2>
    <p className="mt-1 text-sm text-muted">
      {plan.exact ? 'Minimum number of payments for this group.' :
        'Suggested plan for a large group. Fewer payments may be possible.'}
    </p>
    <ol className="mt-4 divide-y divide-rule">
      {plan.payments.map(({ from, to, amount }) =>
        <li key={from + to} className="flex flex-wrap items-center justify-between gap-3 py-4">
          <span className="min-w-0 wrap-anywhere">
            <strong>{names.get(from)}</strong> {from === userId ? 'pay' : 'pays'} <strong>{names.get(to)}</strong>
          </span>
          <strong className="text-lg tabular-nums">{rupees(amount)}</strong>
          {from === userId && <ConfirmAction key={String(amount)} label="Record payment" group={group.name}
            title={`Already paid ${names.get(to)} ${rupees(amount)}?`}
            disabled={busy} onConfirm={() => record(to, amount)}>
            This updates the group balances without sending money. You cannot undo it here.
          </ConfirmAction>}
        </li>)}
    </ol>
    <p className="text-sm text-muted">Only record a payment after paying outside the app. This button updates balances without transferring money.</p>
  </>
}

function GroupPayments({ group, supabase, userId }) {
  const [revision, setRevision] = useState(0)
  const [status, setStatus] = useState('')
  const [history, setHistory] = useState(null)
  const [historyError, setHistoryError] = useState(false)
  const balances = useBalances(supabase, userId, revision)
  const amounts = balances.data?.groups.get(group.id)
  const refresh = () => setRevision(n => n + 1)

  const names = new Map()
  const historyName = id => names.get(id) || 'Former member ' + id.slice(0, 6)
  for (const member of group.group_members) {
    const name = member.profiles?.display_name
    const duplicate = group.group_members.some(other =>
      other !== member && other.profiles?.display_name === name)
    const suffix = member.user_id.slice(0, 6)
    const label = !name || duplicate ? (name || 'Member') + ' · ' + suffix : name
    names.set(member.user_id, member.user_id === userId ? 'You' : label)
  }

  useEffect(() => {
    let active = true
    async function load() {
      try {
        const { data, error } = await supabase.from('settlements')
          .select('id, payer_id, recipient_id, amount_paise, created_at')
          .eq('group_id', group.id).order('created_at', { ascending: false })
        if (error) throw error
        if (active) {
          setHistory(data)
          setHistoryError(false)
        }
      } catch {
        if (active) setHistoryError(true)
      }
    }
    load()
    return () => { active = false }
  }, [supabase, group.id, balances.data, revision])

  async function record(to, amount) {
    if (status === 'saving') return
    setStatus('saving')
    try {
      const { error } = await supabase.rpc('record_settlement', {
        target_group: group.id, recipient: to, paid_paise: String(amount),
        expected_payer: String(amounts.get(userId)), expected_recipient: String(amounts.get(to)),
        payment_id: crypto.randomUUID(),
      })
      if (error) throw error
      setStatus('Payment recorded.')
    } catch (error) {
      setStatus(error.message === 'Payment no longer matches balances'
        ? 'Balances changed. Review the updated plan before paying.'
        : 'Could not confirm the payment. Check payment history before retrying.')
    } finally {
      refresh()
    }
  }

  return <>
    <div className="mt-5 border-y border-rule py-6">
      {status && <p role="status" className="mb-3 font-semibold">{status === 'saving' ? 'Recording…' : status}</p>}
      <BalanceStatus balances={balances}/>
      {balances.data && <Plan group={group} amounts={amounts} userId={userId}
        names={names} record={record} busy={status === 'saving'}/>}
    </div>
    <section className="mt-6">
      <h2 className="mb-3 text-lg font-semibold">Payment history</h2>
      {historyError ? <p role="alert">Could not load history. <button onClick={refresh} className="underline">Retry</button></p>
        : !history ? <p>Loading payments…</p>
        : !history.length ? <p>No payments recorded yet.</p>
        : <ol className="divide-y divide-rule">
          {history.map(payment => <li key={payment.id} className="flex flex-wrap justify-between gap-3 py-3">
            <div className="wrap-anywhere">
              {historyName(payment.payer_id)} paid {payment.recipient_id === userId ? 'you' : historyName(payment.recipient_id)}
              <time className="block text-sm text-muted" dateTime={payment.created_at}>
                {new Date(payment.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
              </time>
            </div>
            <strong>{rupees(BigInt(payment.amount_paise))}</strong>
          </li>)}
        </ol>}
    </section>
  </>
}

export function Settlements({ supabase, userId }) {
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
      <select className="auth-input bg-surface font-normal" value={group.id} onChange={e => setSelected(e.target.value)}>
        {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select>
    </label>
    <GroupPayments key={group.id} group={group} supabase={supabase} userId={userId}/>
  </section>
}

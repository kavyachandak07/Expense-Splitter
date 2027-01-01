import ConfirmAction from './ConfirmAction'
import { MemberBalance } from './Balances'
import { useState } from 'react'
import { Users } from 'lucide-react'

const action = 'rounded-md bg-accent px-4 py-2 font-semibold text-paper disabled:opacity-60'

export function JoinGroup({ supabase, refresh }) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  async function join(event) {
    event.preventDefault()
    if (!code.trim() || busy) return
    setBusy(true)
    try {
      const { error } = await supabase.rpc('join_group', { invite_code: code.trim() })
      if (error) throw error
      setCode('')
      setMessage('Group joined. Check your groups below.')
      refresh()
    } catch (error) {
      if (error.message === 'Already a member') setMessage('You already belong to this group.')
      else if (error.code === '22P02' || error.message === 'Invalid or expired code')
        setMessage('Invalid, used or expired code. Ask the owner for a new one.')
      else setMessage('Could not confirm membership. Refresh the page and check your groups.')
    } finally {
      setBusy(false)
    }
  }

  return <form onSubmit={join} className="mb-6 rounded-md border border-rule bg-surface p-5">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <label className="min-w-0 flex-1 font-semibold">Have an invite code?
        <input className="auth-input font-normal" placeholder="Paste your code here" autoComplete="off"
          value={code} disabled={busy} required onChange={e => { setCode(e.target.value); setMessage('') }}/>
      </label>
      <button className={action} disabled={busy || !code.trim()}>{busy ? 'Joining…' : 'Join group'}</button>
    </div>
    {message && <p role="status" className="mt-2 text-sm">{message}</p>}
  </form>
}

export function MemberList({ group, userId, supabase, refresh, balances }) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const owner = group.owner_id === userId
  const members = group.group_members

  async function invite() {
    setBusy(true)
    setCode('')
    setError('')
    try {
      const result = await supabase.rpc('create_group_invite', { target_group: group.id })
      if (result.error) throw result.error
      setCode(result.data)
    } catch {
      setError('Could not create an invite. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  async function remove(id) {
    setBusy(true)
    setError('')
    try {
      const result = await supabase.rpc('remove_group_member', { target_group: group.id, target_user: id })
      if (result.error) throw result.error
      setCode('')
      refresh()
    } catch (err) {
      setError(err.message === 'Outstanding balance' ? 'This member must settle up before leaving the group.'
        : 'Could not remove this member. Refresh and try again.')
    } finally {
      setBusy(false)
    }
  }

  return <li className="py-3">
    <details>
      <summary className="cursor-pointer py-2 wrap-anywhere">
        <Users className="mx-2 inline text-accent" size={18}/>
        <strong>{group.name}</strong> · {members.length} {members.length === 1 ? 'member' : 'members'}
      </summary>
      <ul className="my-3 rounded-md bg-paper px-4 text-sm">
        {members.map(({ user_id: id, profiles }) => {
          const name = profiles?.display_name || 'Member ' + id.slice(0, 6)
          return <li key={id} className="flex items-center justify-between gap-3 py-3">
            <span className="wrap-anywhere">{name}{id === userId && ' (you)'}
              {id === group.owner_id && <strong className="text-accent"> · Owner</strong>}
              <MemberBalance amount={balances?.get(id)}/>
            </span>
            {owner && id !== userId && <ConfirmAction danger label="Remove" group={group.name}
              title={`Remove ${name}?`} disabled={busy} onConfirm={() => remove(id)}>
              They will lose access to this group. Past expenses and payments will stay in the history.
              They can rejoin with a new invite code.
            </ConfirmAction>}
          </li>
        })}
      </ul>
      {owner && <>
        <p className="mb-2 text-sm">Each code works once for 24 hours. A new code replaces the previous one.</p>
        <button className={action} disabled={busy} onClick={invite}>Generate invite code</button>
        {code && <label className="mt-3 block text-sm">Copy and share privately
          <input className="auth-input font-mono" readOnly value={code} onFocus={e => e.target.select()}/>
        </label>}
      </>}
      {error && <p role="alert" className="mt-2 text-danger">{error}</p>}
    </details>
  </li>
}

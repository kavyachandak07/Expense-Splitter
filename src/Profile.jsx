import ConfirmAction from './ConfirmAction'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'

export function useProfile(supabase, userId) {
  const [name, setName] = useState('')
  const [status, setStatus] = useState('loading')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    async function load() {
      setStatus('loading')
      try {
        const { data, error } = await supabase.from('profiles')
          .select('display_name').eq('id', userId).single()
        if (error) throw error
        if (active) {
          setName(data.display_name ?? '')
          setStatus('ready')
        }
      } catch {
        if (active) setStatus('error')
      }
    }
    load()
    return () => { active = false }
  }, [supabase, userId, attempt])

  async function save(displayName) {
    const { data, error } = await supabase.from('profiles')
      .update({ display_name: displayName }).eq('id', userId)
      .select('display_name').single()
    if (error) throw error
    setName(data.display_name)
  }

  return { name, status, save, retry: () => setAttempt(value => value + 1) }
}

function DeleteAccount({ supabase, user, saving }) {
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function remove() {
    if (busy || saving || typed !== 'DELETE') return
    setBusy(true)
    setError('')
    try {
      const { error } = await supabase.rpc('delete_my_account', { expected_user: user.id })
      if (error) throw error
    } catch (err) {
      setError(err.message === 'Outstanding balance'
        ? 'Settle all amounts you owe or are owed in each group first.'
        : err.message === 'Recent sign-in required'
          ? 'Sign out and log in again, then delete your account within 10 minutes.'
          : 'Could not confirm deletion. Check your account before trying again.')
      setBusy(false)
      return
    }
    try {
      await supabase.auth.signOut({ scope: 'local' })
    } finally {
      window.location.replace('/login')
    }
  }

  return <details className="mt-7 border-t border-rule pt-5">
    <summary className="cursor-pointer font-semibold text-danger">Delete account</summary>
    <p className="my-3 text-sm text-muted">
      This permanently deletes your login and display name. Shared bills and payments remain
      in group history. The longest-standing remaining member takes over any group you own.
      Groups with no remaining members become inaccessible.
    </p>
    <label className="block text-sm">Type <strong>DELETE</strong> to continue
      <input className="auth-input mb-4" autoComplete="off" disabled={busy}
        value={typed} onChange={event => setTyped(event.target.value)}/>
    </label>
    <ConfirmAction danger label="Delete my account" title="Permanently delete this account?"
      group={user.email} disabled={typed !== 'DELETE' || busy || saving} onConfirm={remove}>
      You will lose access to all groups and be signed out. This cannot be undone.
    </ConfirmAction>
    {busy && <p role="status">Deleting account...</p>}
    {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
  </details>
}

export function Profile({ profile, user, supabase }) {
  const [draft, setDraft] = useState(null)
  const [result, setResult] = useState('')
  const value = draft ?? profile.name
  const busy = result === 'saving'

  async function submit(event) {
    event.preventDefault()
    if (busy || !value.trim()) return
    setResult('saving')
    try {
      await profile.save(value.trim())
      setDraft(null)
      setResult('saved')
    } catch {
      setResult('error')
    }
  }

  return <section className="mx-auto max-w-lg rounded-md border border-rule bg-surface p-6 sm:p-8">
    <h1 className="text-2xl font-bold">Edit profile</h1>
    <p className="mb-6 mt-1 text-sm text-muted wrap-anywhere">{user.email}</p>
    {profile.status === 'loading' && <p role="status">Loading profile…</p>}
    {profile.status === 'error' && <p role="alert">Couldn’t load your profile.{' '}
      <button className="underline" onClick={profile.retry}>Try again</button>
    </p>}
    {profile.status === 'ready' && <form onSubmit={submit} className="grid gap-4">
      <label className="font-semibold">Display name
        <input className="auth-input font-normal" autoComplete="name" required maxLength={80}
          value={value} disabled={busy} onChange={event => {
            setDraft(event.target.value)
            setResult('')
          }}/>
      </label>
      <p className="text-sm text-muted">People in your groups can see this name.</p>
      <button className="rounded-md bg-accent p-3 font-semibold text-paper hover:bg-accent-hover disabled:opacity-50"
        disabled={busy || !value.trim() || value.trim() === profile.name}>
        {busy ? 'Saving…' : 'Save changes'}
      </button>
      {result === 'saved' && <p role="status" className="text-accent">Profile saved.</p>}
      {result === 'error' && <p role="alert" className="text-danger">Couldn’t save your name. Please try again.</p>}
    </form>}
    {profile.status === 'ready' && <DeleteAccount supabase={supabase} user={user} saving={busy}/>}
    <Link className="mt-6 inline-block text-sm font-semibold text-accent underline" to="/">Back to dashboard</Link>
  </section>
}

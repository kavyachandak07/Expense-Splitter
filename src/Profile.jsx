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

export function Profile({ profile, email }) {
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

  return <section className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
    <h1 className="text-2xl font-bold">Edit profile</h1>
    <p className="mb-6 mt-1 text-sm text-slate-600 wrap-anywhere">{email}</p>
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
      <p className="text-sm text-slate-600">People in your groups can see this name.</p>
      <button className="rounded-xl bg-emerald-800 p-3 font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
        disabled={busy || !value.trim() || value.trim() === profile.name}>
        {busy ? 'Saving…' : 'Save changes'}
      </button>
      {result === 'saved' && <p role="status" className="text-emerald-800">Profile saved.</p>}
      {result === 'error' && <p role="alert" className="text-red-800">Couldn’t save your name. Please try again.</p>}
    </form>}
    <Link className="mt-6 inline-block text-sm font-semibold text-emerald-800 underline" to="/">Back to dashboard</Link>
  </section>
}

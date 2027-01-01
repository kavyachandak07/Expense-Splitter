import ThemeToggle from './ThemeToggle'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { ChevronDown, LogOut } from 'lucide-react'
import Campus from './Campus'

export function AuthPage({ client, signup = false }) {
  const { state } = useLocation()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const action = signup ? 'Create account' : 'Log in'

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const fields = new FormData(form)
    const email = fields.get('email').trim()
    const password = fields.get('password')
    setBusy(true)
    setError('')
    try {
      const result = signup
        ? await client.signUp({
            email, password,
            options: { emailRedirectTo: window.location.origin + '/' },
          })
        : await client.signInWithPassword({ email, password })
      if (result.error) {
        setError(result.error.message)
      } else if (signup && !result.data.session) {
        form.reset()
        setSent(true)
      }
    } catch {
      setError('Could not reach Supabase. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  return <main className="wrap grid min-h-dvh place-items-center py-6">
    <section className="auth-layout">
      <div className="auth-campus">
        <div className="brand">Expense Splitter
          <p className="edition">IITR Hostel Edition</p>
        </div>
        <Campus/>
      </div>
      <div className="auth-form">
        <div className="mb-5 flex items-center justify-between gap-2">
          <h1>{sent ? 'Check your email' : action}</h1>
          <ThemeToggle/>
        </div>
        {sent ? <p role="status">Follow the confirmation link in your email to finish signing up. Already registered? Log in below.</p> :
          <form onSubmit={submit} className="grid gap-5">
            <label>Email address
              <input className="auth-input" type="email" name="email" autoComplete="email" required/>
            </label>
            <label>Password
              <input className="auth-input" type="password" name="password" required
                autoComplete={signup ? 'new-password' : 'current-password'}/>
            </label>
            {error && <p className="text-sm text-danger" role="alert">{error}</p>}
            <button disabled={busy} className="cursor-pointer rounded-md bg-accent p-3 font-semibold text-paper hover:bg-accent-hover disabled:opacity-60">
              {busy ? 'Please wait…' : action}
            </button>
          </form>}
        <p className="mt-6 text-center text-sm">
          {!sent && (signup ? 'Already registered? ' : 'New here? ')}
          <Link className="font-semibold text-accent underline" state={state} to={signup ? '/login' : '/signup'}>
            {signup ? 'Log in' : 'Create account'}
          </Link>
        </p>
      </div>
    </section>
  </main>
}

export function AccountMenu({ client, email, name }) {
  const menu = useRef(null)
  const trigger = useRef(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!open) return
    function closeOutside(event) {
      if (!menu.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [open])

  async function logout() {
    setBusy(true)
    setFailed(false)
    try {
      const { error } = await client.signOut({ scope: 'local' })
      if (error) setFailed(true)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return <div ref={menu} className="relative"
    onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
    }}
    onKeyDown={event => {
      if (event.key === 'Escape') {
        setOpen(false)
        trigger.current.focus()
      }
    }}>
    <button ref={trigger} type="button" aria-label="Account" aria-expanded={open}
      onClick={() => setOpen(!open)}
      className="flex cursor-pointer items-center gap-1 rounded-full p-1 hover:bg-sand">
      <span className="grid size-10 place-items-center rounded-full bg-accent font-bold text-paper">
        {Array.from(name || email || '?')[0].toUpperCase()}
      </span>
      <ChevronDown size={16} className={open ? 'rotate-180' : ''}/>
    </button>
    {open && <div className="absolute right-0 z-20 mt-2 w-72 max-w-[92vw] rounded-md border border-rule bg-surface p-4 text-sm shadow-lg">
      <p className="text-xs text-muted">Signed in as</p>
      {name && <p className="font-bold wrap-anywhere">{name}</p>}
      <p className="mt-1 mb-3 font-semibold wrap-anywhere">{email || 'Email unavailable'}</p>
      <Link to="/profile" onClick={() => setOpen(false)}
        className="mb-2 block rounded-md p-3 font-semibold text-accent hover:bg-sand">
        Edit profile
      </Link>
      <button onClick={logout} disabled={busy}
        className="flex w-full cursor-pointer items-center gap-2 rounded-md bg-sand p-3 font-semibold hover:bg-paper">
        <LogOut size={18}/>{busy ? 'Logging out…' : 'Log out'}
      </button>
      {failed && <p role="alert" className="mt-2 text-danger">Logout failed. Try again.</p>}
    </div>}
  </div>
}

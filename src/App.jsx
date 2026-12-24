import { useEffect, useState } from 'react'
import { supabase } from './supabaseClient'
import GroupLedger from './components/GroupLedger'

const SESSION_KEY = 'iitr-expense-splitter-user'

const features = [
  {
    title: 'Rooms & mess tables',
    copy: 'Keep the wing’s Maggi runs, prints, and mess extras in one place.',
  },
  {
    title: 'Trips & club spends',
    copy: 'Split a cab to the station or a fest budget without a spreadsheet.',
  },
  {
    title: 'A fair settle-up',
    copy: 'Equal, exact, or percentage splits, then the fewest payments to close it.',
  },
]

function readSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed?.id || !parsed?.name || !parsed?.email) return null
    return { id: parsed.id, name: parsed.name, email: parsed.email }
  } catch {
    return null
  }
}

function persistSession(user) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(user))
}

function clearSession() {
  localStorage.removeItem(SESSION_KEY)
}

function getGroupIdFromHash() {
  const match = window.location.hash.match(/^#group=(.+)$/)
  return match ? decodeURIComponent(match[1]) : null
}

function needsSetup() {
  const url = import.meta.env.VITE_SUPABASE_URL ?? ''
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY ?? ''
  return !url || !key || url.includes('your-project') || key.includes('your-anon-key')
}

function friendlyError(error) {
  const message = error?.message ?? ''
  if (error?.code === '23505' || /duplicate key|already registered/i.test(message)) {
    return 'An account with that email already exists. Log in instead.'
  }
  if (/invalid login credentials/i.test(message)) {
    return 'Incorrect email or password. Try again or sign up.'
  }
  if (
    error?.code === '42P01' ||
    error?.code === 'PGRST205' ||
    /schema cache|does not exist|could not find the table/i.test(message)
  ) {
    return 'Those tables are not in Supabase yet. Run supabase/schema.sql in the SQL editor, then try again.'
  }
  if (/invalid api key|jwt/i.test(message)) {
    return 'Supabase rejected the anon key. Update VITE_SUPABASE_ANON_KEY in .env and restart the dev server.'
  }
  if (/failed to fetch|network/i.test(message)) {
    return 'Could not reach Supabase. Check VITE_SUPABASE_URL in .env and restart the dev server.'
  }
  return message || 'Something went wrong. Try again.'
}

function initials(name) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}

function formatDate(value) {
  if (!value) return ''
  return new Date(value).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

async function ensureUserProfile(authUser, fallbackName = '') {
  const email = authUser.email.toLowerCase()
  const name =
    fallbackName.trim() ||
    authUser.user_metadata?.full_name ||
    authUser.user_metadata?.name ||
    email.split('@')[0]

  const { data, error } = await supabase
    .from('users')
    .upsert({ id: authUser.id, name, email }, { onConflict: 'id' })
    .select('id, name, email')
    .single()

  if (error) throw error
  return data
}

async function fetchGroupsForUser(userId) {
  if (needsSetup()) {
    throw new Error('Add your Supabase keys in .env and restart the dev server to load groups.')
  }

  const { data: memberships, error: membershipError } = await supabase
    .from('group_members')
    .select('group_id')
    .eq('user_id', userId)

  if (membershipError) throw membershipError

  const ids = (memberships ?? []).map((row) => row.group_id)
  if (ids.length === 0) return []

  const { data, error } = await supabase
    .from('groups')
    .select('id, name, created_at, created_by, group_members(user_id)')
    .in('id', ids)
    .order('created_at', { ascending: false })

  if (error) throw error
  return data ?? []
}

export default function App() {
  const [user, setUser] = useState(readSession)

  useEffect(() => {
    if (needsSetup()) return undefined
    let cancelled = false

    // Handles both existing sessions AND Google OAuth redirect callbacks
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (cancelled || !session?.user) return
      try {
        const profile = await ensureUserProfile(session.user)
        if (!cancelled) {
          persistSession(profile)
          setUser(profile)
        }
      } catch (err) {
        console.error(err)
      }
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (cancelled) return
      if (event === 'SIGNED_OUT') {
        clearSession()
        setUser(null)
      } else if (session?.user) {
        try {
          const profile = await ensureUserProfile(session.user)
          if (!cancelled) {
            persistSession(profile)
            setUser(profile)
          }
        } catch (err) {
          console.error(err)
        }
      }
    })

    return () => {
      cancelled = true
      subscription.unsubscribe()
    }
  }, [])

  function handleAuth(nextUser) {
    persistSession(nextUser)
    setUser(nextUser)
  }

  async function handleSignOut() {
    await supabase.auth.signOut()
    clearSession()
    window.location.hash = ''
    setUser(null)
  }

  if (user) {
    return <Dashboard user={user} onSignOut={handleSignOut} />
  }

  return <Landing onAuth={handleAuth} />
}

function Landing({ onAuth }) {
  return (
    <div className="landing-bg min-h-svh">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-maroon text-sm font-semibold text-paper">
            ₹
          </span>
          <div>
            <p className="text-[11px] font-semibold tracking-[0.2em] text-maroon uppercase">
              IIT Roorkee
            </p>
            <p className="font-display text-lg leading-none">Expense Splitter</p>
          </div>
        </div>
        <p className="hidden text-sm text-ink-soft sm:block">Hostel bills, without the awkward maths</p>
      </header>

      <main className="mx-auto grid max-w-6xl items-center gap-12 px-5 pt-6 pb-16 sm:px-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)] lg:pt-10">
        <section>
          <p className="text-xs font-semibold tracking-[0.22em] text-brass uppercase">
            For rooms, mess tables, trips, and clubs
          </p>
          <h1 className="font-display mt-4 max-w-xl text-5xl leading-[1.05] font-medium tracking-tight text-ink sm:text-6xl">
            Split the hostel bill. Keep the friendship.
          </h1>
          <p className="mt-5 max-w-lg text-lg leading-relaxed text-ink-soft">
            A shared ledger for IITR life. Create a group, log who paid for the
            cab or the midnight Maggi, and settle up with as few payments as possible.
          </p>

          <ul className="mt-8 grid gap-3 sm:grid-cols-3">
            {features.map((feature) => (
              <li key={feature.title} className="rounded-2xl border border-line bg-card/80 px-4 py-4">
                <p className="text-sm font-semibold">{feature.title}</p>
                <p className="mt-1.5 text-sm leading-snug text-ink-soft">{feature.copy}</p>
              </li>
            ))}
          </ul>

          <Receipt />
        </section>

        <AuthCard onAuth={onAuth} />
      </main>
    </div>
  )
}

function Receipt() {
  const lines = [
    ['Maggi night', '₹180'],
    ['Cab to station', '₹640'],
    ['Printouts', '₹45'],
  ]

  return (
    <figure className="mt-10 max-w-sm -rotate-1 rounded-2xl border border-line bg-card px-5 py-4 shadow-[0_24px_50px_-28px_rgba(70,32,20,0.55)]">
      <figcaption className="flex items-center justify-between text-[11px] font-semibold tracking-[0.16em] text-ink-soft uppercase">
        <span>Room 214 · tonight</span>
        <span className="text-brass">Open</span>
      </figcaption>
      <div className="my-3 border-t border-dashed border-line" />
      <ul className="space-y-2 text-sm">
        {lines.map(([label, amount]) => (
          <li key={label} className="flex justify-between">
            <span>{label}</span>
            <span className="font-medium tabular-nums">{amount}</span>
          </li>
        ))}
      </ul>
      <div className="my-3 border-t border-dashed border-line" />
      <p className="flex justify-between text-sm">
        <span className="text-ink-soft">You owe Priya</span>
        <span className="font-semibold text-maroon tabular-nums">₹205</span>
      </p>
    </figure>
  )
}

function AuthCard({ onAuth }) {
  const [mode, setMode] = useState('signup')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [pending, setPending] = useState(false)
  const setupRequired = needsSetup()

  function switchMode(next) {
    setMode(next)
    setFieldErrors({})
    setFormError('')
  }

  async function handleGoogleSignIn() {
    setFormError('')
    if (setupRequired) {
      setFormError('Add your Supabase URL and anon key in .env first.')
      return
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    })
    if (error) setFormError(friendlyError(error))
  }

  async function handleSubmit(event) {
    event.preventDefault()
    const nextName = name.trim()
    const nextEmail = email.trim().toLowerCase()
    const errors = {}

    if (mode === 'signup' && nextName.length < 2) {
      errors.name = 'Enter the name your group will see.'
    }
    if (!validEmail(nextEmail)) {
      errors.email = 'Enter a valid email address.'
    }
    if (password.length < 6) {
      errors.password = 'Password must be at least 6 characters.'
    }

    setFieldErrors(errors)
    setFormError('')
    if (Object.keys(errors).length > 0) return

    if (setupRequired) {
      setFormError(
        'Add your Supabase URL and anon key in .env, run supabase/schema.sql, then restart the dev server.',
      )
      return
    }

    setPending(true)
    try {
      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email: nextEmail,
          password,
          options: { data: { name: nextName } },
        })
        if (error) throw error
        if (data?.user?.identities?.length === 0) {
          setFormError('An account with that email already exists. Log in instead.')
          return
        }
        const profile = await ensureUserProfile(data.user, nextName)
        onAuth(profile)
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: nextEmail,
          password,
        })
        if (error) throw error
        const profile = await ensureUserProfile(data.user)
        onAuth(profile)
      }
    } catch (error) {
      setFormError(friendlyError(error))
    } finally {
      setPending(false)
    }
  }

  return (
    <section className="rounded-3xl border border-line bg-card p-6 shadow-[0_30px_70px_-36px_rgba(60,28,18,0.55)] sm:p-8">
      <p className="text-xs font-semibold tracking-[0.18em] text-maroon uppercase">Your ledger</p>
      <h2 className="font-display mt-2 text-3xl font-medium">
        {mode === 'signup' ? 'Create an account' : 'Log in'}
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-ink-soft">
        {mode === 'signup'
          ? 'Sign up with any email or continue with Google to enter your group dashboard.'
          : 'Log in with your email and password or Google.'}
      </p>

      <div className="mt-5 grid grid-cols-2 rounded-full bg-sand p-1 text-sm font-medium" role="tablist">
        {[
          ['signup', 'Sign up'],
          ['login', 'Log in'],
        ].map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={mode === value}
            onClick={() => switchMode(value)}
            className={`rounded-full px-3 py-2 transition ${
              mode === value ? 'bg-card text-ink shadow-sm' : 'text-ink-soft hover:text-ink'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={handleGoogleSignIn}
        className="mt-4 flex w-full items-center justify-center gap-2.5 rounded-xl border border-line bg-paper px-4 py-3 text-sm font-semibold text-ink transition hover:bg-sand"
      >
        <span>Continue with Google (Gmail)</span>
      </button>

      <div className="my-4 flex items-center gap-3 text-xs text-ink-soft uppercase">
        <span className="h-px flex-1 bg-line" />
        <span>or with email</span>
        <span className="h-px flex-1 bg-line" />
      </div>

      <form className="space-y-4" onSubmit={handleSubmit} noValidate>
        {mode === 'signup' && (
          <label className="block">
            <span className="text-sm font-medium">Name</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="name"
              placeholder="Aarav Sharma"
              aria-invalid={Boolean(fieldErrors.name)}
              className="mt-1.5 w-full rounded-xl border border-line bg-paper px-3.5 py-3 text-base outline-none focus:border-maroon"
            />
            {fieldErrors.name && <span className="mt-1.5 block text-sm text-maroon">{fieldErrors.name}</span>}
          </label>
        )}

        <label className="block">
          <span className="text-sm font-medium">Email</span>
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            placeholder="you@gmail.com"
            aria-invalid={Boolean(fieldErrors.email)}
            className="mt-1.5 w-full rounded-xl border border-line bg-paper px-3.5 py-3 text-base outline-none focus:border-maroon"
          />
          {fieldErrors.email && <span className="mt-1.5 block text-sm text-maroon">{fieldErrors.email}</span>}
        </label>

        <label className="block">
          <span className="text-sm font-medium">Password</span>
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            placeholder="At least 6 characters"
            aria-invalid={Boolean(fieldErrors.password)}
            className="mt-1.5 w-full rounded-xl border border-line bg-paper px-3.5 py-3 text-base outline-none focus:border-maroon"
          />
          {fieldErrors.password && (
            <span className="mt-1.5 block text-sm text-maroon">{fieldErrors.password}</span>
          )}
        </label>

        {formError && (
          <p role="alert" className="rounded-xl bg-[#f8ece8] px-3.5 py-3 text-sm text-maroon-deep">
            {formError}
          </p>
        )}

        <button
          type="submit"
          disabled={pending}
          className="w-full rounded-xl bg-maroon px-4 py-3 text-sm font-semibold text-paper transition hover:bg-maroon-deep disabled:cursor-wait disabled:opacity-70"
        >
          {pending ? 'Please wait…' : mode === 'signup' ? 'Sign up' : 'Log in'}
        </button>
      </form>
    </section>
  )
}

function Dashboard({ user, onSignOut }) {
  const [groups, setGroups] = useState([])
  const [groupName, setGroupName] = useState('')
  const [loading, setLoading] = useState(true)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [nameError, setNameError] = useState('')
  const [selectedGroup, setSelectedGroup] = useState(null)
  const [hashGroupId, setHashGroupId] = useState(getGroupIdFromHash)

  function openGroup(group) {
    setHashGroupId(String(group.id))
    setSelectedGroup(group)
    window.location.hash = `group=${encodeURIComponent(group.id)}`
  }

  function closeGroup() {
    setHashGroupId(null)
    setSelectedGroup(null)
    window.location.hash = ''
  }

  useEffect(() => {
    let cancelled = false

    async function run() {
      setLoading(true)
      setError('')
      try {
        const nextGroups = await fetchGroupsForUser(user.id)
        if (!cancelled) setGroups(nextGroups)
      } catch (loadError) {
        if (!cancelled) setError(friendlyError(loadError))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    run()
    return () => {
      cancelled = true
    }
  }, [user.id])

  // Restore open group from URL hash on reload and handle browser Back/Forward
  useEffect(() => {
    function syncFromHash() {
      const id = getGroupIdFromHash()
      setHashGroupId(id)
      if (!id) {
        setSelectedGroup(null)
        return
      }
      const found = groups.find((g) => String(g.id) === id)
      if (found) setSelectedGroup(found)
    }

    syncFromHash()
    window.addEventListener('hashchange', syncFromHash)
    return () => window.removeEventListener('hashchange', syncFromHash)
  }, [groups])

  async function handleCreate(event) {
    event.preventDefault()
    const name = groupName.trim()
    if (name.length < 2) {
      setNameError('Give the group a name, like “Cautley wing” or “Rishikesh trip”.')
      return
    }
    setNameError('')
    setError('')

    if (needsSetup()) {
      setError('Add your Supabase URL and anon key in .env, then restart the dev server.')
      return
    }

    setPending(true)
    try {
      const { data: group, error: groupError } = await supabase
        .from('groups')
        .insert({ name, created_by: user.id })
        .select('id, name, created_at, created_by')
        .single()

      if (groupError) throw groupError

      const { error: memberError } = await supabase.from('group_members').insert({
        group_id: group.id,
        user_id: user.id,
      })

      if (memberError) throw memberError

      setGroupName('')
      setGroups(await fetchGroupsForUser(user.id))
    } catch (createError) {
      setError(friendlyError(createError))
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="min-h-svh bg-paper">
      <header className="border-b border-line bg-card/80">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <button
            type="button"
            onClick={closeGroup}
            className="flex cursor-pointer items-center gap-3 text-left transition hover:opacity-80"
          >
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-maroon text-sm font-semibold text-paper">
              ₹
            </span>
            <div>
              <p className="text-[11px] font-semibold tracking-[0.18em] text-maroon uppercase">IITR</p>
              <p className="font-display text-lg leading-none">Expense Splitter</p>
            </div>
          </button>
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-sand text-sm font-semibold text-maroon-deep">
              {initials(user.name)}
            </span>
            <div className="hidden min-w-0 sm:block">
              <p className="truncate text-sm font-semibold">{user.name}</p>
              <p className="truncate text-xs text-ink-soft">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="rounded-full border border-line px-3 py-2 text-sm font-medium hover:bg-sand"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      {selectedGroup ? (
        <GroupLedger
          group={selectedGroup}
          currentUser={user}
          onBack={closeGroup}
          friendlyError={friendlyError}
        />
      ) : hashGroupId && loading ? (
        <main className="mx-auto max-w-6xl px-5 py-12 sm:px-8">
          <p className="text-sm text-ink-soft">Loading ledger…</p>
        </main>
      ) : (
        <main className="mx-auto grid max-w-6xl gap-8 px-5 py-8 sm:px-8 lg:grid-cols-[minmax(280px,340px)_minmax(0,1fr)] lg:items-start">
          <section className="rounded-3xl border border-line bg-card p-6 lg:sticky lg:top-6">
            <h1 className="font-display text-3xl font-medium">New group</h1>
            <p className="mt-2 text-sm leading-relaxed text-ink-soft">
              Start a ledger for your room, a mess table, a trip, or a club event. You are added as the first member.
            </p>
            <form className="mt-5 space-y-3" onSubmit={handleCreate}>
              <label className="block">
                <span className="text-sm font-medium">Group name</span>
                <input
                  value={groupName}
                  onChange={(event) => setGroupName(event.target.value)}
                  placeholder="Cautley wing, Rishikesh trip…"
                  aria-invalid={Boolean(nameError)}
                  className="mt-1.5 w-full rounded-xl border border-line bg-paper px-3.5 py-3 text-base outline-none focus:border-maroon"
                />
                {nameError && <span className="mt-1.5 block text-sm text-maroon">{nameError}</span>}
              </label>
              <button
                type="submit"
                disabled={pending}
                className="w-full rounded-xl bg-maroon px-4 py-3 text-sm font-semibold text-paper transition hover:bg-maroon-deep disabled:cursor-wait disabled:opacity-70"
              >
                {pending ? 'Creating…' : 'Create group'}
              </button>
            </form>
          </section>

          <section>
            <div className="flex items-end justify-between gap-3">
              <div>
                <h2 className="font-display text-3xl font-medium">Your groups</h2>
                <p className="mt-1 text-sm text-ink-soft">Groups you belong to, newest first.</p>
              </div>
            </div>

            {error && (
              <p role="alert" className="mt-5 rounded-2xl bg-[#f8ece8] px-4 py-3 text-sm text-maroon-deep">
                {error}
              </p>
            )}

            {loading ? (
              <p className="mt-6 text-sm text-ink-soft">Loading your groups…</p>
            ) : groups.length === 0 && !error ? (
              <div className="mt-6 rounded-3xl border border-dashed border-line bg-card px-6 py-10 text-center">
                <p className="font-display text-2xl">No groups yet</p>
                <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-ink-soft">
                  Create one for your wing, a weekend trip, or the people you share a mess table with.
                </p>
              </div>
            ) : (
              <ul className="mt-6 space-y-3">
                {groups.map((group) => {
                  const count = group.group_members?.length ?? 1
                  const yours = group.created_by === user.id
                  return (
                    <li key={group.id}>
                      <button
                        type="button"
                        onClick={() => openGroup(group)}
                        className="w-full rounded-2xl border border-line bg-card px-5 py-4 text-left transition hover:border-maroon"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <h3 className="font-display text-2xl leading-tight">{group.name}</h3>
                          <span className="shrink-0 rounded-full bg-sand px-2.5 py-1 text-xs font-medium text-ink-soft">
                            {count} {count === 1 ? 'member' : 'members'}
                          </span>
                        </div>
                        <p className="mt-2 text-sm text-ink-soft">
                          {yours ? 'You created this' : 'Shared with you'}
                          {group.created_at ? ` · ${formatDate(group.created_at)}` : ''} · Open ledger →
                        </p>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </main>
      )}
    </div>
  )
}
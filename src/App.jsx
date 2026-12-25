import { useEffect, useState } from 'react'
import { supabase } from './supabaseClient'
import GroupLedger from './components/GroupLedger'

const SESSION_KEY = 'iitr-settle-up-user'

const features = [
  {
    tag: 'Rooms & mess',
    title: 'Shared wing ledgers',
    copy: 'Keep Maggi runs, printouts, and mess extras organized in one place.',
  },
  {
    tag: 'Trips & clubs',
    title: 'Zero-spreadsheet splits',
    copy: 'Log station cabs or fest budgets without manual reconciliation.',
  },
  {
    tag: 'Min hops',
    title: 'Clean settle-up',
    copy: 'Equal, exact, or percentage splits with simplified transfers.',
  },
]

const sampleReceipts = [
  {
    header: 'Room 214 · tonight',
    status: 'Open tab',
    lines: [
      ['Maggi night', '₹180'],
      ['Cab to station', '₹640'],
      ['Printouts', '₹45'],
    ],
    summaryLabel: 'You owe Priya',
    summaryValue: '₹205',
  },
  {
    header: 'Rishikesh cab · 11pm',
    status: 'Simplified',
    lines: [
      ['Tempo traveller', '₹2,400'],
      ['Toll + parking', '₹320'],
      ['Chai stop', '₹160'],
    ],
    summaryLabel: '2 transfers left',
    summaryValue: '₹720',
  },
  {
    header: 'Mess extras · wing',
    status: 'All square',
    lines: [
      ['Paneer bowl', '₹240'],
      ['Cold coffee x4', '₹200'],
    ],
    summaryLabel: 'Net balance',
    summaryValue: '₹0.00',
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

function BrandMark() {
  return (
    <span className="flex items-center gap-3">
      <span className="grid h-9 w-9 place-items-center rounded-xl border border-white/15 bg-[#382451] text-sm font-bold text-[#C8F169]">
        ₹
      </span>
      <span className="leading-tight">
        
        <span className="block text-lg font-semibold tracking-tight text-[#F6F1FC]">
          Settle Up
        </span>
      </span>
    </span>
  )
}

export default function App() {
  const [user, setUser] = useState(readSession)

  useEffect(() => {
    if (needsSetup()) return undefined
    let cancelled = false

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
    <div className="landing-bg min-h-svh text-[#F6F1FC]">
      <header className="border-b border-white/10 bg-[#100B1D]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4 sm:px-8">
          <BrandMark />
          <span className="hidden rounded-full border border-white/10 bg-[#241638] px-3 py-1 text-xs font-medium text-[#B5A8C7] sm:inline-block">
            IITR edition
          </span>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl items-center gap-12 px-5 pt-8 pb-16 sm:px-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(340px,0.85fr)] lg:pt-14">
        <section>
          <p className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#241638] px-3.5 py-1 text-xs font-medium text-[#B5A8C7]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#C8F169]" />
            Rooms, mess tables, trips, and clubs
          </p>
          <h1 className="mt-4 max-w-xl text-4xl font-semibold leading-[1.1] tracking-tight text-[#F6F1FC] sm:text-5xl">
            Split shared bills <span className="text-[#C8F169]">without friction.</span>
          </h1>
          <p className="mt-4 max-w-lg text-base leading-relaxed text-[#B5A8C7]">
            A calm ledger for hostel and campus life. Create a group, log who paid for
            cabs or late-night food, and settle up in the fewest transfers.
          </p>

          <ul className="mt-8 grid gap-3.5 sm:grid-cols-3">
            {features.map((feature) => (
              <li key={feature.title} className="fintech-card p-4">
                <span className="inline-block rounded-md bg-[#382451] px-2 py-0.5 text-[11px] font-medium text-[#C8F169]">
                  {feature.tag}
                </span>
                <p className="mt-3 text-sm font-semibold text-[#F6F1FC]">{feature.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-[#B5A8C7]">{feature.copy}</p>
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
  const [index, setIndex] = useState(0)
  const current = sampleReceipts[index]

  return (
    <figure className="mt-8 max-w-sm">
      <button
        type="button"
        onClick={() => setIndex((prev) => (prev + 1) % sampleReceipts.length)}
        className="fintech-card w-full p-5 text-left cursor-pointer"
        title="Click to cycle sample bills"
      >
        <div className="flex items-center justify-between text-xs font-medium text-[#B5A8C7]">
          <span>{current.header}</span>
          <span className="rounded-full border border-white/10 bg-[#382451] px-2.5 py-0.5 text-[11px] font-medium text-[#C8F169]">
            {current.status}
          </span>
        </div>
        <div className="my-3.5 border-t border-white/10" />
        <ul className="space-y-2 text-sm text-[#F6F1FC]">
          {current.lines.map(([label, amount]) => (
            <li key={label} className="flex justify-between gap-4">
              <span className="text-[#B5A8C7]">{label}</span>
              <span className="font-semibold text-[#F6F1FC] tabular-nums">{amount}</span>
            </li>
          ))}
        </ul>
        <div className="my-3.5 border-t border-white/10" />
        <p className="flex items-center justify-between text-sm">
          <span className="text-[#B5A8C7]">{current.summaryLabel}</span>
          <span className="font-semibold text-[#C8F169] tabular-nums">{current.summaryValue}</span>
        </p>
        <p className="mt-3 text-[11px] font-medium text-[#887A9E]">
          Click to preview next ledger ({index + 1}/{sampleReceipts.length})
        </p>
      </button>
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
    <section className="surface-card p-6 sm:p-8">
      <p className="text-xs font-semibold tracking-[0.14em] text-[#B5A8C7] uppercase">Account</p>
      <h2 className="mt-1.5 text-2xl font-semibold tracking-tight text-[#F6F1FC]">
        {mode === 'signup' ? 'Create an account' : 'Welcome back'}
      </h2>
      <p className="mt-1.5 text-sm leading-relaxed text-[#B5A8C7]">
        {mode === 'signup'
          ? 'Sign up with email or Google to open your shared groups.'
          : 'Log in with your email and password or Google.'}
      </p>

      <div
        className="mt-5 grid grid-cols-2 rounded-xl border border-white/10 bg-[#190F2B] p-1 text-sm font-medium"
        role="tablist"
      >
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
            className={`rounded-lg px-3 py-2 transition cursor-pointer ${
              mode === value
                ? 'bg-[#C8F169] font-semibold text-[#100B1D]'
                : 'text-[#B5A8C7] hover:text-[#F6F1FC]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={handleGoogleSignIn}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#382451] px-4 py-2.5 text-sm font-medium text-[#F6F1FC] transition hover:border-white/20 hover:bg-[#432C60] cursor-pointer"
      >
        <span>Continue with Google</span>
      </button>

      <div className="my-5 flex items-center gap-3 text-xs text-[#887A9E]">
        <span className="h-px flex-1 bg-white/10" />
        <span>or email</span>
        <span className="h-px flex-1 bg-white/10" />
      </div>

      <form className="space-y-4" onSubmit={handleSubmit} noValidate>
        {mode === 'signup' && (
          <label className="block">
            <span className="text-xs font-medium text-[#B5A8C7]">Name</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="name"
              placeholder="Aarav Sharma"
              aria-invalid={Boolean(fieldErrors.name)}
              className="fintech-input mt-1.5 w-full px-3.5 py-2.5 text-sm"
            />
            {fieldErrors.name && (
              <span className="mt-1.5 block text-xs font-medium text-[#F08A8A]">{fieldErrors.name}</span>
            )}
          </label>
        )}

        <label className="block">
          <span className="text-xs font-medium text-[#B5A8C7]">Email</span>
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            placeholder="you@gmail.com"
            aria-invalid={Boolean(fieldErrors.email)}
            className="fintech-input mt-1.5 w-full px-3.5 py-2.5 text-sm"
          />
          {fieldErrors.email && (
            <span className="mt-1.5 block text-xs font-medium text-[#F08A8A]">{fieldErrors.email}</span>
          )}
        </label>

        <label className="block">
          <span className="text-xs font-medium text-[#B5A8C7]">Password</span>
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            placeholder="At least 6 characters"
            aria-invalid={Boolean(fieldErrors.password)}
            className="fintech-input mt-1.5 w-full px-3.5 py-2.5 text-sm"
          />
          {fieldErrors.password && (
            <span className="mt-1.5 block text-xs font-medium text-[#F08A8A]">{fieldErrors.password}</span>
          )}
        </label>

        {formError && (
          <p
            role="alert"
            className="rounded-xl border border-[#F08A8A]/40 bg-[#3B1924] px-3.5 py-2.5 text-xs font-medium text-[#F6D6D6]"
          >
            {formError}
          </p>
        )}

        <button
          type="submit"
          disabled={pending}
          className="cta-lime w-full rounded-xl px-4 py-2.5 text-sm font-semibold disabled:cursor-wait disabled:opacity-65 cursor-pointer"
        >
          {pending ? 'Please wait…' : mode === 'signup' ? 'Create account' : 'Log in'}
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
    <div className="landing-bg min-h-svh text-[#F6F1FC]">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#100B1D]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3.5 sm:px-8">
          <button
            type="button"
            onClick={closeGroup}
            className="text-left transition hover:opacity-90 cursor-pointer"
          >
            <BrandMark />
          </button>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2.5 rounded-full border border-white/10 bg-[#241638] py-1 pr-3 pl-1">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-[#382451] text-xs font-semibold text-[#C8F169]">
                {initials(user.name)}
              </span>
              <div className="hidden min-w-0 sm:block">
                <p className="max-w-[140px] truncate text-xs font-medium text-[#F6F1FC]">{user.name}</p>
                <p className="max-w-[160px] truncate text-[11px] text-[#B5A8C7]">{user.email}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="rounded-xl border border-white/10 bg-[#241638] px-3.5 py-2 text-xs font-medium text-[#F6F1FC] transition hover:border-white/20 hover:bg-[#382451] cursor-pointer"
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
          <p className="text-sm font-medium text-[#B5A8C7]">Loading ledger…</p>
        </main>
      ) : (
        <main className="mx-auto grid max-w-6xl gap-8 px-5 py-8 sm:px-8 lg:grid-cols-[minmax(280px,340px)_minmax(0,1fr)] lg:items-start">
          <section className="surface-card p-6 lg:sticky lg:top-24">
            <h1 className="text-xl font-semibold tracking-tight text-[#F6F1FC]">New group</h1>
            <p className="mt-1.5 text-sm leading-relaxed text-[#B5A8C7]">
              Start a ledger for your room, mess table, trip, or club. You are added as the first member.
            </p>
            <form className="mt-5 space-y-4" onSubmit={handleCreate}>
              <label className="block">
                <span className="text-xs font-medium text-[#B5A8C7]">Group name</span>
                <input
                  value={groupName}
                  onChange={(event) => setGroupName(event.target.value)}
                  placeholder="Cautley wing, Rishikesh trip…"
                  aria-invalid={Boolean(nameError)}
                  className="fintech-input mt-1.5 w-full px-3.5 py-2.5 text-sm"
                />
                {nameError && (
                  <span className="mt-1.5 block text-xs font-medium text-[#F08A8A]">{nameError}</span>
                )}
              </label>
              <button
                type="submit"
                disabled={pending}
                className="cta-lime w-full rounded-xl px-4 py-2.5 text-sm font-semibold disabled:cursor-wait disabled:opacity-65 cursor-pointer"
              >
                {pending ? 'Creating…' : 'Create group'}
              </button>
            </form>
          </section>

          <section>
            <div className="flex items-end justify-between gap-3">
              <div>
                <h2 className="text-2xl font-semibold tracking-tight text-[#F6F1FC]">Your groups</h2>
                <p className="mt-1 text-sm text-[#B5A8C7]">Groups you belong to, newest first.</p>
              </div>
            </div>

            {error && (
              <p
                role="alert"
                className="mt-5 rounded-xl border border-[#F08A8A]/40 bg-[#3B1924] px-4 py-3 text-sm font-medium text-[#F6D6D6]"
              >
                {error}
              </p>
            )}

            {loading ? (
              <p className="mt-6 text-sm text-[#B5A8C7]">Loading your groups…</p>
            ) : groups.length === 0 && !error ? (
              <div className="surface-card mt-6 border-dashed px-6 py-12 text-center">
                <p className="text-lg font-semibold text-[#F6F1FC]">No groups yet</p>
                <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-[#B5A8C7]">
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
                        className="fintech-card w-full px-5 py-4 text-left cursor-pointer"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <h3 className="text-lg font-semibold tracking-tight text-[#F6F1FC]">
                            {group.name}
                          </h3>
                          <span className="shrink-0 rounded-full border border-white/10 bg-[#382451] px-2.5 py-0.5 text-xs font-medium text-[#C8F169]">
                            {count} {count === 1 ? 'member' : 'members'}
                          </span>
                        </div>
                        <p className="mt-2 text-xs text-[#B5A8C7]">
                          {yours ? 'Created by you' : 'Shared with you'}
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
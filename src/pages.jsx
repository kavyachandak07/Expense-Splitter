import { BalanceStatus, useBalances } from './Balances'
import { rupees } from './balanceMath'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { ArrowRight, Users } from 'lucide-react'
import { Expenses } from './Expenses'
import Campus from './Campus'
import { JoinGroup, MemberList } from './Members'

function Panel({ title, to, children }) {
  return <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
    <div className="flex items-center justify-between gap-2 mb-2">
      <h2 className="text-lg font-bold">{title}</h2>
      {to && <Link className="flex items-center gap-1 text-sm font-semibold text-emerald-800 hover:underline" to={to}>
        View all <ArrowRight size={15}/>
      </Link>}
    </div>
    <ul className="divide-y divide-slate-100">{children}</ul>
  </section>
}

function Row({ icon: Icon, title, detail, children }) {
  return <li className="flex items-center gap-3 py-4 last:pb-1">
    <span className="tile"><Icon size={20}/></span>
    <div className="min-w-0 flex-1 wrap-anywhere">
      <h3 className="font-semibold text-sm sm:text-base">{title}</h3>
      <p className="text-sm text-slate-600">{detail}</p>
    </div>
    {children}
  </li>
}

function CreateGroup({ supabase, onCreated }) {
  const [name, setName] = useState('')
  const [status, setStatus] = useState('')
  const saving = status === 'saving'

  async function submit(event) {
    event.preventDefault()
    if (saving || !name.trim()) return
    setStatus('saving')
    try {
      // The database sets the owner and adds them to group_members.
      const { error } = await supabase.from('groups').insert({ name: name.trim() })
      if (error) throw error
      setName('')
      setStatus('saved')
      onCreated()
    } catch {
      setStatus('error')
    }
  }

  return <form onSubmit={submit} className="mb-6 rounded-2xl bg-emerald-950 p-5 text-white sm:p-6">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <label className="flex-1 font-semibold">Group name
        <input className="auth-input bg-white font-normal text-emerald-950" required maxLength={100}
          placeholder="e.g. Sarojini Bhawan roommates" value={name} disabled={saving}
          onChange={event => { setName(event.target.value); setStatus('') }}/>
      </label>
      <button disabled={saving || !name.trim()}
        className="rounded-xl bg-emerald-200 px-5 py-2.5 font-semibold text-emerald-950 hover:bg-emerald-100 disabled:opacity-60">
        {saving ? 'Creating…' : 'Create group'}
      </button>
    </div>
    {status === 'saved' && <p role="status" className="mt-3">Group created. You’re the first member.</p>}
    {status === 'error' && <p role="alert" className="mt-3">Couldn’t confirm creation. Refresh the list before trying again.</p>}
  </form>
}

export function Groups({ supabase, userId }) {
  const [revision, setRevision] = useState(0)
  const balances = useBalances(supabase, userId, revision)
  return <GroupList supabase={supabase} userId={userId} balances={balances}
    revision={revision} refresh={() => setRevision(r => r + 1)}/>
}

function GroupList({ supabase, userId, preview = false, balances, revision = 0, refresh }) {
  const [attempt, setAttempt] = useState(0)
  const [groups, setGroups] = useState([])
  const [status, setStatus] = useState('loading')

  useEffect(() => {
    let active = true
    async function load() {
      setStatus('loading')
      try {
        const fields = preview ? 'id, name, group_members(count)'
          : 'id, name, owner_id, group_members(user_id, profiles(display_name))'
        const query = supabase.from('groups').select(fields)
          .order('created_at', { ascending: false })
        const { data, error } = await (preview ? query.limit(3) : query)
        if (error) throw error
        if (active) {
          setGroups(data)
          setStatus('ready')
        }
      } catch {
        if (active) setStatus('error')
      }
    }
    load()
    return () => { active = false }
  }, [supabase, preview, revision, attempt])

  return <>
    {!preview && <CreateGroup supabase={supabase} onCreated={refresh}/>}
    {!preview && <JoinGroup supabase={supabase} refresh={refresh}/>}
    {!preview && <BalanceStatus balances={balances}/>}
    <Panel title="Your groups" to={preview && '/groups'}>
      {status === 'loading' && <li role="status">Loading groups…</li>}
      {status === 'error' && <li role="alert">Couldn’t load groups.{' '}
        <button className="underline" onClick={() => setAttempt(n => n + 1)}>Try again</button>
      </li>}
      {status === 'ready' && !groups.length && <li className="py-4 text-slate-600">
        {preview ? <Link className="underline" to="/groups">Create your first group</Link>
          : 'Create a group above for your room, mess table or next trip.'}
      </li>}
      {status === 'ready' && groups.map(group => {
        if (!preview) return <MemberList balances={balances.data?.groups.get(group.id)} key={group.id} group={group} userId={userId}
          supabase={supabase} refresh={refresh}/>
        const count = group.group_members[0].count
        return <Row key={group.id} title={group.name} icon={Users}
          detail={count === 1 ? '1 member' : count + ' members'}/>
      })}
    </Panel>
  </>
}

export function Settlements() {
  return <Panel title="Past payments">
    <Row title="Meera paid Aarti" icon={ArrowRight} detail="Sarojini Bhawan · 8 Dec">₹150</Row>
    <Row title="Aarti paid Kabir" icon={ArrowRight} detail="Rishikesh weekend · 6 Dec">₹300</Row>
  </Panel>
}

export function Dashboard({ name, supabase, userId }) {
  const balances = useBalances(supabase, userId)
  return <>
    <section className="relative overflow-hidden rounded-3xl bg-emerald-950 text-white mb-6">
      <Campus/>
      <div className="relative p-6 sm:p-9 pb-32 sm:pb-9">
        <p className="text-xs font-bold tracking-widest text-emerald-200">IIT ROORKEE · ALL GROUPS</p>
        <h2 className="text-3xl font-bold mt-3 mb-6 tracking-tight wrap-anywhere sm:max-w-[55%]">
          {name ? `Welcome, ${name}!` : 'Your balances'}
        </h2>
        <BalanceStatus balances={balances}/>
        {balances.data && <div className="flex flex-wrap gap-5 text-sm text-emerald-100 sm:max-w-[55%] wrap-anywhere">
          <div>You owe<strong className="block text-2xl text-amber-200">{rupees(balances.data.owe)}</strong></div>
          <div>You're owed<strong className="block text-2xl text-emerald-200">{rupees(balances.data.owed)}</strong></div>
        </div>}
      </div>
    </section>
    <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
      <Expenses preview supabase={supabase} userId={userId}/>
      <GroupList preview supabase={supabase}/>
    </div>
  </>
}

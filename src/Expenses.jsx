import { downloadExpenses } from './expenseCsv'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { hundredths, previewSplit } from './splits'

function money(paise) {
  return '₹' + Math.floor(paise / 100).toLocaleString('en-IN') + '.' + String(paise % 100).padStart(2, '0')
}

function decimal(units) {
  return Math.floor(units / 100) + '.' + String(units % 100).padStart(2, '0')
}

function ExpenseForm({ group, userId, supabase, refresh, expense, cancel }) {
  const [method, setMethod] = useState(expense?.split_type ?? 'equal')
  const [inputs, setInputs] = useState(() => Object.fromEntries(
    (expense?.splits ?? []).map(s => [s.user_id, decimal(s.percentage_bps ?? s.amount_paise)])))
  const [title, setTitle] = useState(expense?.description ?? '')
  const [value, setValue] = useState(expense ? decimal(expense.amount_paise) : '')
  const [payer, setPayer] = useState(expense?.paid_by ?? userId)
  const [excluded, setExcluded] = useState(() => expense ? group.group_members
    .map(m => m.user_id).filter(id => !expense.splits.some(s => s.user_id === id)) : [])
  const [status, setStatus] = useState('')
  const members = group.group_members
  const participants = members.map(m => m.user_id).filter(id => !excluded.includes(id))
  const n = participants.length
  const amount = hundredths(value)
  const entries = participants.map(id => hundredths(inputs[id] ?? ''))
  const shares = previewSplit(amount, method, entries)
  const custom = method !== 'equal'
  const unit = method === 'exact' ? '₹' : '%'
  const busy = status === 'saving'
  const valid = title.trim() && shares

  async function submit(event) {
    event.preventDefault()
    if (!valid || busy) return
    setStatus('saving')
    try {
      const fields = { title: title.trim(), total_paise: amount, payer, participants }
      const { error } = expense
        ? await supabase.rpc('edit_expense', {
            ...fields, target_id: expense.id, expected_revision: expense.revision,
            method, entries: custom ? entries : [],
          })
        : await supabase.rpc(custom ? 'add_custom_expense' : 'add_equal_expense', {
            ...fields, target_group: group.id, ...(custom ? { method, entries } : {}),
          })
      if (error) throw error
      setTitle('')
      setValue('')
      setInputs({})
      setStatus('saved')
      refresh()
    } catch {
      setStatus('error')
    }
  }

  return <form onSubmit={submit} onChange={() => !busy && setStatus('')}
    className="mb-6 rounded-md border border-rule bg-surface p-5">
    <h2 className="mb-4 text-lg font-bold">{expense ? 'Edit expense' : 'Add expense'}</h2>
    <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
      <label className="sm:col-span-2">Description
        <input className="auth-input" required maxLength={200} placeholder="Evening chai"
          value={title} onChange={e => setTitle(e.target.value)}/>
      </label>
      <label>Amount (₹)
        <input className="auth-input" required inputMode="decimal" placeholder="0.00"
          value={value} onChange={e => setValue(e.target.value)}/>
        {value && !amount && <span className="text-sm text-danger">Enter a positive amount with up to two decimal places.</span>}
      </label>
      <label>Paid by
        <select className="auth-input" value={payer} onChange={e => setPayer(e.target.value)}>
          {members.map(m => <option key={m.user_id} value={m.user_id}>{m.label}</option>)}
        </select>
      </label>
      <fieldset className="sm:col-span-2">
        <legend className="font-semibold">Split method</legend>
        <div className="my-3 flex flex-wrap gap-3">
          {['equal', 'exact', 'percentage'].map(option =>
            <label key={option} className="flex items-center gap-2 capitalize">
              <input type="radio" name="method" checked={method === option}
                onChange={() => { setMethod(option); setInputs({}) }}/>
              {option}
            </label>)}
        </div>
        {custom && <p className="text-sm text-muted">Enter each share in {unit} with up to two decimal places.</p>}
        {members.map(({ user_id: id, label }) => {
          const index = participants.indexOf(id)
          return <div key={id} className="flex flex-wrap items-center gap-3 py-2">
            <label className="flex min-w-24 flex-1 items-center gap-2">
            <input type="checkbox" className="size-4 accent-accent" checked={index >= 0}
              onChange={e => setExcluded(e.target.checked ? excluded.filter(x => x !== id) : [...excluded, id])}/>
            <span className="flex-1 wrap-anywhere">{label}</span>
            </label>
            {index >= 0 && custom && <label className="flex items-center gap-2">{unit}
              <input aria-label={label + ' share in ' + unit} required inputMode="decimal"
                className="w-28 rounded-md border border-rule p-2" placeholder="0.00"
                value={inputs[id] ?? ''} onChange={e => setInputs({ ...inputs, [id]: e.target.value })}/>
            </label>}
            {index >= 0 && shares && <strong>{money(shares[index])}</strong>}
          </div>
        })}
        {!n && <p>Select at least one person.</p>}
        {custom && n > 0 && amount > 0 && !shares && <p role="status" className="text-sm text-clay">
          Fill all selected shares. Total must be {method === 'exact' ? money(amount) : '100%'}.
        </p>}
      </fieldset>
      <button disabled={!valid || busy} className="rounded-md bg-accent p-3 font-semibold text-paper disabled:opacity-50">
        {busy ? 'Saving…' : expense ? 'Save changes' : 'Save expense'}
      </button>
      {expense && <button type="button" className="p-3 underline" onClick={cancel}>Cancel</button>}
    </fieldset>
    {status === 'saved' && <p className="mt-3 text-accent" role="status">Expense saved.</p>}
    {status === 'error' && <p className="mt-3 text-danger" role="alert">Couldn’t confirm the expense. Check history before retrying.</p>}
  </form>
}

function ExpenseActions({ expense, group, supabase, userId, refresh }) {
  const [mode, setMode] = useState('')
  const [error, setError] = useState(false)

  async function remove() {
    if (!window.confirm(`Delete “${expense.description}” (${money(expense.amount_paise)}) and its shares? This cannot be undone.`)) return
    setMode('deleting')
    setError(false)
    try {
      const result = await supabase.rpc('delete_expense', {
        target_id: expense.id, expected_revision: expense.revision,
      })
      if (result.error) throw result.error
      refresh()
    } catch {
      setError(true)
      setMode('')
    }
  }

  if (mode === 'edit') return <ExpenseForm expense={expense} group={group} userId={userId}
    supabase={supabase} cancel={() => setMode('')} refresh={refresh}/>
  return <div className="mt-3 flex flex-wrap gap-4 text-sm font-semibold">
    <button disabled={!!mode} className="text-accent underline" onClick={() => setMode('edit')}>Edit</button>
    <button disabled={!!mode} className="text-danger underline" onClick={remove}>
      {mode ? 'Deleting…' : 'Delete'}
    </button>
    {error && <p role="alert">Couldn’t confirm deletion. Refresh to check the latest version.</p>}
  </div>
}

export function Expenses({ supabase, userId, preview = false }) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('')
  const [data, setData] = useState(null)
  const [selected, setSelected] = useState('')
  const [failed, setFailed] = useState(false)
  const [revision, setRevision] = useState(0)
  const refresh = () => setRevision(r => r + 1)

  useEffect(() => {
    let active = true
    async function load() {
      setFailed(false)
      try {
        const query = supabase.from('expenses')
          .select('*, splits(user_id, amount_paise, percentage_bps)')
          .order('created_at', { ascending: false })
        if (selected) query.eq('group_id', selected)
        if (preview) query.limit(3)
        const [groups, expenses] = await Promise.all([
          supabase.from('groups').select('id, name, group_members(user_id, profiles(display_name))')
            .order('created_at', { ascending: false }),
          query,
        ])
        if (groups.error || expenses.error) throw groups.error || expenses.error
        for (const group of groups.data) {
          group.group_members.sort((a, b) => a.user_id.localeCompare(b.user_id))
          for (const m of group.group_members) {
            m.label = m.user_id === userId ? 'You' : m.profiles?.display_name || 'Member ' + m.user_id.slice(0, 6)
          }
        }
        if (active) setData({ groups: groups.data, expenses: expenses.data, selected })
      } catch {
        if (active) setFailed(true)
      }
    }
    load()
    return () => { active = false }
  }, [supabase, userId, preview, selected, revision])

  const current = data?.groups.find(g => g.id === selected)
  const visible = data?.expenses.filter(e => (!filter || e.split_type === filter)
    && e.description.toLowerCase().includes(search.trim().toLowerCase()))
  return <div>
    {failed && <p role="alert">Couldn’t load expenses. <button className="underline" onClick={refresh}>Retry</button></p>}
    {!failed && !data && <p>Loading expenses…</p>}
    {!preview && data && (data.groups.length ? <label className="mb-4 block">Group
      <select className="auth-input bg-surface" value={selected} onChange={e => setSelected(e.target.value)}>
        <option value="">All groups</option>
        {data.groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select>
    </label> : <Link className="underline" to="/groups">Create or join a group first</Link>)}
    {!preview && !selected && data?.groups.length > 0 && <p className="mb-5 text-muted">Choose a group above to add an expense.</p>}
    {current && <ExpenseForm key={current.id} group={current} supabase={supabase} userId={userId} refresh={refresh}/>}
    {data && data.selected === selected && <section className="ledger">
      <div className="ledger-heading mb-3">
        <h2 className="text-lg font-bold">{preview ? 'Recent expenses' : 'Expense history'}</h2>
        {!preview && !failed && visible.length > 0 &&
          <button type="button" className="cursor-pointer text-sm font-semibold text-accent hover:underline"
            onClick={() => downloadExpenses(visible, data.groups)}>
            Export CSV ({visible.length})
          </button>}
        {preview && <Link className="text-sm font-semibold text-accent hover:underline" to="/expenses">View all →</Link>}
      </div>
      {!preview && <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <input type="search" aria-label="Search expenses" placeholder="Search expenses"
          className="auth-input" value={search} onChange={e => setSearch(e.target.value)}/>
        <select aria-label="Split method filter" className="auth-input" value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="">All split methods</option>
          <option value="equal">Equal</option>
          <option value="exact">Exact</option>
          <option value="percentage">Percentage</option>
        </select>
      </div>}
      {!visible.length && <p>{data.expenses.length ? 'No matching expenses.' : 'No expenses recorded yet.'}</p>}
      {visible.map(expense => {
        const group = data.groups.find(g => g.id === expense.group_id)
        const label = id => group?.group_members.find(m => m.user_id === id)?.label || 'Former member ' + id.slice(0, 6)
        const archived = group && [expense.paid_by, ...expense.splits.map(s => s.user_id)]
          .some(id => !group.group_members.some(m => m.user_id === id))
        return <details key={expense.id} className="border-rule py-3 wrap-anywhere [&+details]:border-t">
          <summary className="expense-line">
            <time dateTime={expense.created_at}>{new Date(expense.created_at).toLocaleDateString('en-IN',
              { day: 'numeric', month: 'short', year: preview ? undefined : 'numeric' })}</time>
            <span className="min-w-0">
              <strong>{expense.description}</strong>
              <span className="block text-sm text-muted">{group?.name} · Paid by {expense.paid_by === userId ? 'you' : label(expense.paid_by)}</span>
            </span>
            <strong>{money(expense.amount_paise)}</strong>
          </summary>
          <p className="mt-2 text-sm capitalize">{expense.split_type} split</p>
          {expense.splits.map(s => <p className="mt-2 text-sm" key={s.user_id}>
            {label(s.user_id)} · {money(s.amount_paise)}
            {s.percentage_bps != null && ' (' + s.percentage_bps / 100 + '%)'}
          </p>)}
          {archived && <p className="mt-2 text-sm text-muted">Read-only because a participant left the group.</p>}
          {!preview && !archived && group && expense.created_by === userId && expense.revision != null &&
            <ExpenseActions key={expense.revision} expense={expense} group={group}
              supabase={supabase} userId={userId} refresh={refresh}/>}
        </details>
      })}
    </section>}
  </div>
}

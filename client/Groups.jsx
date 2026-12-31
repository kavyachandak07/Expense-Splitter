import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowUpRight, House, LogOut, Plus, TentTree, UsersRound, Utensils, X } from 'lucide-react';
import ExpenseForm from './ExpenseForm.jsx';
import UpiPayment from './UpiPayment.jsx';
import { MobileSettings } from './MobileLogin.jsx';
const types = { Trip: TentTree, Home: House, Food: Utensils, Other: UsersRound };
const people = count => count === 1 ? '1 member' : count + ' members';

function Avatar({ name, index = 0 }) {
  const initials = name.split(' ').filter(Boolean).slice(0, 2).map(s => Array.from(s)[0]).join('');
  return <span className={'avatar color-' + index % 4} aria-hidden="true">{initials.toUpperCase()}</span>;
}

function GroupForm({ group, user, request, onClose, onSave, onExit }) {
  const dialog = useRef(null);
  const [category, setCategory] = useState('Trip');
  const [names, setNames] = useState(group?.members ?? [user.name]);
  const [friend, setFriend] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showExpense, setShowExpense] = useState(false);
  const [payee, setPayee] = useState(null);

  useEffect(() => {
    if (group) return;
    const modal = dialog.current;
    modal.showModal();
    return () => modal.close();
  }, [group]);

  async function save(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const member = friend.trim().replace(/\s+/g, ' ');
    setError('');
    if (member && names.some(name => name.toLowerCase() === member.toLowerCase())) {
      setError('That name is already in the group. Try a nickname.');
      return;
    }
    if (event.nativeEvent.submitter?.value === 'add') {
      if (!member) return setError('Type a name to add a friend.');
      setNames([...names, member]);
      setFriend('');
      form.elements.friend.focus();
      return;
    }
    setBusy(true);
    try {
      if (group) {
        const result = await request('groups/' + group.id + '/members', { name: member });
        setNames(result.members);
        setFriend('');
        onSave({ ...group, members: result.members });
      } else {
        const members = names.slice(1);
        if (member) members.push(member);
        const saved = await request('groups', { name: form.elements.groupName.value, category, members });
        onSave(saved);
      }
    } catch (err) {
      if (err.status === 401) return onExit(true);
      setError(err.status ? err.message : 'Could not save changes. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  const addFriend = names.length < 30 && <>
    <div className="row add-friend">
      <input name="friend" aria-label="Friend’s name" maxLength={60} placeholder="Friend’s name"
        value={friend} onChange={e => setFriend(e.target.value)} required={Boolean(group)} />
      <button className="secondary" value={group ? 'save' : 'add'} formNoValidate={!group} disabled={busy}>
        <Plus />Add
      </button>
    </div>
    <p className="hint">Names are private to you. No invitations will be sent.</p>
  </>;

  if (group) {
    if (showExpense) return <section className="group-expense">
      <ExpenseForm names={names} onBack={() => setShowExpense(false)} />
    </section>;

    // A blank name starts a manual payment. Switching members discards the previous ID.
    const toggle = name => setPayee(current => current === name ? null : name);
    return <section className="group-details" aria-labelledby="group-heading">
      <div className="group-toolbar">
        <button type="button" className="text-button" disabled={busy} onClick={onClose}><ArrowLeft />My groups</button>
        <button type="button" className="secondary" disabled={busy} onClick={onClose}>Done</button>
      </div>
      <div className="group-summary">
        <div><h1 id="group-heading">{group.name}</h1><p className="muted">{group.category} · {people(names.length)}</p></div>
        <button type="button" className="primary" disabled={busy}
          onClick={() => { setPayee(null); setShowExpense(true); }}><Plus />Add expense</button>
      </div>
      <div className="settle-list">
        <div className="row settle-title">
          <h2>Settle up</h2>
          <button type="button" className="secondary" aria-expanded={payee === ''} onClick={() => toggle('')}>
            {payee === '' ? 'Cancel' : 'Pay via UPI'}
          </button>
        </div>
        {payee === '' && <UpiPayment recipient="" />}
        <ul>{names.map((name, i) => <li key={name}>
          <div className="row settle-person">
            <Avatar name={name} index={i} /><strong>{name}</strong>
            {i === 0 ? <span className="muted">You</span> :
              <button type="button" className="text-button" aria-expanded={payee === name}
                aria-label={(payee === name ? 'Cancel payment to ' : 'Pay ') + name} onClick={() => toggle(name)}>
                {payee === name ? 'Cancel' : <>Pay <ArrowUpRight /></>}
              </button>}
          </div>
          {payee === name && <UpiPayment recipient={name} />}
        </li>)}</ul>
        {addFriend && <form onSubmit={save} className="group-add">{addFriend}</form>}
        {error && <p role="alert">{error}</p>}
      </div>
    </section>;
  }

  return <dialog ref={dialog} aria-labelledby="group-heading" onCancel={event => {
    event.preventDefault();
    if (!busy) onClose();
  }}>
    <form onSubmit={save}>
      <div className="row">
        <h2 id="group-heading">Create a group</h2>
        <button type="button" className="icon-button" aria-label="Close" disabled={busy} onClick={onClose}><X /></button>
      </div>
      <label className="field">Group name
        <input name="groupName" placeholder="e.g. Rishikesh weekend" maxLength={60} required
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              event.currentTarget.form.requestSubmit();
            }
          }} />
      </label>
      <fieldset><legend>Group type</legend>
        <div className="types">{Object.entries(types).map(([type, Icon]) =>
          <button key={type} type="button" aria-pressed={type === category} onClick={() => setCategory(type)}>
            <Icon />{type}
          </button>)}</div>
      </fieldset>
      <h3>Members</h3>
      <ul className="members">{names.map((name, i) => <li key={name}>
        <Avatar name={name} index={i} /><span>{name}</span>
        {!i && <small>You</small>}
        {i > 0 && <button className="icon-button" aria-label={'Remove ' + name}
          type="button" onClick={() => setNames(names.filter(n => n !== name))}><X /></button>}
      </li>)}</ul>
      {addFriend}
      {error && <p role="alert">{error}</p>}
      <button className="primary submit" value="save" disabled={busy}>{busy ? 'Creating…' : 'Create group'}</button>
    </form>
  </dialog>;
}

export function Groups({ logo, user, initialGroups, request, onExit }) {
  const [groups, setGroups] = useState(initialGroups);
  const [selection, setSelection] = useState(null);
  const [error, setError] = useState('');

  async function logout() {
    try {
      await request('logout', {});
      onExit(false);
    } catch {
      setError('Could not log out. Please try again.');
    }
  }

  function save(group) {
    if (selection === 'new') {
      setGroups([group, ...groups]);
      setSelection(null);
    } else {
      setGroups(groups.map(item => item.id === group.id ? group : item));
      setSelection(group);
    }
  }

  return <main className="dashboard">
    <header><div className="row container">{logo}
      <div className="profile"><Avatar name={user.name} /><span>{user.name}</span>
        <MobileSettings user={user} request={request} onExit={onExit} />
        <button type="button" onClick={logout} className="icon-button" aria-label="Log out" title="Log out"><LogOut /></button>
      </div>
    </div></header>
    <section className="container">
      {error && <p role="alert">{error}</p>}
      {selection && selection !== 'new' ? <GroupForm group={selection} user={user} request={request}
        onClose={() => setSelection(null)} onSave={save} onExit={onExit} /> : <>
        <div className="row title-bar"><h1>My groups</h1>
          {groups.length > 0 && <button className="primary" onClick={() => setSelection('new')}><Plus />New group</button>}
        </div>
        {!groups.length ? <div className="empty">
          <div className="landscape" />
          <div><h2>Who’s splitting the bill?</h2>
            <p>Start a group for a trip, your flatmates, or your regular dinner crew.</p>
            <button className="primary" onClick={() => setSelection('new')}><Plus />Create a group</button>
          </div>
        </div> : <div className="cards">
          {groups.map(group => {
            const Icon = types[group.category];
            return <button key={group.id} className="group-card" onClick={() => setSelection(group)}>
              <span className="row"><span className={'badge ' + group.category}><Icon />{group.category}</span>
                <ArrowUpRight />
              </span>
              <strong>{group.name}</strong>
              <span className="member-count">{group.members.slice(0, 4).map((name, i) =>
                <Avatar key={name} name={name} index={i} />)}{people(group.members.length)}
              </span>
            </button>;
          })}
        </div>}
      </>}
    </section>
    {selection === 'new' && <GroupForm user={user} request={request}
      onClose={() => setSelection(null)} onSave={save} onExit={onExit} />}
  </main>;
}

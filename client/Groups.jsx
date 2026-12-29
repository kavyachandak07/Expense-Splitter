import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, House, LogOut, Plus, TentTree, UsersRound, Utensils, X } from 'lucide-react';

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
  const [amount, setAmount] = useState("");

  useEffect(() => {
    const modal = dialog.current;
    modal.showModal();
    return () => modal.close();
  }, []);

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

  return <dialog ref={dialog} aria-labelledby="group-heading" onCancel={event => {
    event.preventDefault();
    if (!busy) onClose();
  }}>
    <form onSubmit={save}>
      <div className="row">
        <h2 id="group-heading">{group ? group.name : 'Create a group'}</h2>
        <button type="button" className="icon-button" aria-label="Close" disabled={busy} onClick={onClose}><X /></button>
      </div>
      {group ? <p className="muted">{group.category} · {people(names.length)}</p> : <>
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
      </>}
      <h3>Members</h3>
      <ul className="members">{names.map((name, i) => <li key={name}>
        <Avatar name={name} index={i} /><span>{name}</span>
        {!i && <small>You</small>}
        {!group && i > 0 && <button className="icon-button" aria-label={'Remove ' + name}
          type="button" onClick={() => setNames(names.filter(n => n !== name))}><X /></button>}
      </li>)}</ul>
      {names.length < 30 && <>
        <div className="row add-friend">
          <input name="friend" aria-label="Friend’s name" maxLength={60} placeholder="Friend’s name"
            value={friend} onChange={e => setFriend(e.target.value)} required={Boolean(group)} />
          <button className="secondary" value={group ? 'save' : 'add'} formNoValidate={!group} disabled={busy}>
            <Plus />Add
          </button>
        </div>
        <p className="hint">Names are private to you. No invitations will be sent.</p>
      </>}
      {error && <p role="alert">{error}</p>}
      {group && (
        <button type="button" className="primary submit"
          onClick={() => setShowExpense(true)}
        >
          + Add expense
        </button>
      )}
      {showExpense && (
        <div>
          <h2>Add Expense</h2>
          <label className="field">
            Description
            <input type="text" placeholder="e.g.Hotel Bill" />
          </label>
          <label className="field">
            Amount (₹)
            <input
              type="number"
              placeholder="0.00"
              min="0.01"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>

          <label className="field">
            Paid By
            <select className="payer-select">
              {names.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          {Number(amount) > 0 && (
            <div className="split-preview">
              <h3>Split Equally</h3>

              {names.map((name, index) => {
                const paise = Math.round(Number(amount) * 100);
                const share = Math.floor(paise / names.length);
                const extra = index < paise % names.length ? 1 : 0;

                return (
                  <div className="split-row" key={name}>
                    <span>{name}</span>
                    <strong>
                      ₹{((share + extra) / 100).toFixed(2)}
                    </strong>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
      {group ? <button className="primary submit" type="button" disabled={busy} onClick={onClose}>Done</button> :
        <button className="primary submit" value="save" disabled={busy}>{busy ? 'Creating…' : 'Create group'}</button>}
    </form>
  </dialog>;
}

export function Groups({ logo, user, initialGroups, request, onExit }) {
  const [groups, setGroups] = useState(initialGroups);
  const [modal, setModal] = useState(null);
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
    if (modal === 'new') {
      setGroups([group, ...groups]);
      setModal(null);
    } else {
      setGroups(groups.map(item => item.id === group.id ? group : item));
      setModal(group);
    }
  }

  return <main className="dashboard">
    <header><div className="row container">{logo}
      <div className="profile"><Avatar name={user.name} /><span>{user.name}</span>
        <button type="button" onClick={logout} className="icon-button" aria-label="Log out" title="Log out"><LogOut /></button>
      </div>
    </div></header>
    <section className="container">
      {error && <p role="alert">{error}</p>}
      <div className="row title-bar"><h1>My groups</h1>
        {groups.length > 0 && <button className="primary" onClick={() => setModal('new')}><Plus />New group</button>}
      </div>
      {!groups.length ? <div className="empty">
        <div className="landscape" />
        <div><h2>Who’s splitting the bill?</h2>
          <p>Start a group for a trip, your flatmates, or your regular dinner crew.</p>
          <button className="primary" onClick={() => setModal('new')}><Plus />Create a group</button>
        </div>
      </div> : <div className="cards">
        {groups.map(group => {
          const Icon = types[group.category];
          return <button key={group.id} className="group-card" onClick={() => setModal(group)}>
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
    </section>
    {modal && <GroupForm group={modal === 'new' ? null : modal} user={user} request={request}
      onClose={() => setModal(null)} onSave={save} onExit={onExit} />}
  </main>;
}

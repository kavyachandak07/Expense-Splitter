import { useEffect, useState } from 'react';
import { apiRequest } from './api.js';

const TOKEN_KEY = 'expense-splitter-token';

function AuthPage({ onAuthenticated }) {
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function update(event) {
    setForm({ ...form, [event.target.name]: event.target.value });
  }

  async function submit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const result = await apiRequest(`/api/auth/${mode === 'signup' ? 'register' : 'login'}`, {
        method: 'POST', body: JSON.stringify(form),
      });
      onAuthenticated(result);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-layout">
      <section className="auth-card">
        <p className="eyebrow">IIT Roorkee · Shared living</p>
        <h1>{mode === 'signup' ? 'Create your account' : 'Welcome back'}</h1>
        <p className="muted">Keep shared costs simple with your roommates and friends.</p>
        <div className="auth-tabs" role="tablist" aria-label="Account access">
          <button className={mode === 'login' ? 'active' : ''} onClick={() => { setMode('login'); setError(''); }} type="button">Log in</button>
          <button className={mode === 'signup' ? 'active' : ''} onClick={() => { setMode('signup'); setError(''); }} type="button">Sign up</button>
        </div>
        <form onSubmit={submit} className="form-stack">
          {mode === 'signup' && <label>Name<input name="name" value={form.name} onChange={update} autoComplete="name" required maxLength={120} /></label>}
          <label>Email<input name="email" type="email" value={form.email} onChange={update} autoComplete="email" required maxLength={254} /></label>
          <label>Password<input name="password" type="password" value={form.password} onChange={update} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} minLength={8} maxLength={72} required />{mode === 'signup' && <small>Use at least 8 characters.</small>}</label>
          {error && <p className="alert" role="alert">{error}</p>}
          <button className="primary-button" disabled={busy} type="submit">{busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : 'Log in'}</button>
        </form>
      </section>
    </main>
  );
}

function GroupsPage({ user, token, onOpenGroup, onLogout }) {
  const [groups, setGroups] = useState([]);
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function loadGroups() {
    setError('');
    setLoading(true);
    try {
      setGroups(await apiRequest('/api/groups', { token }));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadGroups(); }, [token]);

  async function createGroup(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const group = await apiRequest('/api/groups', { token, method: 'POST', body: JSON.stringify({ name }) });
      setGroups((current) => [group, ...current]);
      setName('');
      onOpenGroup(group.id);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <header className="topbar">
        <span className="brand">Expense Splitter</span>
        <div className="user-actions"><span>{user.name}</span><button className="quiet-button" onClick={onLogout}>Log out</button></div>
      </header>
      <main className="page-shell">
        <div className="page-heading"><div><p className="eyebrow">Your spaces</p><h1>Groups</h1><p className="muted">Create a group to start sharing expenses.</p></div></div>
        <section className="create-panel">
          <h2>Create a group</h2>
          <form className="inline-form" onSubmit={createGroup}>
            <label className="sr-only" htmlFor="group-name">Group name</label>
            <input id="group-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Room 214" maxLength={120} required />
            <button className="primary-button" disabled={busy}>{busy ? 'Creating…' : 'Create group'}</button>
          </form>
        </section>
        {error && <p className="alert top-alert" role="alert">{error}</p>}
        <section className="groups-section">
          <h2>Your groups</h2>
          {loading ? <p className="muted">Loading groups…</p> : groups.length === 0 ? (
            <div className="empty-state"><span className="empty-icon">＋</span><p>No groups yet. Create one above to get started.</p></div>
          ) : (
            <div className="group-grid">
              {groups.map((group) => <button className="group-card" key={group.id} onClick={() => onOpenGroup(group.id)}>
                <span className="group-symbol" aria-hidden="true">{group.name.slice(0, 1).toUpperCase()}</span>
                <span className="group-card-copy"><strong>{group.name}</strong><small>{group.memberCount} {Number(group.memberCount) === 1 ? 'member' : 'members'}</small></span>
                <span className="arrow" aria-hidden="true">→</span>
              </button>)}
            </div>
          )}
        </section>
      </main>
    </>
  );
}

function GroupPage({ groupId, token, onBack, onLogout, user }) {
  const [group, setGroup] = useState(null);
  const [members, setMembers] = useState([]);
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function loadGroup() {
    setError('');
    setLoading(true);
    try {
      const [details, people] = await Promise.all([
        apiRequest(`/api/groups/${groupId}`, { token }),
        apiRequest(`/api/groups/${groupId}/members`, { token }),
      ]);
      setGroup(details);
      setMembers(people);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadGroup(); }, [groupId, token]);

  async function addMember(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const member = await apiRequest(`/api/groups/${groupId}/members`, { token, method: 'POST', body: JSON.stringify({ email }) });
      setMembers((current) => [...current, member]);
      setEmail('');
      setGroup((current) => ({ ...current, memberCount: Number(current.memberCount) + 1 }));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <header className="topbar">
        <button className="brand brand-button" onClick={onBack}>Expense Splitter</button>
        <div className="user-actions"><span>{user.name}</span><button className="quiet-button" onClick={onLogout}>Log out</button></div>
      </header>
      <main className="page-shell">
        <button className="back-button" onClick={onBack}>← All groups</button>
        {loading ? <p className="muted">Loading group…</p> : error && !group ? <p className="alert" role="alert">{error}</p> : group && <>
          <div className="page-heading detail-heading"><div><p className="eyebrow">Group</p><h1>{group.name}</h1><p className="muted">{group.memberCount} {Number(group.memberCount) === 1 ? 'member' : 'members'}</p></div></div>
          <section className="create-panel member-panel">
            <h2>Add a member</h2><p className="muted">They need an Expense Splitter account first.</p>
            <form className="inline-form" onSubmit={addMember}>
              <label className="sr-only" htmlFor="member-email">Member email</label>
              <input id="member-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@example.com" maxLength={254} required />
              <button className="primary-button" disabled={busy}>{busy ? 'Adding…' : 'Add member'}</button>
            </form>
            {error && <p className="alert member-alert" role="alert">{error}</p>}
          </section>
          <section className="groups-section">
            <h2>Members</h2>
            <div className="member-list">
              {members.map((member) => <div className="member-row" key={member.id}>
                <span className="avatar">{member.name.slice(0, 1).toUpperCase()}</span>
                <span className="member-copy"><strong>{member.name}</strong><small>{member.email}</small></span>
                <span className="role-badge">{member.id === user.id ? 'You · ' : ''}{member.role}</span>
              </div>)}
            </div>
          </section>
        </>}
      </main>
    </>
  );
}

export default function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState(null);
  const [groupId, setGroupId] = useState(null);
  const [checkingSession, setCheckingSession] = useState(Boolean(sessionStorage.getItem(TOKEN_KEY)));

  useEffect(() => {
    if (!token) return;
    apiRequest('/api/auth/me', { token })
      .then(({ user: profile }) => setUser(profile))
      .catch(() => { sessionStorage.removeItem(TOKEN_KEY); setToken(null); })
      .finally(() => setCheckingSession(false));
  }, [token]);

  function authenticate(result) {
    sessionStorage.setItem(TOKEN_KEY, result.token);
    setToken(result.token);
    setUser(result.user);
  }

  function logout() {
    sessionStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setUser(null);
    setGroupId(null);
  }

  if (checkingSession) return <main className="loading-screen">Checking your session…</main>;
  if (!token || !user) return <AuthPage onAuthenticated={authenticate} />;
  if (groupId) return <GroupPage groupId={groupId} token={token} user={user} onBack={() => setGroupId(null)} onLogout={logout} />;
  return <GroupsPage token={token} user={user} onOpenGroup={setGroupId} onLogout={logout} />;
}

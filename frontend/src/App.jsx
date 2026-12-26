import { useEffect, useState } from 'react';
import { apiRequest } from './api';
import GroupExpenses from './components/GroupExpenses';

function loadSavedUser() {
  try {
    const saved = localStorage.getItem('user');
    const token = localStorage.getItem('token');
    if (!saved || !token) return null;
    return JSON.parse(saved);
  } catch {
    localStorage.removeItem('user');
    localStorage.removeItem('token');
    return null;
  }
}

export default function App() {
  const [user, setUser] = useState(loadSavedUser);
  const [isLogin, setIsLogin] = useState(true);
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [authLoading, setAuthLoading] = useState(false);
  const [error, setError] = useState('');

  const [groups, setGroups] = useState([]);
  const [groupForm, setGroupForm] = useState({ name: '', description: '' });
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [activeGroup, setActiveGroup] = useState(null);

  function logout() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setUser(null);
    setGroups([]);
    setActiveGroup(null);
    setError('');
  }

  useEffect(() => {
    if (!user) return;
    let ignore = false;
    apiRequest('/groups')
      .then((data) => {
        if (!ignore) setGroups(data);
      })
      .catch((err) => {
        if (ignore) return;
        if (err.status === 401) {
          logout();
        } else {
          setError(err.message);
        }
      });
    return () => {
      ignore = true;
    };
  }, [user]);

  async function handleAuth(e) {
    e.preventDefault();
    setError('');
    setAuthLoading(true);
    try {
      const path = isLogin ? '/auth/login' : '/auth/signup';
      const payload = isLogin
        ? { email: form.email.trim(), password: form.password }
        : { name: form.name.trim(), email: form.email.trim(), password: form.password };
      const data = await apiRequest(path, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data.user));
      setForm({ name: '', email: '', password: '' });
      setUser(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleCreateGroup(e) {
    e.preventDefault();
    if (!groupForm.name.trim()) {
      setError('Group name is required');
      return;
    }
    setError('');
    setCreatingGroup(true);
    try {
      const created = await apiRequest('/groups', {
        method: 'POST',
        body: JSON.stringify({
          name: groupForm.name.trim(),
          description: groupForm.description.trim(),
        }),
      });
      setGroups((prev) => [created, ...prev]);
      setGroupForm({ name: '', description: '' });
    } catch (err) {
      if (err.status === 401) logout();
      else setError(err.message);
    } finally {
      setCreatingGroup(false);
    }
  }

  if (!user) {
    return (
      <div style={{ maxWidth: 420, margin: '4rem auto', padding: '0 1rem' }}>
        <h1>Hostel Split</h1>
        <h2>{isLogin ? 'Log in' : 'Sign up'}</h2>
        {error && <p style={{ color: 'var(--danger)', marginBottom: 12 }}>{error}</p>}

        <form onSubmit={handleAuth} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {!isLogin && (
            <input
              placeholder="Your name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
          )}
          <input
            type="email"
            placeholder="Email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            required
          />
          <input
            type="password"
            placeholder="Password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            required
          />
          <button type="submit" disabled={authLoading}>
            {authLoading ? 'Please wait...' : isLogin ? 'Log in' : 'Create account'}
          </button>
        </form>

        <p style={{ marginTop: 12, color: 'var(--muted)' }}>
          {isLogin ? 'Need an account? ' : 'Already have one? '}
          <button
            type="button"
            onClick={() => {
              setIsLogin((prev) => !prev);
              setError('');
            }}
          >
            {isLogin ? 'Sign up' : 'Log in'}
          </button>
        </p>
      </div>
    );
  }

  if (activeGroup) {
    return (
      <GroupExpenses
        group={activeGroup}
        currentUser={user}
        onBack={() => setActiveGroup(null)}
        onUnauthorized={logout}
      />
    );
  }

  return (
    <div style={{ maxWidth: 680, margin: '2rem auto', padding: '0 1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h2>Hi, {user.name}</h2>
        <button type="button" onClick={logout}>Log out</button>
      </div>

      {error && <p style={{ color: 'var(--danger)', marginBottom: 12 }}>{error}</p>}

      <form onSubmit={handleCreateGroup} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 24 }}>
        <input
          placeholder="Group name (e.g. Room 204)"
          value={groupForm.name}
          onChange={(e) => setGroupForm({ ...groupForm, name: e.target.value })}
          required
          style={{ flex: '1 1 200px' }}
        />
        <input
          placeholder="Notes (optional)"
          value={groupForm.description}
          onChange={(e) => setGroupForm({ ...groupForm, description: e.target.value })}
          style={{ flex: '1 1 180px' }}
        />
        <button type="submit" disabled={creatingGroup}>
          {creatingGroup ? 'Creating...' : 'Create'}
        </button>
      </form>

      <h3>Your groups</h3>
      {!groups.length ? (
        <p style={{ color: 'var(--muted)' }}>No groups yet — create one above.</p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {groups.map((g) => (
            <li
              key={g.id}
              onClick={() => setActiveGroup(g)}
              style={{
                border: '1px solid var(--border)',
                background: 'var(--surface)',
                borderRadius: 8,
                padding: 12,
                marginBottom: 8,
                cursor: 'pointer',
              }}
            >
              <strong>{g.name}</strong>
              {g.description && <p style={{ margin: '4px 0 0', color: 'var(--muted)' }}>{g.description}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

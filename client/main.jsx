import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, UserRound } from 'lucide-react';
import '@fontsource-variable/plus-jakarta-sans';
import { Groups } from './Groups.jsx';
import './style.css';

async function request(path, data) {
  const response = await fetch('/api/' + path, data === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (response.status === 204) return;
  const body = await response.json();
  if (!response.ok) {
    const error = new Error(body.error);
    error.status = response.status;
    throw error;
  }
  return body;
}

function Logo() {
  return <div className="brand"><img src="/mark.svg" alt="" width="40" height="40" />SplitTab</div>;
}

function AccountForm({ onAuth, expired, returning }) {
  const [signup, setSignup] = useState(!returning);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(expired ? 'Your session expired. Please log in again.' : '');

  async function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setError('');
    setBusy(true);
    try {
      onAuth(await request(signup ? 'signup' : 'login', values));
    } catch (err) {
      setError(err.status ? err.message : 'Could not reach the server. Please try again.');
      setBusy(false);
    }
  }

  function switchMode() {
    setSignup(!signup);
    setVisible(false);
    setError('');
  }

  return <main className="auth">
    <section className="account">
      <Logo />
      <form className="auth-form" onSubmit={submit}>
        <h1>{signup ? 'Create your account' : 'Welcome back'}</h1>
        <p className="subtitle">{signup ? 'Keep track of shared expenses with friends.' : 'Log in to see your groups and friends.'}</p>
        {signup && <label className="field">Full name
          <span className="input-wrap"><UserRound />
            <input required name="name" autoComplete="name" maxLength={60} placeholder="Your full name" />
          </span>
        </label>}
        <label className="field">Email address
          <span className="input-wrap"><Mail />
            <input type="email" name="email" autoComplete="email" required maxLength={254} placeholder="you@example.com" />
          </span>
        </label>
        <label className="field" htmlFor="password">Password</label>
        <div className="input-wrap password"><LockKeyhole />
          <input id="password" type={visible ? 'text' : 'password'} name="password" required
            autoComplete={signup ? 'new-password' : 'current-password'} minLength={8} maxLength={128}
            placeholder={signup ? 'At least 8 characters' : 'Enter your password'} />
          <button type="button" className="icon-button" aria-label={visible ? 'Hide password' : 'Show password'}
            onClick={() => setVisible(!visible)}>{visible ? <EyeOff /> : <Eye />}</button>
        </div>
        {error && <p role="alert">{error}</p>}
        <button className="primary submit" disabled={busy}>
          {busy ? 'Please wait…' : signup ? 'Create account' : 'Log in'}<ArrowRight />
        </button>
        <p className="switch">{signup ? 'Already have an account?' : 'New to SplitTab?'}{' '}
          <button type="button" className="text-button" disabled={busy} onClick={switchMode}>
            {signup ? 'Log in' : 'Create an account'}
          </button>
        </p>
      </form>
    </section>
    <aside className="poster" aria-label="A lakeside road trip">
      <div className="slogan">Good trips.<br /><span>Easy splits.
        <svg viewBox="0 0 320 24" aria-hidden="true"><path d="M4 21Q134 -9 316 11Q326 13 302 15Q136 3 9 24Z" fill="currentColor" /></svg>
      </span></div>
    </aside>
  </main>;
}

function App() {
  const [session, setSession] = useState(null);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    request('session').then(setSession).catch(() => setOffline(true));
  }, []);

  if (offline) return <main className="loading"><Logo /><p>Could not reach the server.</p>
    <button className="text-button" onClick={() => location.reload()}>Try again</button></main>;
  if (!session) return <main className="loading"><Logo /></main>;
  if (!session.user) return <AccountForm onAuth={setSession} expired={session.expired} returning={session.returning} />;

  return <Groups logo={<Logo />} user={session.user} initialGroups={session.groups}
    request={request} onExit={expired => setSession({ user: null, expired, returning: true })} />;
}

createRoot(document.getElementById('root')).render(<App />);

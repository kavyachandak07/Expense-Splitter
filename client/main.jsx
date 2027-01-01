import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowRight, ArrowUpRight, Check, Circle, CircleAlert, Eye, EyeOff, LoaderCircle,
  LockKeyhole, Mail, Pause, Play, QrCode, ReceiptIndianRupee, ShieldCheck, Smartphone,
  UserRound, UsersRound } from 'lucide-react';
import '@fontsource-variable/plus-jakarta-sans';
import { Groups } from './Groups.jsx';
import { MobileField } from './MobileLogin.jsx';
import { CodeFields, GoogleButton } from './AuthOptions.jsx';
import { mobileError, normalizeMobile } from '../shared/mobile.js';
import './style.css';
import './account.css';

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

function GoaScene() {
  const video = useRef(null);
  const [animate, setAnimate] = useState(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const media = window.matchMedia('(min-width: 861px) and (prefers-reduced-motion: no-preference)');
    function update() {
      setPlaying(false);
      setAnimate(media.matches);
    }
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  function togglePlayback() {
    const clip = video.current;
    if (clip.paused) clip.play().catch(() => setPlaying(false));
    else clip.pause();
  }

  return <div className="goa-scene">
    <div className="goa-clip" aria-hidden="true">
      {animate && <video ref={video} src="/goa-trip.mp4" autoPlay muted loop playsInline
        onPlaying={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onError={() => setAnimate(false)} />}
    </div>
    {animate && <button className="goa-toggle" type="button" onClick={togglePlayback}
      aria-label={playing ? 'Pause Goa animation' : 'Play Goa animation'}>
      {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
    </button>}
  </div>;
}

function SplitTabFeatures() {
  return <ul className="signup-features" aria-label="SplitTab features">
    <li>
      <UsersRound aria-hidden="true" />
      <div><strong>Save a group</strong><p>Add friends by name for trips or dinners.</p></div>
    </li>
    <li>
      <ReceiptIndianRupee aria-hidden="true" />
      <div><strong>Preview a split</strong><p>See equal shares or enter exact amounts.</p></div>
    </li>
    <li>
      <QrCode aria-hidden="true" />
      <div><strong>UPI links and QR codes</strong><p>Review and pay in your UPI app.</p></div>
    </li>
  </ul>;
}

function AccountForm({ onAuth, expired, returning }) {
  const [mode, setMode] = useState(returning ? 'email' : 'signup');
  const signup = mode === 'signup';
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(expired ? 'Your session expired. Please log in again.' : '');
  const [issues, setIssues] = useState({});
  const [passwordLength, setPasswordLength] = useState(0);
  const [challenge, setChallenge] = useState(null);
  const [googleCredential, setGoogleCredential] = useState('');
  const [notice, setNotice] = useState('');
  const reset = mode === 'reset';
  const linking = mode === 'link';
  const passwordLogin = mode === 'email' || mode === 'mobile';
  const showPassword = challenge ? reset : mode !== 'otp' && !reset;
  const newPassword = signup || reset;
  const title = challenge ? (reset ? 'Set a new password' : 'Check your email') :
    reset ? 'Forgot password?' : linking ? 'Link Google account' : signup ? 'Create your account' : 'Welcome back';
  const submitText = challenge ? (reset ? 'Reset password' : signup ? 'Verify and create account' : 'Verify and log in') :
    reset ? 'Send reset code' : mode === 'otp' ? 'Send verification code' :
    linking ? 'Link and log in' : signup ? 'Create account' : 'Log in';

  async function authenticate(path, data) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await request(path, data);
      if (result.challenge) {
        setChallenge(result);
        setVisible(false);
        setPasswordLength(0);
        setIssues({});
      } else if (result.confirmEmail) {
        switchMode('link');
        setEmail(result.confirmEmail);
        setGoogleCredential(data.credential);
      } else if (result.reset) {
        switchMode('email');
        setNotice('Password changed. Log in with your new password.');
      } else {
        onAuth(result);
      }
    } catch (err) {
      setError(err.status ? err.message : 'Could not reach the server. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  function submit(event) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    setError('');
    const invalid = {};
    if (challenge && !/^\d{6}$/.test(values.code)) invalid.code = 'Enter the 6-digit code.';
    if (signup && !challenge && !values.name.trim()) invalid.name = 'Enter your full name.';
    if ((mode === 'mobile' || values.mobile?.trim()) && !normalizeMobile(values.mobile)) {
      invalid.mobile = mobileError;
    }
    if (form.elements.email && (!form.elements.email.validity.valid || !values.email.split('@')[1]?.includes('.'))) {
      invalid.email = 'Enter a valid email address.';
    }
    if (showPassword && values.password.length < 8) invalid.password = 'Use at least 8 characters.';
    setIssues(invalid);
    const first = Object.keys(invalid)[0];
    if (first) {
      form.elements.namedItem(first).focus();
      return;
    }
    if (challenge) return authenticate('email/verify', { ...challenge, ...values });
    if (linking) return authenticate('google', { credential: googleCredential, password: values.password });
    if (reset || mode === 'otp') {
      return authenticate('email/request', { email: values.email, purpose: reset ? 'reset' : 'login' });
    }
    authenticate(signup ? 'signup' : 'login', values);
  }

  function switchMode(next) {
    if (next === mode && !challenge) return;
    setChallenge(null);
    setGoogleCredential('');
    setNotice('');
    setMode(next);
    setVisible(false);
    setError('');
    setIssues({});
    setPasswordLength(0);
  }

  function editField(event) {
    const { name, value } = event.target;
    if (name === 'password') setPasswordLength(value.length);
    if (issues[name]) setIssues({ ...issues, [name]: undefined });
    if (error) setError('');
  }

  function fieldError(name) {
    if (!issues[name]) return null;
    return <p className="field-error" role="alert" id={name + '-error'}>{issues[name]}</p>;
  }

  return <main className="auth">
    <div className="auth-brand"><Logo /></div>
    <div className="auth-switch">
      <span>{signup ? 'Already have an account?' : 'New to SplitTab?'}</span>
      <button type="button" disabled={busy} onClick={() => switchMode(signup ? 'email' : 'signup')}>
        {signup ? 'Log in' : 'Sign up'} <ArrowUpRight aria-hidden="true" />
      </button>
    </div>
    <aside className="trip-story" aria-label="Split a trip with friends">
      <div className="story-banner">
        <div className="story-heading">Good times.<br />
          <span>Fair splits.
            <svg viewBox="0 0 344 19" aria-hidden="true">
              <path d="M2 15Q160 -10 319 7Q366 17 318 13Q165 6 7 19Q-3 19 2 15" fill="currentColor" />
            </svg>
          </span>
        </div>
        <svg className="flight" viewBox="0 0 218 150" fill="none" aria-hidden="true">
          <path d="M5 141C40 141 90 101 66 83C50 70 37 108 72 110C107 112 136 76 155 50"
            stroke="currentColor" strokeDasharray="5 7" strokeWidth="2.2" strokeLinecap="round"/>
          <path d="M134 31L204 7L177 68L162 46L145 56L149 40Z" fill="#f5fbdb"/>
          <path d="M149 40L204 7L162 46L145 56Z" fill="#90caa5"/>
          <path d="M156 43L145 56L162 46L204 7Z" fill="#cff78b"/>
        </svg>
      </div>
      <SplitTabFeatures />
      <GoaScene />
    </aside>
    <section className="account">
      <form className="auth-form" onSubmit={submit} onChange={editField} noValidate aria-busy={busy}>
        <h1>{title}</h1>
        {!challenge && !reset && !linking && <>
          <div className="login-methods" role="group" aria-label="Account options">
            <button type="button" disabled={busy} aria-pressed={passwordLogin}
              onClick={() => switchMode('email')}>Password</button>
            <button type="button" disabled={busy} aria-pressed={mode === 'otp'}
              onClick={() => switchMode('otp')}>Email OTP</button>
            <button type="button" disabled={busy} aria-pressed={signup}
              onClick={() => switchMode('signup')}>Register</button>
          </div>
          <GoogleButton request={request} busy={busy} onCredential={credential => authenticate('google', { credential })} />
          <div className="auth-divider">{signup ? 'or sign up with email' : 'or log in with'}</div>
        </>}
        {notice && <p className="auth-notice" role="status">{notice}</p>}
        {linking && <p className="code-help">Enter your SplitTab password for <strong>{email}</strong> to link this Google account.</p>}
        {reset && !challenge && <p className="code-help">Enter your account email to request a 6-digit password reset code.</p>}
        {challenge && <CodeFields key={challenge.challenge} challenge={challenge} busy={busy}
          error={issues.code} onResend={() => authenticate('email/resend', challenge)} />}
        {signup && !challenge && <>
          <label className="field" htmlFor="full-name">Full name</label>
          <div className="input-wrap"><UserRound aria-hidden="true" />
            <input id="full-name" required name="name" autoComplete="name" maxLength={60} placeholder="Your full name"
              aria-invalid={!!issues.name} aria-describedby={issues.name ? 'name-error' : undefined} />
          </div>
          {fieldError('name')}
        </>}
        {passwordLogin && <button type="button" className="text-button field-action" disabled={busy}
          onClick={() => switchMode(mode === 'email' ? 'mobile' : 'email')}>
          {mode === 'email' ? <><Smartphone aria-hidden="true" />Use mobile</> : <><Mail aria-hidden="true" />Use email</>}
        </button>}
        {!challenge && (mode === 'mobile' || signup) && <MobileField optional={signup} error={issues.mobile} value={mobile}
          autoComplete={signup ? 'tel' : 'username'} onChange={e => setMobile(e.target.value)} />}
        {!challenge && !linking && mode !== 'mobile' && <>
          <label className="field" htmlFor="email">Email address</label>
          <div className="input-wrap"><Mail aria-hidden="true" />
            <input id="email" type="email" name="email" autoComplete={signup ? 'email' : 'username'}
              required maxLength={254} placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)}
              aria-invalid={!!issues.email} aria-describedby={issues.email ? 'email-error' : undefined} />
          </div>
          {fieldError('email')}
        </>}
        {mode === 'otp' && !challenge && <p className="hint">Request a 6-digit code at your registered email address.</p>}
        {showPassword && <>
          {(passwordLogin || linking) && <button type="button" disabled={busy} className="text-button field-action"
            onClick={() => switchMode('reset')}>Forgot password?</button>}
          <label className="field" htmlFor="password">{reset ? 'New password' : 'Password'}</label>
          <div className="input-wrap password"><LockKeyhole aria-hidden="true" />
            <input key={mode} id="password" type={visible ? 'text' : 'password'} name="password" required
              aria-invalid={!!issues.password} aria-describedby={issues.password ? 'password-error' : undefined}
              autoComplete={newPassword ? 'new-password' : 'current-password'} minLength={8} maxLength={128}
              placeholder={newPassword ? 'Create a password' : 'Enter your password'} />
            <button type="button" className="icon-button" aria-label={visible ? 'Hide password' : 'Show password'}
              onClick={() => setVisible(!visible)}>{visible ? <EyeOff /> : <Eye />}</button>
          </div>
          {fieldError('password')}
          {newPassword && !issues.password && <p className={'password-guide' + (passwordLength >= 8 ? ' met' : '')}>
            {passwordLength >= 8 ? <Check aria-hidden="true" /> : <Circle aria-hidden="true" />} At least 8 characters
          </p>}
        </>}
        {error && <p role="alert" className="account-error"><CircleAlert aria-hidden="true" />{error}</p>}
        <button className="primary submit" disabled={busy}>
          {busy ? <>Please wait… <LoaderCircle className="auth-spinner" aria-hidden="true" /></> :
            <>{submitText}<ArrowRight aria-hidden="true" /></>}
        </button>
        {challenge || reset || linking
          ? <button className="text-button back-login" type="button" disabled={busy}
              onClick={() => switchMode(challenge ? mode : 'email')}>{challenge ? 'Start again' : 'Back to login'}</button>
          : <p className="account-note"><ShieldCheck aria-hidden="true" />Your groups are private to your account.</p>}
      </form>
    </section>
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

import React, { useEffect, useRef, useState } from 'react';
import { KeyRound } from 'lucide-react';

let identityScript;
function loadGoogle() {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!identityScript) {
    identityScript = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.referrerPolicy = 'strict-origin-when-cross-origin';
      script.async = true;
      script.onload = resolve;
      script.onerror = () => { identityScript = null; reject(new Error('Google unavailable')); };
      document.head.append(script);
    });
  }
  return identityScript;
}

export function GoogleButton({ request, onCredential, busy }) {
  const container = useRef(null);
  const handler = useRef(null);
  const [state, setState] = useState('loading');
  const [hint, setHint] = useState(false);
  useEffect(() => { handler.current = busy ? null : onCredential; }, [busy, onCredential]);

  useEffect(() => {
    let active = true;
    async function start() {
      const { clientId, nonce } = await request('google/config');
      if (!active) return;
      if (!clientId) return setState('unconfigured');
      await loadGoogle();
      if (!active) return;
      const id = window.google.accounts.id;
      id.initialize({ client_id: clientId, nonce, auto_select: false,
        callback: response => { if (active) handler.current?.(response.credential); } });
      id.renderButton(container.current, {
        type: 'standard', text: 'continue_with', size: 'large', shape: 'rectangular',
        width: Math.min(400, container.current.clientWidth),
      });
      setState('ready');
    }
    start().catch(() => { if (active) setState('failed'); });
    return () => { active = false; };
  }, [request]);

  return <div className="google-option">
    <div ref={container} className="google-provider" inert={busy} />
    {state !== 'ready' && <button className="google-button" type="button"
      disabled={busy || state === 'loading'} onClick={() => setHint(true)}>
      <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20">
        <path fill="#4285f4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.56c2.08-1.92 3.28-4.74 3.28-8.09Z"/>
        <path fill="#34a853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.56-2.76c-.98.66-2.23 1.05-3.72 1.05a6.6 6.6 0 0 1-6.2-4.56H2.12v2.84A11 11 0 0 0 12 23Z"/>
        <path fill="#fbbc05" d="M5.8 14.07a6.63 6.63 0 0 1 0-4.14V7.09H2.12a11 11 0 0 0 0 9.82Z"/>
        <path fill="#ea4335" d="M12 5.37c1.62 0 3.06.56 4.2 1.65l3.15-3.15A10.56 10.56 0 0 0 12 1a11 11 0 0 0-9.88 6.09L5.8 9.93A6.6 6.6 0 0 1 12 5.37Z"/>
      </svg>
      Continue with Google
    </button>}
    {hint && <p role="status" className="hint">{state === 'unconfigured'
      ? 'Google sign-in needs a Google client ID on this server. You can use your password instead.'
      : 'Google sign-in could not load. Refresh the page or use another method.'}</p>}
  </div>;
}

export function CodeFields({ challenge, busy, onResend, error }) {
  const [seconds, setSeconds] = useState(challenge.retryAfter);
  useEffect(() => {
    const until = Date.now() + challenge.retryAfter * 1000;
    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setSeconds(remaining);
      if (!remaining) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [challenge]);

  return <>
    <p className="code-help" role="status">
      {challenge.preview
        ? <>Local preview for <strong>{challenge.email}</strong>. Check <code>data/dev-mail/{challenge.purpose}.txt</code> in the project. No email was sent.</>
        : challenge.purpose === 'signup'
          ? <>Enter the code sent to <strong>{challenge.email}</strong> to finish signing up.</>
          : <>If <strong>{challenge.email}</strong> is registered, check your inbox for a code.</>}
      {' '}Codes expire in 10 minutes.
    </p>
    <label className="field" htmlFor="code">6-digit code</label>
    <div className="input-wrap"><KeyRound aria-hidden="true" />
      <input id="code" name="code" type="text" inputMode="numeric" autoComplete="one-time-code"
        required autoFocus maxLength={6} placeholder="000000" aria-invalid={!!error}
        aria-describedby={error ? 'code-error' : undefined} />
    </div>
    {error && <p id="code-error" role="alert" className="field-error">{error}</p>}
    <button type="button" className="text-button resend" onClick={onResend} disabled={busy || seconds > 0}>
      {seconds ? 'Resend in ' + seconds + 's' : 'Resend code'}
    </button>
  </>;
}

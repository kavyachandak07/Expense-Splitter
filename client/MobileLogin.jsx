import React, { useRef, useState } from 'react';
import { Smartphone, X } from 'lucide-react';
import { mobileError, normalizeMobile } from '../shared/mobile.js';

export function MobileField({ optional = false, error, label = 'Mobile number', ...props }) {
  return <>
    <label className="field" htmlFor="mobile">
      {label}{optional && <span className="optional"> (optional)</span>}
    </label>
    <div className="input-wrap">
      <Smartphone aria-hidden="true" />
      <input id="mobile" name="mobile" type="tel" autoComplete="tel" maxLength={24}
        required={!optional} placeholder="+91 98765 43210" aria-invalid={!!error}
        aria-describedby={error ? 'mobile-error' : undefined} {...props} />
    </div>
    {error && <p id="mobile-error" role="alert" className="field-error">{error}</p>}
  </>;
}

export function MobileSettings({ user, request, onExit }) {
  const dialog = useRef(null);
  const [last4, setLast4] = useState(user.mobileLast4);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const removing = event.nativeEvent.submitter?.value === 'remove';
    const { mobile, password } = Object.fromEntries(new FormData(form));
    if (!removing && !normalizeMobile(mobile)) {
      form.elements.mobile.focus();
      return setError(mobileError);
    }
    setBusy(true);
    try {
      const result = await request('account/mobile', { mobile: removing ? null : mobile, password });
      setLast4(result.mobileLast4);
      form.reset();
      setNotice(removing ? 'Mobile login removed. Use your email to log in.' : 'Mobile number saved.');
    } catch (err) {
      if (err.status === 401) return onExit(true);
      setError(err.status ? err.message : 'Could not save changes. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button type="button" className="text-button mobile-settings" aria-label="Mobile login"
      title="Mobile login" aria-haspopup="dialog" onClick={() => {
        setError('');
        setNotice('');
        dialog.current.showModal();
      }}>
      <Smartphone aria-hidden="true" /><span>Mobile login</span>
    </button>
    <dialog className="mobile-dialog" ref={dialog} aria-labelledby="mobile-title"
      onCancel={event => { if (busy) event.preventDefault(); }}
      onClose={() => dialog.current.querySelector('form').reset()}>
      <div className="row">
        <h2 id="mobile-title">Mobile login</h2>
        <button type="button" className="icon-button" aria-label="Close" disabled={busy}
          onClick={() => dialog.current.close()}><X /></button>
      </div>
      <p className="muted">{last4
        ? 'Your login number ends in ' + last4 + '. You can also log in with your email.'
        : 'Add a number to log in with your mobile and password. You can still use your email.'}</p>
      <form onSubmit={save} onChange={() => { setError(''); setNotice(''); }}>
        <MobileField label={last4 ? 'New mobile number' : 'Mobile number'} required={!last4} />
        <label className="field">Current password
          <input type="password" name="password" autoComplete="current-password" required maxLength={128} />
        </label>
        {error && <p role="alert">{error}</p>}
        {notice && <p className="mobile-notice" role="status">{notice}</p>}
        <button className="primary submit" type="submit" disabled={busy}>Save number</button>
        {last4 && <button className="text-button remove-mobile" type="submit" value="remove"
          disabled={busy}>Remove number</button>}
      </form>
    </dialog>
  </>;
}

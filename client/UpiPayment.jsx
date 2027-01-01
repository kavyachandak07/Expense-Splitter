import React, { useEffect, useId, useRef, useState } from 'react';
import { ArrowUpRight, QrCode, ShieldCheck } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { preparePayment } from './upi.js';
import './upi.css';

export default function UpiPayment({ recipient }) {
  const id = useId();
  const panel = useRef(null);
  const [fields, setFields] = useState({ name: recipient, upiId: '', amount: '' });
  const [touched, setTouched] = useState({});
  const [showQr, setShowQr] = useState(false);
  const [opened, setOpened] = useState(false);
  const payment = preparePayment(fields.name, fields.upiId, fields.amount);

  useEffect(() => {
    panel.current.scrollIntoView({ block: 'nearest' });
  }, [showQr]);

  function field(key, label, props) {
    const error = touched[key] && payment.errors[key];
    const errorId = id + '-' + key;
    return <label className={'field upi-' + key}>{label}
      <input {...props} value={fields[key]} autoComplete="off" required
        aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined}
        onChange={event => {
          setFields({ ...fields, [key]: event.target.value });
          setShowQr(false);
          setOpened(false);
        }}
        onBlur={() => setTouched(current => ({ ...current, [key]: true }))} />
      {error && <span className="upi-error" id={errorId}>{error}</span>}
    </label>;
  }

  return <section ref={panel} className="upi-panel" aria-label="Pay via UPI">
    <div className="upi-inputs">
      {field('name', 'Recipient name', { maxLength: 60, placeholder: 'Full name' })}
      {field('upiId', 'UPI ID', { placeholder: 'name@bank', autoCapitalize: 'none', spellCheck: false, autoCorrect: 'off' })}
      {field('amount', 'Amount (₹)', { inputMode: 'decimal', placeholder: '0.00' })}
    </div>
    <p className="upi-tip"><ShieldCheck aria-hidden="true" />Check the recipient’s name and amount in your UPI app before you pay.</p>
    <div className="upi-actions">
      {payment.url ?
        <a className="primary" href={payment.url} rel="noreferrer" onClick={() => setOpened(true)}>
          Pay ₹{payment.amount} via UPI <ArrowUpRight aria-hidden="true" />
        </a> :
        <button className="primary" type="button" disabled>Pay via UPI <ArrowUpRight aria-hidden="true" /></button>}
      <button type="button" className="secondary" disabled={!payment.url}
        aria-expanded={showQr} aria-controls={id + '-qr'} onClick={() => setShowQr(!showQr)}>
        <QrCode aria-hidden="true" />{showQr ? 'Hide QR code' : 'Show QR code'}
      </button>
    </div>
    <div hidden={!showQr} id={id + '-qr'}>
      {showQr && payment.url && <div className="upi-qr">
        <QRCodeSVG value={payment.url} size={196} level="M" marginSize={4} title="UPI payment QR code" />
        <div><strong>Scan with your UPI app</strong>
          <p>{payment.name} · ₹{payment.amount}</p><p>{payment.upiId}</p>
        </div>
      </div>}
    </div>
    <p className="hint" role="status">
      {opened ? 'Check your UPI app for the payment status before trying again. SplitTab hasn’t recorded a payment.' :
        'On a laptop, use the QR code. SplitTab doesn’t save the UPI ID or update balances here.'}
    </p>
  </section>;
}

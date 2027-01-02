import { useRef, useState } from "react";
import { getMyUpi, removeMyUpi, saveMyUpi } from "../../api/expenses";
import useLoad, { useAction } from "../../hooks/useLoad";
import { QRCodeSVG } from "qrcode.react";
import { useAuth } from "../../auth/AuthContext";
import { Alert } from "../Fields";
import ShareQrButton from "../QrShare";

const UPI = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,63}@[a-zA-Z][a-zA-Z0-9]{1,31}$/;

export default function UpiPanel({ onChanged, art = "", icon = null, showMyQr = false }) {
  const { user } = useAuth();
  const [qrOpen, setQrOpen] = useState(false);
  const qrBox = useRef(null);
  const { data, loading, error: loadError, reload } = useLoad(getMyUpi, []);
  const [value, setValue] = useState("");
  const [editing, setEditing] = useState(false);
  const [localError, setLocalError] = useState("");
  const [ok, setOk] = useState("");
  const save = useAction();
  const remove = useAction();

  const current = data?.upiId || null;

  async function onSave(e) {
    e.preventDefault();
    setLocalError("");
    setOk("");
    const v = value.trim();
    if (!UPI.test(v)) return setLocalError("That does not look like a UPI id. It should look like name@bank.");
    if (await save.run(() => saveMyUpi(v))) {
      setEditing(false);
      setValue("");
      setOk("UPI id saved.");
      reload();
      onChanged?.();
    }
  }

  async function onRemove() {
    if (await remove.run(() => removeMyUpi())) {
      setOk("UPI id removed.");
      reload();
      onChanged?.();
    }
  }

  return (
    <section className="panel upi-panel" aria-labelledby="upi-h">
      {art && <img className="upi-art" src={art} alt="" onError={(e) => (e.currentTarget.style.display = "none")} />}
      <h2 id="upi-h">
        {icon}
        Your UPI id
      </h2>
      <p className="subtitle">
        <span className="upi-description">Friends use it to pay you from this app. Only people who need to pay you can see the pay button, not your id elsewhere.</span>
        <span className="upi-mobile-description">Friends who owe you money can pay you using this UPI ID.</span>
      </p>

      {loadError && <Alert message="UPI is not available right now." />}
      {!loading && !loadError && !editing && (
        <div className="setting-line">
          {current ? <code className="upi-id">{current}</code> : <span className="muted">Not set</span>}
          <span className="actions-row">
            <button className="btn ghost small" onClick={() => { setEditing(true); setValue(current || ""); setOk(""); }}>
              {current ? "Change" : "Add UPI id"}
            </button>
            {current && showMyQr && (
              <button className="btn ghost small" onClick={() => setQrOpen((v) => !v)} aria-expanded={qrOpen}>
                {qrOpen ? "Hide my QR" : "Show my QR"}
              </button>
            )}
            {current && (
              <button className="btn ghost small danger-text" onClick={onRemove} disabled={remove.busy}>
                Remove
              </button>
            )}
          </span>
        </div>
      )}

      {editing && (
        <form onSubmit={onSave} noValidate className="inline-form">
          <label htmlFor="upi-input" className="sr-only">
            UPI id
          </label>
          <input id="upi-input" value={value} onChange={(e) => setValue(e.target.value)} placeholder="yourname@okaxis" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
          <button className="btn primary small" type="submit" disabled={save.busy}>
            {save.busy ? "Saving…" : "Save"}
          </button>
          <button className="btn ghost small" type="button" onClick={() => { setEditing(false); setLocalError(""); save.setError(""); }}>
            Cancel
          </button>
        </form>
      )}
        {current && showMyQr && qrOpen && (
        <div className="qr my-qr" ref={qrBox}>
          <QRCodeSVG value={`upi://pay?pa=${current}&pn=${encodeURIComponent(user?.name || "")}&cu=INR`} size={208} level="M" includeMargin />
          <p className="hint">Anyone can scan this with GPay, PhonePe or Paytm to pay you. They type the amount themselves.</p>
          <p className="qr-id">
            <ShareQrButton boxRef={qrBox} caption={`Pay ${user?.name || "me"} on UPI`} filename="my-upi-qr.png" />
          </p>
        </div>
      )}
      <Alert message={localError || save.error || remove.error} />
      <Alert message={ok} kind="success" />
    </section>
  );
}

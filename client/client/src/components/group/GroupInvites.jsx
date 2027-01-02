import { useState } from "react";
import { cancelInvite, listGroupInvites, sendInvite } from "../../api/groups";
import useLoad, { useAction } from "../../hooks/useLoad";
import { Alert } from "../Fields";
import { formatDate } from "../Bits";
import useLive from "../../hooks/useLive";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function GroupInvites({ group }) {
  const { data: invites, error: loadError, reload } = useLoad(() => listGroupInvites(group.id), [group.id]);
  useLive(reload, { types: ["group", "invites"], groupId: group.id });
  const [email, setEmail] = useState("");
  const [localError, setLocalError] = useState("");
  const [sent, setSent] = useState("");
  const send = useAction();
  const cancel = useAction();

  async function onSubmit(e) {
    e.preventDefault();
    setLocalError("");
    setSent("");
    send.setError("");
    const clean = email.trim().toLowerCase();
    if (!EMAIL.test(clean)) return setLocalError("Enter a valid email address.");
    const ok = await send.run(() => sendInvite(group.id, clean));
    if (ok) {
      setSent(`Invitation sent to ${clean}.`);
      setEmail("");
      reload();
    }
  }

  async function onCancel(invite) {
    const ok = await cancel.run(() => cancelInvite(group.id, invite.id));
    if (ok) reload();
  }

  return (
    <section className="panel" aria-labelledby="invite-h">
      <h2 id="invite-h">Invite people</h2>
      <p className="subtitle">They get an email. They join only after they accept.</p>
      <form onSubmit={onSubmit} noValidate className="inline-form">
        <label htmlFor="invite-email" className="sr-only">
          Email address
        </label>
        <input
          id="invite-email"
          type="email"
          inputMode="email"
          autoComplete="off"
          placeholder="friend@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <button className="btn primary small" type="submit" disabled={send.busy}>
          {send.busy ? "Sending…" : "Send invite"}
        </button>
      </form>
      <Alert message={localError || send.error} />
      <Alert message={sent} kind="success" />

      {loadError && <Alert message={loadError.message} />}
      {invites && invites.length > 0 && (
        <>
          <h3>Waiting for a reply</h3>
          <ul className="list">
            {invites.map((i) => (
              <li key={i.id} className="row">
                <span className="row-main">
                  <span className="row-title">{i.email}</span>
                  {i.expiresAt && <span className="row-sub">Expires {formatDate(i.expiresAt)}</span>}
                </span>
                <button className="btn link danger-text" onClick={() => onCancel(i)} disabled={cancel.busy}>
                  Cancel
                </button>
              </li>
            ))}
          </ul>
          <Alert message={cancel.error} />
        </>
      )}
    </section>
  );
}
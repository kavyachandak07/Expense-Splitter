import { Link, useNavigate } from "react-router-dom";
import { acceptInvite, declineInvite, invitesChanged, listMyInvites } from "../api/groups";
import useLoad, { useAction } from "../hooks/useLoad";
import useLive from "../hooks/useLive";
import { Alert } from "../components/Fields";
import { LoadError, Spinner, formatDate } from "../components/Bits";

function InviteRow({ invite, onDone }) {
  const navigate = useNavigate();
  const accept = useAction();
  const decline = useAction();
  const busy = accept.busy || decline.busy;

  async function onAccept() {
    if (await accept.run(() => acceptInvite(invite.id))) {
      invitesChanged();
      navigate(invite.groupId ? `/groups/${invite.groupId}` : "/", { replace: true });
    }
  }

  async function onDecline() {
    if (await decline.run(() => declineInvite(invite.id))) {
      invitesChanged();
      onDone();
    }
  }

  return (
    <li className="invite-card">
      <div>
        <strong className="row-title">{invite.groupName}</strong>
        <p className="row-sub">
          {invite.invitedBy ? `Invited by ${invite.invitedBy}` : "You were invited"}
          {invite.createdAt ? ` · ${formatDate(invite.createdAt)}` : ""}
        </p>
      </div>
      <div className="invite-actions">
        <button className="btn primary small" onClick={onAccept} disabled={busy}>
          {accept.busy ? "Joining…" : "Accept"}
        </button>
        <button className="btn ghost small" onClick={onDecline} disabled={busy}>
          {decline.busy ? "…" : "Decline"}
        </button>
      </div>
      <Alert message={accept.error || decline.error} />
    </li>
  );
}

export default function InviteInbox() {
  const { data: invites, error, loading, reload } = useLoad(listMyInvites, []);
  useLive(reload, { types: ["invites"] });

  return (
    <>
      <Link to="/" className="back-link">
        ← Groups
      </Link>
      <h1>Invitations</h1>
      <p className="subtitle">Groups that invited you. You join only when you accept.</p>

      {loading && !invites && <Spinner />}
      {error && <LoadError error={error} onRetry={reload} />}

      {invites && invites.length === 0 && (
        <div className="panel empty">
          <h2>No invitations</h2>
          <p className="subtitle">When someone invites you to a group, it shows up here.</p>
        </div>
      )}

      {invites && invites.length > 0 && (
        <ul className="list cards">
          {invites.map((i) => (
            <InviteRow key={i.id} invite={i} onDone={reload} />
          ))}
        </ul>
      )}
    </>
  );
}
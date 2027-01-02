import { useState } from "react";
import { removeMember } from "../../api/groups";
import { useAction } from "../../hooks/useLoad";
import { Avatar } from "../Bits";
import { ConfirmDialog } from "../Dialog";

export default function GroupMembers({ group, user, onChanged }) {
  const [target, setTarget] = useState(null);
  const { busy, error, run, setError } = useAction();

  async function confirmRemove() {
    const ok = await run(() => removeMember(group.id, target.id));
    if (ok) {
      setTarget(null);
      onChanged();
    }
  }

  function close() {
    setTarget(null);
    setError("");
  }

  return (
    <section className="panel" aria-labelledby="members-h">
      <h2 id="members-h">Members ({group.members.length})</h2>
      <ul className="list">
        {group.members.map((m) => {
          const isOwnerRow = m.userId && m.userId === group.ownerId;
          const isMe = m.userId && m.userId === user.id;
          return (
            <li key={m.id} className="row">
              <Avatar name={m.name} />
              <span className="row-main">
                <span className="row-title">
                  {m.name}
                  {isMe && <span className="you"> (you)</span>}
                </span>
                {m.email && <span className="row-sub">{m.email}</span>}
              </span>
              {isOwnerRow && <span className="badge">Owner</span>}
              {group.isOwner && !isOwnerRow && (
                <button className="btn link danger-text" onClick={() => setTarget(m)}>
                  Remove
                </button>
              )}
            </li>
          );
        })}
      </ul>

      <ConfirmDialog
        open={Boolean(target)}
        title="Remove member?"
        confirmLabel="Remove"
        danger
        busy={busy}
        error={error}
        onConfirm={confirmRemove}
        onCancel={close}
      >
        <p>
          Remove <strong>{target?.name}</strong> from <strong>{group.name}</strong>? Members who already have expenses in the group
          cannot be removed.
        </p>
      </ConfirmDialog>
    </section>
  );
}
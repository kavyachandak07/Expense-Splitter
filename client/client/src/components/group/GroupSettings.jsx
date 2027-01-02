import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { deleteGroup, leaveGroup, transferOwnership } from "../../api/groups";
import { useAction } from "../../hooks/useLoad";
import { ConfirmDialog } from "../Dialog";

export default function GroupSettings({ group, user, onChanged }) {
  const navigate = useNavigate();
  const [dialog, setDialog] = useState(null);
  const [newOwnerId, setNewOwnerId] = useState("");
  const { busy, error, run, setError } = useAction();

  const candidates = group.members.filter((m) => m.userId && m.userId !== user.id);
  const chosen = candidates.find((m) => m.id === newOwnerId);

  function close() {
    setDialog(null);
    setError("");
  }

  async function onLeave() {
    if (await run(() => leaveGroup(group.id))) navigate("/", { replace: true });
  }

  async function onTransfer() {
    if (await run(() => transferOwnership(group.id, chosen))) {
      close();
      setNewOwnerId("");
      onChanged();
    }
  }

  async function onDelete() {
    if (await run(() => deleteGroup(group.id))) navigate("/", { replace: true });
  }

  return (
    <section className="panel danger-zone" aria-labelledby="settings-h">
      <h2 id="settings-h">Group settings</h2>

      {!group.isOwner && (
        <div className="setting">
          <div>
            <strong>Leave this group</strong>
            <p className="row-sub">You will no longer see it. You cannot leave while you have expenses in it.</p>
          </div>
          <button className="btn ghost small danger-text" onClick={() => setDialog("leave")}>
            Leave group
          </button>
        </div>
      )}

      {group.isOwner && (
        <>
          <div className="setting">
            <div>
              <strong>Transfer ownership</strong>
              <p className="row-sub">Hand the group to another member. You stay as a normal member.</p>
              {candidates.length > 0 ? (
                <select value={newOwnerId} onChange={(e) => setNewOwnerId(e.target.value)} aria-label="New owner">
                  <option value="">Choose a member…</option>
                  {candidates.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              ) : (
                <p className="row-sub">Invite someone first. Only members can become the owner.</p>
              )}
            </div>
            <button className="btn ghost small" disabled={!chosen} onClick={() => setDialog("transfer")}>
              Transfer
            </button>
          </div>

          <div className="setting">
            <div>
              <strong>Delete this group</strong>
              <p className="row-sub">Removes the group and everything in it for everyone. This cannot be undone.</p>
            </div>
            <button className="btn danger small" onClick={() => setDialog("delete")}>
              Delete group
            </button>
          </div>
        </>
      )}

      <ConfirmDialog open={dialog === "leave"} title="Leave group?" confirmLabel="Leave" danger busy={busy} error={error} onConfirm={onLeave} onCancel={close}>
        <p>
          Leave <strong>{group.name}</strong>? You would need a new invite to join again.
        </p>
      </ConfirmDialog>

      <ConfirmDialog open={dialog === "transfer"} title="Transfer ownership?" confirmLabel="Transfer" busy={busy} error={error} onConfirm={onTransfer} onCancel={close}>
        <p>
          Make <strong>{chosen?.name}</strong> the owner of <strong>{group.name}</strong>? Only the owner can invite, remove members and delete the group.
        </p>
      </ConfirmDialog>

      <ConfirmDialog
        open={dialog === "delete"}
        title="Delete group?"
        confirmLabel="Delete forever"
        danger
        busy={busy}
        error={error}
        requireText={group.name}
        onConfirm={onDelete}
        onCancel={close}
      >
        <p>
          This permanently deletes <strong>{group.name}</strong> for all members.
        </p>
      </ConfirmDialog>
    </section>
  );
}
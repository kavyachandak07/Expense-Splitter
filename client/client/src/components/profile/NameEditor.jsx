import { useState } from "react";
import { changeName, getNameStatus } from "../../api/profile";
import { useAuth } from "../../auth/AuthContext";
import useLoad, { useAction } from "../../hooks/useLoad";
import { Alert } from "../Fields";

const fmt = (iso) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

export default function NameEditor() {
  const { user, renameUser } = useAuth();
  const { data: status, reload } = useLoad(getNameStatus, []);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [localError, setLocalError] = useState("");
  const [ok, setOk] = useState("");
  const save = useAction();

  const locked = status && !status.canChange;

  async function onSave(e) {
    e.preventDefault();
    setLocalError("");
    const name = value.replace(/\s+/g, " ").trim();
    if (name.length < 2) return setLocalError("Name must be at least 2 characters.");
    if (name.length > 60) return setLocalError("Name can be at most 60 characters.");
    if (name === user?.name) return setEditing(false);
    if (await save.run(() => changeName(name))) {
      renameUser(name);
      setEditing(false);
      setOk("Name updated.");
      reload();
    } else {
      reload();
    }
  }

  if (!editing) {
    return (
      <div className="pf-name">
        <button type="button" className="pf-pill" disabled={locked} onClick={() => { setEditing(true); setValue(user?.name || ""); setOk(""); }}>
          Change name
        </button>
        {locked && <p className="pf-name-note">You can change your name again on {fmt(status.nextChangeAt)}.</p>}
        {!locked && <p className="pf-name-note">You can change it once a week.</p>}
        <Alert message={ok} kind="success" />
      </div>
    );
  }

  return (
    <form className="pf-name" onSubmit={onSave} noValidate>
      <label htmlFor="new-name" className="sr-only">
        New name
      </label>
      <div className="pf-name-row">
        <input id="new-name" value={value} onChange={(e) => setValue(e.target.value)} maxLength={60} autoComplete="name" autoFocus />
        <button className="btn primary small" type="submit" disabled={save.busy}>
          {save.busy ? "Saving…" : "Save"}
        </button>
        <button className="btn ghost small" type="button" onClick={() => { setEditing(false); setLocalError(""); save.setError(""); }}>
          Cancel
        </button>
      </div>
      <p className="pf-name-note">After saving you can't change it again for 7 days.</p>
      <Alert message={localError || save.error} />
    </form>
  );
}
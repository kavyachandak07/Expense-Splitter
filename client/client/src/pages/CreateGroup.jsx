import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { createGroup } from "../api/groups";
import { Alert, TextField } from "../components/Fields";

export default function CreateGroup() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setError("");
    const cleanName = name.replace(/\s+/g, " ").trim();
    if (cleanName.length < 2) return setError("Give the group a name (at least 2 characters).");
    if (cleanName.length > 60) return setError("The name can be at most 60 characters.");

    setBusy(true);
    try {
      const group = await createGroup({ name: cleanName, description: description.trim() }, user.id);
      navigate(group.id ? `/groups/${group.id}` : "/", { replace: true });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <>
      <Link to="/" className="back-link">
        ← Groups
      </Link>
      <h1>Create a group</h1>
      <p className="subtitle">You can invite people by email on the next screen.</p>
      <form onSubmit={onSubmit} noValidate className="panel form-panel">
        <TextField
          id="name"
          label="Group name"
          placeholder="Goa trip, Room 204, Chess club…"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={60}
          autoFocus
          required
        />
        <div className="field">
          <label htmlFor="description">
            Description <span className="optional">(optional)</span>
          </label>
          <textarea
            id="description"
            name="description"
            rows={3}
            maxLength={200}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What is this group for?"
          />
        </div>
        <Alert message={error} />
        <button className="btn primary" type="submit" disabled={busy}>
          {busy ? "Creating…" : "Create group"}
        </button>
      </form>
    </>
  );
}
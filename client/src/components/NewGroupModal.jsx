import { useState } from "react";
import { api } from "../api/client.js";
import { useAuth } from "../hooks/useAuth.js";
import { GroupAvatar, UserAvatar } from "./Avatar.jsx";
import Modal from "./Modal.jsx";
import PickImage from "./PickImage.jsx";

export default function NewGroupModal({ onClose, onCreated }) {
  const { user } = useAuth();
  const [name, setName] = useState("");
  const [photo, setPhoto] = useState(null);
  const [username, setUsername] = useState("");
  const [people, setPeople] = useState([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  // Returns the new list of people, or null if the username isn't valid
  async function addPerson() {
    const wanted = username.trim();
    if (!wanted) return people;
    try {
      const found = await api(`/users/lookup?username=${encodeURIComponent(wanted)}`);
      setError("");
      setUsername("");
      if (found.id === user.id || people.some((p) => p.id === found.id)) return people;
      const next = [...people, found];
      setPeople(next);
      return next;
    } catch (err) {
      setError(err.message);
      return null;
    }
  }

  async function onSubmit(e) {
    e.preventDefault();
    if (!name.trim()) return setError("Give the group a name");
    setSaving(true);
    try {
      const members = await addPerson(); // in case a username is typed but not added yet
      if (!members) return;
      const group = await api("/groups", { method: "POST", body: { name, usernames: members.map((p) => p.username) } });
      if (photo) {
        const body = new FormData();
        body.append("image", photo);
        await api(`/groups/${group.id}/image`, { method: "PUT", body }).catch(() => {}); // can be added later
      }
      onCreated(group);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title="New group" onClose={onClose}>
      <form onSubmit={onSubmit} noValidate>
        <div className="field">
          <label htmlFor="group-name">Group name</label>
          <input id="group-name" className="input" maxLength={60} placeholder="Goa trip" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field photo-field">
          {!photo && <GroupAvatar group={{ id: 0, name: name.trim() || "?" }} />}
          <PickImage onPick={setPhoto}>{photo ? "Change picture" : "Add group picture (optional)"}</PickImage>
          {photo && <small className="dim">{photo.name}</small>}
        </div>
        <div className="field">
          <label htmlFor="group-people">Add people by username</label>
          <div className="with-btn">
            <input
              id="group-people"
              className="input"
              autoCapitalize="none"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addPerson();
                }
              }}
            />
            <button type="button" className="btn" onClick={addPerson}>Add</button>
          </div>
          <ul className="chips">
            <li><UserAvatar user={user} /> You</li>
            {people.map((p) => (
              <li key={p.id}>
                <UserAvatar user={p} /> {p.name}
                <button type="button" aria-label={`Remove ${p.name}`} onClick={() => setPeople(people.filter((x) => x.id !== p.id))}>×</button>
              </li>
            ))}
          </ul>
        </div>
        {error && <p className="msg error center" role="alert">{error}</p>}
        <button className="btn-primary" disabled={saving}>{saving ? "Creating…" : "Create group"}</button>
      </form>
    </Modal>
  );
}

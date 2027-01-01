import { useState } from "react";
import { api, forgetPicture } from "../api/client.js";
import { UserAvatar } from "../components/Avatar.jsx";
import PickImage from "../components/PickImage.jsx";
import { useAuth } from "../hooks/useAuth.js";

export default function Profile() {
  const { user, setUser, signOut } = useAuth();
  const [name, setName] = useState(user.name);
  const [message, setMessage] = useState(null); // { ok, text }

  async function save(action, text) {
    setMessage(null);
    try {
      setUser(await action());
      setMessage({ ok: true, text });
    } catch (err) {
      setMessage({ ok: false, text: err.message });
    }
  }

  function changePhoto(file) {
    const body = new FormData();
    body.append("image", file);
    save(async () => {
      const updated = await api("/users/me/avatar", { method: "PUT", body });
      forgetPicture(`/users/${user.id}/avatar`);
      // photoVersion makes every copy of your picture on the page load again
      return { ...updated, photoVersion: (user.photoVersion || 0) + 1 };
    }, "Picture updated");
  }

  return (
    <section className="page form-page">
      <h1>Profile</h1>
      <div className="panel glass">
        <div className="profile-top">
          <UserAvatar user={user} key={user.photoVersion} className="big" />
          <div className="item-main">
            <strong>@{user.username}</strong>
            <small>{user.email}</small>
          </div>
          <PickImage onPick={changePhoto}>{user.has_avatar ? "Change picture" : "Add picture"}</PickImage>
        </div>
        <form
          className="field"
          onSubmit={(e) => {
            e.preventDefault();
            save(async () => ({ ...user, ...(await api("/users/me", { method: "PATCH", body: { name } })) }), "Name saved");
          }}
        >
          <label htmlFor="name">Name</label>
          <div className="with-btn">
            <input id="name" className="input" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
            <button className="btn" disabled={!name.trim() || name.trim() === user.name}>Save</button>
          </div>
        </form>
        {message && <p className={`msg ${message.ok ? "ok" : "error"}`} role="status">{message.text}</p>}
        <button className="btn sign-out" onClick={signOut}>Sign out</button>
      </div>
    </section>
  );
}

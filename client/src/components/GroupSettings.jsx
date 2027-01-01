import { useState } from "react";
import { api, forgetPicture } from "../api/client.js";
import { useAuth } from "../hooks/useAuth.js";
import ConfirmButton from "./ConfirmButton.jsx";
import { GroupAvatar, UserAvatar } from "./Avatar.jsx";
import Modal from "./Modal.jsx";
import PickImage from "./PickImage.jsx";

export default function GroupSettings({ group, onClose, onChanged, onLeft }) {
  const { user } = useAuth();
  const [name, setName] = useState(group.name);
  const [username, setUsername] = useState("");
  const [error, setError] = useState("");
  const isCreator = group.created_by === user.id;
  const base = `/groups/${group.id}`;

  async function run(action, after = onChanged) {
    setError("");
    try {
      await action();
      after();
    } catch (err) {
      setError(err.message);
    }
  }

  function changePicture(file) {
    const body = new FormData();
    body.append("image", file);
    run(async () => {
      await api(`${base}/image`, { method: "PUT", body });
      forgetPicture(`${base}/image`);
    });
  }

  return (
    <Modal title="Group settings" onClose={onClose}>
      <div className="field photo-field">
        <GroupAvatar group={group} key={group.version} />
        <PickImage onPick={changePicture}>{group.has_image ? "Change picture" : "Add picture"}</PickImage>
      </div>
      <form
        className="field"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => api(base, { method: "PATCH", body: { name } }));
        }}
      >
        <label htmlFor="rename">Group name</label>
        <div className="with-btn">
          <input id="rename" className="input" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn" disabled={!name.trim() || name.trim() === group.name}>Save</button>
        </div>
      </form>
      <form
        className="field"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await api(`${base}/members`, { method: "POST", body: { username } });
            setUsername("");
          });
        }}
      >
        <label htmlFor="add-member">Add someone by username</label>
        <div className="with-btn">
          <input id="add-member" className="input" autoCapitalize="none" value={username} onChange={(e) => setUsername(e.target.value)} />
          <button className="btn" disabled={!username.trim()}>Add</button>
        </div>
      </form>
      {error && <p className="msg error center" role="alert">{error}</p>}

      <ul className="list">
        {group.members.map(({ user: m }) => {
          const me = m.id === user.id;
          return (
            <li className="item" key={m.id}>
              <UserAvatar user={m} />
              <div className="item-main">
                <strong>{me ? "You" : m.name}</strong>
                <small>@{m.username}{m.id === group.created_by && ", created the group"}</small>
              </div>
              {m.id !== group.created_by && (me || isCreator) && (
                <ConfirmButton
                  onConfirm={() => run(() => api(`${base}/members/${m.id}`, { method: "DELETE" }), me ? onLeft : onChanged)}
                >
                  {me ? "Leave" : "Remove"}
                </ConfirmButton>
              )}
            </li>
          );
        })}
      </ul>
      {isCreator && (
        <ConfirmButton
          className="btn danger-btn"
          question="Delete the group and all its history?"
          onConfirm={() => run(() => api(base, { method: "DELETE" }), onLeft)}
        >
          Delete group
        </ConfirmButton>
      )}
    </Modal>
  );
}

import { useState } from "react";
import { GroupAvatar } from "../components/Avatar.jsx";
import GroupSettings from "../components/GroupSettings.jsx";
import NewGroupModal from "../components/NewGroupModal.jsx";
import { useApi } from "../hooks/useApi.js";
import { plural } from "../lib/format.js";

// Loads one group and shows its members and settings
function OpenGroup({ id, version, onClose, onChanged, onLeft }) {
  const { data: group, error, reload } = useApi(`/groups/${id}`);
  if (error) return <p className="notice" role="alert">{error}</p>;
  if (!group) return null;
  return (
    <GroupSettings
      group={{ ...group, version }}
      onClose={onClose}
      onChanged={() => {
        reload();
        onChanged();
      }}
      onLeft={onLeft}
    />
  );
}

export default function Groups() {
  const { data: groups, error, reload } = useApi("/groups");
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [version, setVersion] = useState(0); // redraws the group pictures after one changes

  function refresh() {
    setVersion((v) => v + 1);
    reload();
  }

  return (
    <section className="page">
      <div className="page-head">
        <h1>Groups</h1>
        <button className="btn gold" onClick={() => setCreating(true)}>New group</button>
      </div>

      {error && <p className="notice" role="alert">{error}</p>}
      {!groups && !error && <p className="notice">Loading…</p>}
      {groups?.length === 0 && (
        <p className="notice">You're not in any group yet. Create one for your room, trip or mess table.</p>
      )}
      <ul className="group-list">
        {groups?.map((g) => (
          <li key={g.id}>
            <button className="group-card glass" onClick={() => setOpenId(g.id)}>
              <GroupAvatar group={g} key={version} />
              <div className="item-main">
                <strong>{g.name}</strong>
                <small>{plural(g.members.length, "member")}: {g.members.map((m) => m.name).join(", ")}</small>
              </div>
            </button>
          </li>
        ))}
      </ul>

      {creating && (
        <NewGroupModal
          onClose={() => setCreating(false)}
          onCreated={(g) => {
            setCreating(false);
            setOpenId(g.id);
            refresh();
          }}
        />
      )}
      {openId && (
        <OpenGroup
          id={openId}
          version={version}
          onClose={() => setOpenId(null)}
          onChanged={refresh}
          onLeft={() => {
            setOpenId(null);
            refresh();
          }}
        />
      )}
    </section>
  );
}

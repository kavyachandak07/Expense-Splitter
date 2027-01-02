import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { getGroup, updateGroup } from "../api/groups";
import { getSettlePlan } from "../api/expenses";
import useLoad, { useAction } from "../hooks/useLoad";
import useLive from "../hooks/useLive";
import { Alert, TextField } from "../components/Fields";
import { Dialog } from "../components/Dialog";
import { LoadError, Spinner } from "../components/Bits";
import GroupMembers from "../components/group/GroupMembers";
import GroupInvites from "../components/group/GroupInvites";
import GroupSettings from "../components/group/GroupSettings";
import ExpensesTab from "../components/expenses/ExpensesTab";
import BalancesTab from "../components/expenses/BalancesTab";
import SettleTab from "../components/expenses/SettleTab";
import ActivityTab from "../components/expenses/ActivityTab";
import InsightsTab from "../components/expenses/InsightsTab";

const IMG = { friends: "/group dashboard.webp" };

function TabIcon({ name }) {
  const paths = {
    expenses: "M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm3 5h6M9 12h6M9 16h3",
    balances: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
    settle: "M4 12h13m-4-5 5 5-5 5",
    insights: "M5 20V10M12 20V4M19 20v-7",
    activity: "M13 2 4 14h7l-1 8 9-12h-7Z",
    members: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 10a7 7 0 0 1 14 0M17 4a4 4 0 0 1 0 7m3 10a7 7 0 0 0-3-5.7",
  };
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}

const TABS = [
  ["expenses", "Expenses"],
  ["balances", "Balances"],
  ["settle", "Settle up"],
  ["insights", "Insights"],
  ["activity", "Activity"],
  ["members", "Members"],
];

function EditGroupDialog({ group, open, onClose, onSaved }) {
  const [name, setName] = useState(group.name);
  const [description, setDescription] = useState(group.description);
  const [localError, setLocalError] = useState("");
  const { busy, error, run, setError } = useAction();

  useEffect(() => {
    if (open) {
      setName(group.name);
      setDescription(group.description);
      setLocalError("");
      setError("");
    }

  }, [open]);

  async function onSubmit(e) {
    e.preventDefault();
    setLocalError("");
    const cleanName = name.replace(/\s+/g, " ").trim();
    if (cleanName.length < 2) return setLocalError("Give the group a name (at least 2 characters).");
    if (cleanName.length > 60) return setLocalError("The name can be at most 60 characters.");

    const changes = {};
    if (cleanName !== group.name) changes.name = cleanName;
    if (description.trim() !== group.description) changes.description = description.trim();
    if (Object.keys(changes).length === 0) return onClose();

    if (await run(() => updateGroup(group.id, changes))) {
      onClose();
      onSaved();
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title="Edit group">
      <form onSubmit={onSubmit} noValidate>
        <TextField id="edit-name" label="Group name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
        <div className="field">
          <label htmlFor="edit-description">Description</label>
          <textarea id="edit-description" rows={3} maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <Alert message={localError || error} />
        <div className="dialog-actions">
          <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
export default function GroupDetail() {
  const { groupId } = useParams();
  const { user } = useAuth();
  const { data: group, error, loading, reload } = useLoad(() => getGroup(groupId, user.id), [groupId, user.id]);
  const [editing, setEditing] = useState(false);
  useLive(reload, { types: ["group"], groupId });

  const { data: plan, reload: reloadPlan } = useLoad(() => getSettlePlan(groupId).catch(() => null), [groupId]);
  useLive(reloadPlan, { types: ["group"], groupId });
  const waitingForMe = plan?.pending?.filter((p) => p.canConfirm).length || 0;
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([k]) => k === params.get("tab")) ? params.get("tab") : "expenses";

  if (loading && !group) return <Spinner />;

  if (error && !group) {
    const notFound = error.status === 404;
    return (
      <>
        <Link to="/" className="back-link">
          ← Groups
        </Link>
        {notFound ? (
          <div className="panel empty">
            <h2>Group not found</h2>
            <p className="subtitle">It may have been deleted, or you are no longer a member.</p>
          </div>
        ) : (
          <LoadError error={error} onRetry={reload} />
        )}
      </>
    );
  }

  const myMemberId = group.members.find((m) => m.userId === user.id)?.id || "";
  const initial = (group.name.trim()[0] || "G").toUpperCase();

  return (
    <div className="gd">
      <aside className="gd-art" aria-hidden="true">
        <p className="gd-script">
          <span>Split Smart.</span>
          <span>Stay Close.</span>
        </p>
        <svg className="gd-scribble" viewBox="0 0 230 30" fill="none">
          <path d="M4 22C60 8 140 6 226 4" stroke="var(--brand)" strokeWidth="4" strokeLinecap="round" />
        </svg>
        <img className="gd-friends" src={IMG.friends} alt="" onError={(e) => (e.currentTarget.style.display = "none")} />
      </aside>

      <section className="gd-panel">
        <div className="gd-top">
          <Link to="/" className="back-link">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M19 12H5m6-6-6 6 6 6" />
            </svg>
            All Groups
          </Link>
          {group.isOwner && (
            <button className="gd-edit" onClick={() => setEditing(true)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
              </svg>
              Edit
            </button>
          )}
        </div>

        <div className="gd-head">
          <div className="gd-mono" aria-hidden="true">{initial}</div>
          <div className="gd-titles">
            <h1>{group.name}</h1>
            <p className="gd-meta">
              {group.members.length} {group.members.length === 1 ? "member" : "members"}
              {group.description && (
                <>
                  {" • "}
                  <b>{group.description}</b>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="tabs" role="tablist" aria-label="Group sections">
          {TABS.map(([key, label]) => (
            <button
              key={key}
              role="tab"
              id={`tab-${key}`}
              aria-selected={tab === key}
              aria-controls="tab-panel"
              className={tab === key ? "on" : ""}
              onClick={() => setParams(key === "expenses" ? {} : { tab: key }, { replace: true })}
            >
              <TabIcon name={key} />
              {label}
              {key === "settle" && waitingForMe > 0 && <span className="tab-badge" aria-label={`${waitingForMe} to confirm`}>{waitingForMe}</span>}
            </button>
          ))}
        </div>

        <div id="tab-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
          {tab === "expenses" && <ExpensesTab group={group} myMemberId={myMemberId} />}
          {tab === "balances" && <BalancesTab group={group} myMemberId={myMemberId} />}
          {tab === "settle" && <SettleTab group={group} myMemberId={myMemberId} />}
          {tab === "insights" && <InsightsTab group={group} myMemberId={myMemberId} />}
          {tab === "activity" && <ActivityTab group={group} myMemberId={myMemberId} />}
          {tab === "members" && (
            <>
              <GroupMembers group={group} user={user} onChanged={reload} />
              {group.isOwner && <GroupInvites group={group} />}
              <GroupSettings group={group} user={user} onChanged={reload} />
            </>
          )}
        </div>
      </section>

      <EditGroupDialog group={group} open={editing} onClose={() => setEditing(false)} onSaved={reload} />
    </div>
  );
}
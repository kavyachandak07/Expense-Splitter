import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";

import { createGroup, listGroups } from "../api/groups";
import type { GroupSummary } from "../api/types";
import { Button, Card, ErrorMessage, LoadError, LoadingMessage, TextField } from "../components/ui";
import { useApiData } from "../hooks/useApiData";
import { useSave } from "../hooks/useSave";

/** The home page: every group you are in, and a form to start a new one. */
export function GroupsPage() {
  // listGroups is a plain module function, so it never changes and loads only once.
  const [groups, , reload] = useApiData(listGroups);

  return (
    <div className="space-y-6">
      <section>
        <h1 className="mb-3 text-2xl font-semibold">Your groups</h1>
        {groups.status === "loading" && <LoadingMessage />}
        {groups.status === "error" && <LoadError message={groups.message} onRetry={reload} />}
        {groups.status === "ready" && <GroupList groups={groups.data} />}
      </section>
      <CreateGroupForm />
    </div>
  );
}

function GroupList({ groups }: { groups: GroupSummary[] }) {
  if (groups.length === 0) {
    return (
      <Card className="text-center text-slate-600">
        <p className="font-medium text-slate-800">No groups yet.</p>
        <p className="mt-1 text-sm">Start one for your room, your mess table or a trip, then add your friends.</p>
      </Card>
    );
  }
  return (
    <ul className="space-y-2">
      {groups.map((group) => (
        <li key={group.id}>
          <Link
            to={`/groups/${group.id}`}
            className="flex items-center justify-between gap-3 rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 hover:ring-teal-600"
          >
            <span className="min-w-0 font-medium break-words">{group.name}</span>
            <span className="shrink-0 text-sm text-slate-500">{memberCountText(group.member_count)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function memberCountText(count: number): string {
  return count === 1 ? "1 member" : `${count} members`;
}

/** Creates the group, then opens it, because adding members is always the next step. */
function CreateGroupForm() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const { saving, error, run } = useSave(async (newName: string) => {
    const group = await createGroup(newName);
    navigate(`/groups/${group.id}`);
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(name);
  }

  return (
    <Card>
      <h2 className="mb-3 text-lg font-semibold">New group</h2>
      <form onSubmit={handleSubmit} className="space-y-3">
        <TextField
          label="Group name"
          placeholder="Room 214, Goa trip…"
          required
          maxLength={100}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <Button type="submit" disabled={saving || name.trim() === ""}>
          {saving ? "Creating…" : "Create group"}
        </Button>
      </form>
    </Card>
  );
}

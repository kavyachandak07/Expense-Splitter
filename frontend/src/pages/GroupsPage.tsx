import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";

import { errorText } from "../api/client";
import { createGroup, listGroups } from "../api/groups";
import type { GroupSummary } from "../api/types";
import { Button, Card, ErrorMessage, LoadingMessage, TextField } from "../components/ui";
import { useApiData } from "../hooks/useApiData";

/** The home page: every group you are in, and a form to start a new one. */
export function GroupsPage() {
  // listGroups is a plain module function, so it never changes and loads only once.
  const [groups] = useApiData(listGroups);

  return (
    <div className="space-y-6">
      <section>
        <h1 className="mb-3 text-2xl font-semibold">Your groups</h1>
        {groups.status === "loading" && <LoadingMessage />}
        {groups.status === "error" && <ErrorMessage>{groups.message}</ErrorMessage>}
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
            className="flex items-center justify-between rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 hover:ring-teal-600"
          >
            <span className="font-medium">{group.name}</span>
            <span className="text-sm text-slate-500">{memberCountText(group.member_count)}</span>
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
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const group = await createGroup(name);
      navigate(`/groups/${group.id}`);
    } catch (caught) {
      setError(errorText(caught));
      setSubmitting(false);
    }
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
        <Button type="submit" disabled={submitting || name.trim() === ""}>
          {submitting ? "Creating…" : "Create group"}
        </Button>
      </form>
    </Card>
  );
}

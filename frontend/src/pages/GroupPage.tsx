import { useCallback, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";

import { errorText } from "../api/client";
import { addMember, getGroup } from "../api/groups";
import type { GroupDetail, User } from "../api/types";
import { useCurrentUser } from "../auth/authContext";
import { Button, Card, ErrorMessage, LoadingMessage, TextField } from "../components/ui";
import { useApiData } from "../hooks/useApiData";

/**
 * /groups/:groupId. Checks the id from the address, then shows the group.
 *
 * `key` gives each group its own fresh copy of GroupView, so going from one group to another
 * never shows the old group's members, or a half-typed email, for a moment.
 */
export function GroupPage() {
  const { groupId } = useParams();
  const id = Number(groupId);
  if (!Number.isSafeInteger(id) || id <= 0) {
    return <GroupNotFound />;
  }
  return <GroupView key={id} groupId={id} />;
}

function GroupView({ groupId }: { groupId: number }) {
  const load = useCallback(() => getGroup(groupId), [groupId]);
  const [group, setGroup] = useApiData(load);

  if (group.status === "loading") {
    return <LoadingMessage />;
  }
  if (group.status === "error") {
    return (
      <div className="space-y-4">
        <ErrorMessage>{group.message}</ErrorMessage>
        <BackLink />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <BackLink />
        <h1 className="mt-2 text-2xl font-semibold break-words">{group.data.name}</h1>
      </div>
      <MemberList group={group.data} />
      <AddMemberForm
        groupId={groupId}
        // The server replies with the whole updated group, so show that: no second request.
        onAdded={(updated) => setGroup({ status: "ready", data: updated })}
      />
      <p className="text-center text-sm text-slate-500">Expenses and balances for this group are coming next.</p>
    </div>
  );
}

function MemberList({ group }: { group: GroupDetail }) {
  const me = useCurrentUser();
  return (
    <section>
      <h2 className="mb-2 text-lg font-semibold">Members ({group.members.length})</h2>
      <ul className="divide-y divide-slate-200 rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
        {group.members.map((member) => (
          <li key={member.id} className="flex items-center gap-3 px-4 py-3">
            <Avatar user={member} />
            <div className="min-w-0">
              <p className="truncate font-medium">
                {member.name}
                {member.id === me.id && <span className="ml-1 text-sm font-normal text-slate-500">(you)</span>}
              </p>
              <p className="truncate text-sm text-slate-500">{member.email}</p>
            </div>
            {member.id === group.created_by_id && (
              <span className="ml-auto shrink-0 rounded-full bg-teal-50 px-2 py-0.5 text-xs text-teal-800">
                created the group
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A circle with the first letter of the name: an easy way to tell people apart in a list. */
function Avatar({ user }: { user: User }) {
  return (
    <span
      aria-hidden="true"
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-teal-100 font-semibold text-teal-800"
    >
      {user.name.trim().charAt(0).toUpperCase()}
    </span>
  );
}

interface AddMemberFormProps {
  groupId: number;
  onAdded: (group: GroupDetail) => void;
}

function AddMemberForm({ groupId, onAdded }: AddMemberFormProps) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setAdded(null);
    setSubmitting(true);
    try {
      const updated = await addMember(groupId, email);
      onAdded(updated);
      // The new member is the one whose email we typed (the server stores emails in lower case).
      const newMember = updated.members.find((m) => m.email === email.trim().toLowerCase());
      setAdded(`${newMember?.name ?? email} was added to the group.`);
      setEmail(""); // ready for the next friend
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <h2 className="mb-1 text-lg font-semibold">Add a member</h2>
      <p className="mb-3 text-sm text-slate-600">They need a HostelSplit account first.</p>
      <form onSubmit={handleSubmit} className="space-y-3">
        <TextField
          label="Their email"
          type="email"
          placeholder="friend@iitr.ac.in"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        {error && <ErrorMessage>{error}</ErrorMessage>}
        {added && (
          <p role="status" className="rounded-lg bg-teal-50 px-3 py-2 text-sm text-teal-800">
            {added}
          </p>
        )}
        <Button type="submit" disabled={submitting || email.trim() === ""}>
          {submitting ? "Adding…" : "Add member"}
        </Button>
      </form>
    </Card>
  );
}

function BackLink() {
  return (
    <Link to="/" className="text-sm font-medium text-teal-700 hover:underline">
      ← All groups
    </Link>
  );
}

function GroupNotFound() {
  return (
    <div className="space-y-4">
      <ErrorMessage>Group not found</ErrorMessage>
      <BackLink />
    </div>
  );
}

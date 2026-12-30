/** Who is in the group, and the form that adds someone. */

import { useState, type FormEvent } from "react";

import { errorText } from "../api/client";
import { addMember } from "../api/groups";
import type { GroupDetail, User } from "../api/types";
import { useCurrentUser } from "../auth/authContext";
import { Button, Card, ErrorMessage, TextField } from "../components/ui";

export function MemberList({ group }: { group: GroupDetail }) {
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
              {member.id === group.created_by_id && (
                // Below the name, not beside it: on a narrow phone it left no room for the email.
                <p className="text-xs text-teal-800">created the group</p>
              )}
            </div>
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

export function AddMemberForm({ groupId, onAdded }: AddMemberFormProps) {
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
    <Card id="add-member">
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

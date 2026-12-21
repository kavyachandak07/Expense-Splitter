import { useCurrentUser } from "../auth/authContext";

/** The home page. Day 11 turns it into the list of your groups. */
export function GroupsPage() {
  const user = useCurrentUser();
  return (
    <section>
      <h1 className="mb-2 text-2xl font-semibold">Hi, {user.name}</h1>
      <p className="text-slate-600">Your groups will appear here.</p>
    </section>
  );
}

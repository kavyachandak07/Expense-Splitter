import type { GroupDetail, User } from "../api/types";

/** Members and people who have left: everybody whose name can appear in the group's past. */
export function everyoneIn(group: GroupDetail): User[] {
  return [...group.members, ...(group.former_members ?? [])];
}

/**
 * Turns user ids into names for one group. Expenses and balances only carry ids.
 *
 * Two people with the same name also get their email, so nobody pays the wrong Rahul.
 */
export function makeNameOf(members: User[], myId: number): (userId: number) => string {
  return (userId) => {
    if (userId === myId) return "you";
    const person = members.find((member) => member.id === userId);
    // Someone added by a friend after this page was loaded. Reloading the page shows the name.
    if (person === undefined) return "a new member";
    const sameName = members.filter((member) => member.name === person.name);
    return sameName.length > 1 ? `${person.name} (${person.email})` : person.name;
  };
}

/** "you" → "You", for the start of a sentence. */
export function capitalised(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

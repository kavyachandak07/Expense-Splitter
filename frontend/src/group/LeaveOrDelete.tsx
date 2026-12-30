/** The end of a group: its creator can delete it, everybody else can leave. */

import { useNavigate } from "react-router";

import { deleteGroup, leaveGroup } from "../api/groups";
import type { Balances, GroupDetail } from "../api/types";
import { useCurrentUser } from "../auth/authContext";
import { Button, ErrorMessage } from "../components/ui";
import type { LoadState } from "../hooks/useApiData";
import { useSave } from "../hooks/useSave";

interface LeaveOrDeleteProps {
  group: GroupDetail;
  balances: LoadState<Balances>;
}

export function LeaveOrDelete({ group, balances }: LeaveOrDeleteProps) {
  const me = useCurrentUser();
  const navigate = useNavigate();
  const isCreator = me.id === group.created_by_id;
  const { saving, error, run } = useSave(async (groupId: number) => {
    await (isCreator ? deleteGroup(groupId) : leaveGroup(groupId));
    navigate("/");
  });

  // The server checks this too. Here it only saves people a click that would be refused.
  const mustBeZero =
    balances.status === "ready" ? balances.data.members.filter((m) => isCreator || m.user_id === me.id) : [];
  const settled = balances.status === "ready" && mustBeZero.every((member) => member.net_paise === 0);

  function handleClick() {
    const question = isCreator
      ? `Delete "${group.name}" for everyone, with all its expenses and payments? This can't be undone.`
      : `Leave "${group.name}"? You won't see it any more. A friend can add you again.`;
    if (window.confirm(question)) void run(group.id);
  }

  const [title, busy] = isCreator ? ["Delete group", "Deleting…"] : ["Leave group", "Leaving…"];
  return (
    <section>
      <h2 className="mb-1 text-lg font-semibold">{title}</h2>
      <p className="mb-2 text-sm text-slate-600">
        {isCreator
          ? "This removes everything in it, for everyone. Possible once everybody is settled up."
          : "Your old expenses stay in the group. Possible once your balance is ₹0."}
      </p>
      <Button variant="secondary" onClick={handleClick} disabled={!settled || saving}>
        {saving ? busy : title}
      </Button>
      {error && <ErrorMessage>{error}</ErrorMessage>}
    </section>
  );
}

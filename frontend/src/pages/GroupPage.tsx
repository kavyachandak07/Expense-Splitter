import { useCallback, useState } from "react";
import { Link, useParams } from "react-router";

import { getGroup } from "../api/groups";
import { getBalances } from "../api/settlements";
import { ErrorMessage, LoadingMessage } from "../components/ui";
import { ActivitySection } from "../group/ActivitySection";
import { BalancesSection } from "../group/BalancesSection";
import { ExpensesSection } from "../group/ExpensesSection";
import { AddMemberForm, MemberList } from "../group/Members";
import { ExportButton } from "../group/ExportButton";
import { SettleUpSection } from "../group/SettleUpSection";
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
  // Balances live here, not in a section, because expenses, payments and new members all change them.
  const loadBalances = useCallback(() => getBalances(groupId), [groupId]);
  const [balances, , reloadBalances] = useApiData(loadBalances);
  const [changes, setChanges] = useState(0); // a new number tells the history to load again

  function handleChanged() {
    reloadBalances();
    setChanges((count) => count + 1);
  }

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
      <BalancesSection balances={balances} members={group.data.members} />
      <SettleUpSection group={group.data} balances={balances} onChanged={handleChanged} />
      <ExpensesSection group={group.data} onChanged={handleChanged} />
      <MemberList group={group.data} />
      <AddMemberForm
        groupId={groupId}
        // The server replies with the whole updated group, so show that: no second request.
        onAdded={(updated) => {
          setGroup({ status: "ready", data: updated });
          handleChanged(); // the new member appears in the balances too, with nothing owed
        }}
      />
      <ActivitySection group={group.data} changes={changes} />
      <ExportButton group={group.data} />
    </div>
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

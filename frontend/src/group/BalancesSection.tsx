/** How everyone in the group stands. Only shows; nothing here can be changed. */

import type { Balances, User } from "../api/types";
import { useCurrentUser } from "../auth/authContext";
import { Card, LoadError, LoadingMessage } from "../components/ui";
import type { LoadState } from "../hooks/useApiData";
import { formatRupees } from "../money";
import { capitalised, makeNameOf } from "./names";

interface BalancesSectionProps {
  balances: LoadState<Balances>;
  members: User[];
  onRetry: () => void;
}

export function BalancesSection({ balances, members, onRetry }: BalancesSectionProps) {
  return (
    <section>
      <h2 className="mb-2 text-lg font-semibold">Balances</h2>
      {balances.status === "loading" && <LoadingMessage>Loading balances…</LoadingMessage>}
      {balances.status === "error" && <LoadError message={balances.message} onRetry={onRetry} />}
      {balances.status === "ready" && (
        <Card>
          <BalanceDetails balances={balances.data} members={members} />
        </Card>
      )}
    </section>
  );
}

function BalanceDetails({ balances, members }: { balances: Balances; members: User[] }) {
  const me = useCurrentUser();
  const nameOf = makeNameOf(members, me.id);
  const myNet = balances.members.find((member) => member.user_id === me.id)?.net_paise ?? 0;
  const others = balances.members.filter((member) => member.user_id !== me.id);

  return (
    <>
      <p className={`text-xl font-semibold ${netColour(myNet)}`}>
        {myNet === 0 ? "You are settled up" : `You ${myNet > 0 ? "get back" : "owe"} ${formatRupees(Math.abs(myNet))}`}
      </p>
      {others.length > 0 && (
        <ul aria-label="Balances" className="mt-3 space-y-1">
          {others.map(({ user_id, net_paise }) => (
            <li key={user_id} className="flex justify-between gap-3">
              <span className="min-w-0 truncate">{capitalised(nameOf(user_id))}</span>
              <span className={`shrink-0 ${netColour(net_paise)}`}>
                {net_paise === 0
                  ? "settled up"
                  : `${net_paise > 0 ? "gets back" : "owes"} ${formatRupees(Math.abs(net_paise))}`}
              </span>
            </li>
          ))}
        </ul>
      )}
      {balances.debts.length > 0 && (
        <details className="mt-1 text-sm text-slate-600">
          <summary className="cursor-pointer py-3 font-medium text-teal-700">Who owes whom</summary>
          <ul aria-label="Who owes whom" className=" space-y-1">
            {balances.debts.map((debt) => (
              <li key={`${debt.from_user_id}-${debt.to_user_id}`}>
                {capitalised(nameOf(debt.from_user_id))} {debt.from_user_id === me.id ? "owe" : "owes"}{" "}
                {nameOf(debt.to_user_id)} {formatRupees(debt.amount_paise)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

function netColour(netPaise: number): string {
  if (netPaise === 0) return "text-slate-600";
  return netPaise > 0 ? "text-teal-700" : "text-orange-700";
}

/** The expenses of a group: the list, and the form for adding a new one. */

import { useCallback, useState } from "react";

import { getFeatures } from "../api/billScan";
import { addExpense, deleteExpense, editExpense, listExpenses } from "../api/expenses";
import { errorText } from "../api/client";
import type { Expense, ExpenseInput, GroupDetail } from "../api/types";
import { useCurrentUser } from "../auth/authContext";
import { Button, Card, ErrorMessage, LoadError, LoadingMessage, RowButton } from "../components/ui";
import { shortDate } from "../dates";
import { useApiData } from "../hooks/useApiData";
import { formatRupees, hundredthsToText } from "../money";
import { BillScan } from "./BillScan";
import { draftFromExpense, emptyDraft, type ExpenseDraft } from "./expenseDraft";
import { ExpenseForm } from "./ExpenseForm";
import { capitalised, everyoneIn, makeNameOf } from "./names";

const PAGE = 10;

interface ExpensesSectionProps {
  group: GroupDetail;
  /** Called after an expense was added, edited or deleted, because the balances change with it. */
  onChanged: () => void;
}

/** What is open above the list: nothing, the bill scan, or the form with what is already filled in. */
type Open = null | "scan" | { start: ExpenseDraft };

export function ExpensesSection({ group, onChanged }: ExpensesSectionProps) {
  const me = useCurrentUser();
  const load = useCallback(() => listExpenses(group.id), [group.id]);
  const [expenses, setExpenses, reload] = useApiData(load);
  // If this can't be loaded, the scan button just stays hidden. Everything else works without it.
  const [features] = useApiData(getFeatures);
  const canScan = features.status === "ready" && features.data.bill_scan;
  const [open, setOpen] = useState<Open>(null);
  // All expenses are loaded, but a long list would push the rest of the page far down.
  const [shown, setShown] = useState(PAGE);

  /** Shows a change the server has confirmed, without asking for the whole list again. */
  function updateList(change: (list: Expense[]) => Expense[]) {
    setExpenses((state) => (state.status === "ready" ? { ...state, data: change(state.data) } : state));
    onChanged();
  }

  async function saveNew(input: ExpenseInput) {
    const added = await addExpense(group.id, input);
    updateList((list) => [added, ...list]);
    setOpen(null);
  }

  return (
    <section>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Expenses</h2>
        {expenses.status === "ready" && open === null && (
          <div className="flex gap-2">
            {canScan && (
              <Button variant="secondary" onClick={() => setOpen("scan")}>
                Scan a bill
              </Button>
            )}
            <Button onClick={() => setOpen({ start: emptyDraft(group.members, me.id) })}>Add expense</Button>
          </div>
        )}
      </div>

      {open === "scan" && (
        <Card className="mb-4">
          <BillScan
            group={group}
            save={saveNew}
            onUseTotal={(start) => setOpen({ start })}
            onCancel={() => setOpen(null)}
          />
        </Card>
      )}
      {open !== null && open !== "scan" && (
        <Card className="mb-4">
          <ExpenseForm
            title="New expense"
            members={group.members}
            start={open.start}
            save={saveNew}
            onCancel={() => setOpen(null)}
          />
        </Card>
      )}

      {expenses.status === "loading" && <LoadingMessage>Loading expenses…</LoadingMessage>}
      {expenses.status === "error" && <LoadError message={expenses.message} onRetry={reload} />}
      {expenses.status === "ready" && expenses.data.length === 0 && open === null && (
        <Card className="text-center text-slate-600">No expenses yet. Add the first one, like last night's dinner.</Card>
      )}
      {expenses.status === "ready" && expenses.data.length > 0 && (
        <ul
          aria-label="Expenses"
          className="divide-y divide-slate-200 rounded-xl bg-white shadow-sm ring-1 ring-slate-200"
        >
          {expenses.data.slice(0, shown).map((expense) => (
            <ExpenseRow
              key={expense.id}
              expense={expense}
              group={group}
              onEdited={(edited) => updateList((list) => list.map((old) => (old.id === edited.id ? edited : old)))}
              onDeleted={() => updateList((list) => list.filter((old) => old.id !== expense.id))}
            />
          ))}
        </ul>
      )}
      {expenses.status === "ready" && expenses.data.length > shown && (
        <RowButton className="mt-1" onClick={() => setShown(shown + 2 * PAGE)}>
          Show older ({expenses.data.length - shown} more)
        </RowButton>
      )}
    </section>
  );
}

interface ExpenseRowProps {
  expense: Expense;
  group: GroupDetail;
  onEdited: (expense: Expense) => void;
  onDeleted: () => void;
}

/** One expense. Tap it to see everyone's share; Edit swaps the row for the form. */
function ExpenseRow({ expense, group, onEdited, onDeleted }: ExpenseRowProps) {
  const me = useCurrentUser();
  const nameOf = makeNameOf(everyoneIn(group), me.id);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The same rule as the backend, so we don't offer a button that would only answer "forbidden".
  const canChange = me.id === expense.created_by_id || me.id === expense.paid_by_id;

  if (editing) {
    return (
      <li className="p-4">
        <ExpenseForm
          title="Edit expense"
          members={group.members}
          start={draftFromExpense(expense)}
          save={async (input) => {
            onEdited(await editExpense(group.id, expense.id, input));
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      </li>
    );
  }

  async function handleDelete() {
    if (!window.confirm(`Delete "${expense.description}" (${formatRupees(expense.amount_paise)})?`)) return;
    setError(null);
    setDeleting(true);
    try {
      await deleteExpense(group.id, expense.id);
      onDeleted(); // this row disappears, so there is no state left to reset
    } catch (caught) {
      setError(errorText(caught));
      setDeleting(false);
    }
  }

  return (
    <li className="px-4 py-3">
      <details>
        <summary className="flex cursor-pointer items-start justify-between gap-3">
          <span className="min-w-0">
            <span className="block font-medium break-words">{expense.description}</span>
            <span className="block text-sm text-slate-500">
              {capitalised(nameOf(expense.paid_by_id))} paid {formatRupees(expense.amount_paise)} ·{" "}
              {shortDate(expense.created_at)}
            </span>
          </span>
          <MyPart expense={expense} myId={me.id} />
        </summary>

        <ul aria-label={`Shares of ${expense.description}`} className="mt-3 space-y-1 text-sm text-slate-700">
          {expense.splits.map((split) => (
            <li key={split.user_id} className="flex justify-between gap-3">
              <span className="min-w-0 truncate">
                {capitalised(nameOf(split.user_id))}
                {split.percent_bp !== null && ` (${hundredthsToText(split.percent_bp)}%)`}
              </span>
              <span>{formatRupees(split.share_paise)}</span>
            </li>
          ))}
        </ul>
        {canChange && (
          <div className="mt-2 -ml-2 flex gap-1">
            <RowButton onClick={() => setEditing(true)}>Edit</RowButton>
            <RowButton onClick={handleDelete} disabled={deleting}>
              {deleting ? "Deleting…" : "Delete"}
            </RowButton>
          </div>
        )}
        {error && <ErrorMessage>{error}</ErrorMessage>}
      </details>
    </li>
  );
}

/** What this one expense means for me: money I lent, money I borrowed, or nothing. */
function MyPart({ expense, myId }: { expense: Expense; myId: number }) {
  const myShare = expense.splits.find((split) => split.user_id === myId)?.share_paise ?? 0;
  const net = expense.paid_by_id === myId ? expense.amount_paise - myShare : -myShare;
  if (net === 0) {
    return <span className="shrink-0 text-sm text-slate-500">nothing owed</span>;
  }
  return (
    <span className={`shrink-0 text-right text-sm ${net > 0 ? "text-teal-700" : "text-orange-700"}`}>
      {net > 0 ? "you lent" : "you borrowed"}
      <span className="block font-semibold">{formatRupees(Math.abs(net))}</span>
    </span>
  );
}

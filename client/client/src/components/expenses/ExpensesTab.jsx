import { useEffect, useState } from "react";
import { deleteExpense, listExpenses } from "../../api/expenses";
import { CATEGORIES, categoryLabel } from "../../api/contract";
import { formatDay, formatMoney } from "../../api/money";
import useLoad, { useAction } from "../../hooks/useLoad";
import { Alert } from "../Fields";
import { LoadError } from "../Bits";
import { ConfirmDialog } from "../Dialog";
import ExpenseDialog from "./ExpenseForm";
import useLive from "../../hooks/useLive";

function useDebounced(value, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function ExpenseItem({ expense, myMemberId, open, onToggle, onEdit, onDelete }) {
  const mine = expense.splits.find((s) => s.memberId === myMemberId);
  const iPaid = expense.paidBy.id === myMemberId;
  let status;
  if (iPaid) {
    const lent = expense.amount - (mine?.amount || 0);
    status = lent > 0 ? <span className="pos">you lent {formatMoney(lent)}</span> : <span className="muted">you paid, no one owes you</span>;
  } else if (mine) {
    status = <span className="neg">you owe {formatMoney(mine.amount)}</span>;
  } else {
    status = <span className="muted">not involved</span>;
  }

  return (
    <li className="expense">
      <button className="expense-head" onClick={onToggle} aria-expanded={open}>
        <span className="expense-main">
          <span className="expense-title">{expense.description}</span>
          <span className="expense-sub">
            {iPaid ? "You" : expense.paidBy.name} paid · {formatDay(expense.expenseDate)}
          </span>
          <span className="chip">{categoryLabel(expense.category)}</span>
        </span>
        <span className="expense-money">
          <strong>{formatMoney(expense.amount)}</strong>
          <small>{status}</small>
        </span>
      </button>

      {open && (
        <div className="expense-body">
          <p className="row-sub">
            Split {expense.splitType === "EQUAL" ? "equally" : expense.splitType === "EXACT" ? "by exact amounts" : "by percentage"} between {expense.splits.length}
          </p>
          <ul className="list">
            {expense.splits.map((s) => (
              <li key={s.memberId} className="mini-row">
                <span>{s.memberId === myMemberId ? `${s.name} (you)` : s.name}</span>
                <span>{formatMoney(s.amount)}</span>
              </li>
            ))}
          </ul>
          {expense.note && <p className="note">“{expense.note}”</p>}
          {expense.canModify ? (
            <div className="actions-row">
              <button className="btn ghost small" onClick={onEdit}>
                Edit
              </button>
              <button className="btn ghost small danger-text" onClick={onDelete}>
                Delete
              </button>
            </div>
          ) : (
            <p className="hint">Only the person who added it or the group owner can change this.</p>
          )}
        </div>
      )}
    </li>
  );
}

export default function ExpensesTab({ group, myMemberId }) {
  const [search, setSearch] = useState("");
  const [date, setDate] = useState("");
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState("date_desc");
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState(null);
  const [form, setForm] = useState(null);
  const [toDelete, setToDelete] = useState(null);
  const [message, setMessage] = useState("");
  const del = useAction();
  const q = useDebounced(search);

  useEffect(() => setPage(1), [q, date, category, sort]);

  const { data, error, loading, reload } = useLoad(
    () => listExpenses(group.id, { page, limit: 15, search: q, category, sort, from: date, to: date }),
    [group.id, page, q, date, category, sort]
  );
  useLive(reload, { groupId: group.id });
  async function confirmDelete() {
    if (await del.run(() => deleteExpense(group.id, toDelete.id))) {
      setToDelete(null);
      setOpenId(null);
      setMessage("Expense deleted.");
      reload();
    }
  }

  const filtered = Boolean(q || date || category);

  return (
    <>
      <div className="tab-head">
        <button className="btn primary small" onClick={() => setForm({ expense: null })}>
          + Add expense
        </button>
      </div>

      <div className="filters">
        <label className="sr-only" htmlFor="f-search">
          Search expenses
        </label>
        <input id="f-search" type="search" placeholder="Search name or date (e.g. 24, 2026-12-24)…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <label className="sr-only" htmlFor="f-date">
          Filter by date
        </label>
        <input id="f-date" type="date" aria-label="Filter by date" value={date} onChange={(e) => setDate(e.target.value)} />
        <label className="sr-only" htmlFor="f-cat">
          Category
        </label>
        <select id="f-cat" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {CATEGORIES.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <label className="sr-only" htmlFor="f-sort">
          Sort
        </label>
        <select id="f-sort" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="date_desc">Newest first</option>
          <option value="date_asc">Oldest first</option>
          <option value="amount_desc">Highest amount</option>
          <option value="amount_asc">Lowest amount</option>
        </select>
      </div>

      <Alert message={message} kind="success" />
      {error && <LoadError error={error} onRetry={reload} />}
      {loading && !data && <div className="panel skeleton" aria-label="Loading expenses" />}

      {data && data.expenses.length === 0 && (
        <div className="panel empty">
          <h2>{filtered ? "No matching expenses" : "No expenses yet"}</h2>
          <p className="subtitle">{filtered ? "Try a different search, date, or category." : "Add the first one and everyone’s balance updates instantly."}</p>
          {!filtered && (
            <button className="btn primary small" onClick={() => setForm({ expense: null })}>
              Add the first expense
            </button>
          )}
        </div>
      )}

      {data && data.expenses.length > 0 && (
        <>
          <ul className="expense-list">
            {data.expenses.map((e) => (
              <ExpenseItem
                key={e.id}
                expense={e}
                myMemberId={myMemberId}
                open={openId === e.id}
                onToggle={() => setOpenId(openId === e.id ? null : e.id)}
                onEdit={() => setForm({ expense: e })}
                onDelete={() => setToDelete(e)}
              />
            ))}
          </ul>
          {data.totalPages > 1 && (
            <nav className="pager" aria-label="Pages">
              <button className="btn ghost small" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                ← Previous
              </button>
              <span>
                Page {data.page} of {data.totalPages}
              </span>
              <button className="btn ghost small" disabled={page >= data.totalPages} onClick={() => setPage(page + 1)}>
                Next →
              </button>
            </nav>
          )}
        </>
      )}

      <ExpenseDialog
        open={Boolean(form)}
        expense={form?.expense || null}
        group={group}
        myMemberId={myMemberId}
        onClose={() => setForm(null)}
        onSaved={(msg) => {
          setMessage(msg);
          reload();
        }}
      />

      <ConfirmDialog
        open={Boolean(toDelete)}
        title="Delete expense?"
        confirmLabel="Delete"
        danger
        busy={del.busy}
        error={del.error}
        onConfirm={confirmDelete}
        onCancel={() => {
          setToDelete(null);
          del.setError("");
        }}
      >
        <p>
          Delete <strong>{toDelete?.description}</strong> ({toDelete && formatMoney(toDelete.amount)})? Everyone’s balance will be recalculated.
        </p>
      </ConfirmDialog>
    </>
  );
}
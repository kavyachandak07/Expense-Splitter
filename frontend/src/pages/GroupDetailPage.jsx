import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Link2,
  Pencil,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
} from "lucide-react";
import { apiDownload, apiRequest } from "../api/client";
import ExpenseModal from "../components/ExpenseModal";
import Navbar from "../components/Navbar";
import { useAuth } from "../context/AuthContext";
import { formatPaise } from "../utils/money";

const SPLIT_LABELS = {
  equal: "Equal",
  exact: "Exact",
  percentage: "Percentage",
};

function formatExpenseDate(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function getMonthKey(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return "0000-00";
  }
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function formatMonthHeading(monthKey) {
  const [yStr, mStr] = monthKey.split("-");
  const date = new Date(Number(yStr), Number(mStr) - 1, 1);
  if (Number.isNaN(date.getTime())) {
    return monthKey;
  }
  return date.toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
  });
}

export default function GroupDetailPage() {
  const { groupId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [group, setGroup] = useState(null);
  const [expenses, setExpenses] = useState([]);
  const [balancesData, setBalancesData] = useState({
    total_spend_paise: 0,
    expense_count: 0,
    current_user_net_paise: 0,
    balances: [],
  });

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const linkTimerRef = useRef(null);

  const [resettingCode, setResettingCode] = useState(false);
  const [leavingGroup, setLeavingGroup] = useState(false);
  const [actionError, setActionError] = useState("");

  const [memberEmail, setMemberEmail] = useState("");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState("");
  const [addSuccess, setAddSuccess] = useState("");

  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [modalExpense, setModalExpense] = useState(null);
  const [modalDuplicate, setModalDuplicate] = useState(false);
  const [expandedExpenseId, setExpandedExpenseId] = useState(null);
  const [deletingExpenseId, setDeletingExpenseId] = useState(null);

  const [exportingCsv, setExportingCsv] = useState(false);
  const [exportError, setExportError] = useState("");

  const [searchQuery, setSearchQuery] = useState("");
  const [payerFilter, setPayerFilter] = useState("all");
  const [splitFilter, setSplitFilter] = useState("all");

  const refreshExpensesAndBalances = useCallback(async () => {
    const [expenseList, balancePayload] = await Promise.all([
      apiRequest(`/groups/${groupId}/expenses`),
      apiRequest(`/groups/${groupId}/balances`),
    ]);
    setExpenses(expenseList);
    setBalancesData(balancePayload);
  }, [groupId]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    Promise.all([
      apiRequest(`/groups/${groupId}`),
      apiRequest(`/groups/${groupId}/expenses`),
      apiRequest(`/groups/${groupId}/balances`),
    ])
      .then(([groupData, expenseList, balancePayload]) => {
        if (!cancelled) {
          setGroup(groupData);
          setExpenses(expenseList);
          setBalancesData(balancePayload);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError({ status: err.status, message: err.message });
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [groupId]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
      if (linkTimerRef.current) {
        clearTimeout(linkTimerRef.current);
      }
    };
  }, []);

  const payerOptions = useMemo(() => {
    const map = new Map();
    expenses.forEach((exp) => {
      if (!map.has(exp.paid_by.id)) {
        map.set(exp.paid_by.id, exp.paid_by.name);
      }
    });
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [expenses]);

  const filteredExpenses = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return expenses.filter((exp) => {
      if (query && !exp.description.toLowerCase().includes(query)) {
        return false;
      }
      if (
        payerFilter !== "all" &&
        exp.paid_by_user_id !== Number(payerFilter)
      ) {
        return false;
      }
      if (splitFilter !== "all" && exp.split_type !== splitFilter) {
        return false;
      }
      return true;
    });
  }, [expenses, searchQuery, payerFilter, splitFilter]);

  const groupedByMonth = useMemo(() => {
    const groupsMap = new Map();
    filteredExpenses.forEach((exp) => {
      const key = getMonthKey(exp.expense_date);
      if (!groupsMap.has(key)) {
        groupsMap.set(key, { key, subtotalPaise: 0, items: [] });
      }
      const bucket = groupsMap.get(key);
      bucket.subtotalPaise += exp.amount_paise;
      bucket.items.push(exp);
    });
    return Array.from(groupsMap.values()).sort((a, b) =>
      b.key.localeCompare(a.key)
    );
  }, [filteredExpenses]);

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    payerFilter !== "all" ||
    splitFilter !== "all";

  function clearFilters() {
    setSearchQuery("");
    setPayerFilter("all");
    setSplitFilter("all");
  }

  async function handleCopyInviteCode() {
    if (!group?.invite_code) {
      return;
    }
    try {
      await navigator.clipboard.writeText(group.invite_code);
      setCopied(true);
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  async function handleCopyInviteLink() {
    if (!group?.invite_code) {
      return;
    }
    const url = `${window.location.origin}/join/${group.invite_code}`;
    try {
      await navigator.clipboard.writeText(url);
      setLinkCopied(true);
      if (linkTimerRef.current) {
        clearTimeout(linkTimerRef.current);
      }
      linkTimerRef.current = setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      setLinkCopied(false);
    }
  }

  async function handleResetCode() {
    if (
      !window.confirm(
        "Reset the invite code? The previous code and link will stop working."
      )
    ) {
      return;
    }
    setActionError("");
    setResettingCode(true);
    try {
      const updated = await apiRequest(`/groups/${groupId}/regenerate-code`, {
        method: "POST",
      });
      setGroup(updated);
    } catch (err) {
      setActionError(err.message);
    } finally {
      setResettingCode(false);
    }
  }

  async function handleLeaveGroup() {
    const isCreatorAlone =
      group?.created_by === user?.id && group?.members?.length === 1;
    const promptText = isCreatorAlone
      ? "You are the last member. Leaving will delete this group. Continue?"
      : "Leave this group?";
    if (!window.confirm(promptText)) {
      return;
    }
    setActionError("");
    setLeavingGroup(true);
    try {
      await apiRequest(`/groups/${groupId}/leave`, {
        method: "DELETE",
      });
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setActionError(err.message);
    } finally {
      setLeavingGroup(false);
    }
  }

  async function handleAddMember(event) {
    event.preventDefault();
    setAddError("");
    setAddSuccess("");

    const trimmedEmail = memberEmail.trim();
    if (!trimmedEmail) {
      setAddError("Enter a valid email address.");
      return;
    }

    setAdding(true);
    try {
      const updated = await apiRequest(`/groups/${groupId}/members`, {
        method: "POST",
        body: JSON.stringify({ email: trimmedEmail }),
      });
      setGroup(updated);
      setAddSuccess(`Added ${trimmedEmail.toLowerCase()} to the group.`);
      setMemberEmail("");
      await refreshExpensesAndBalances();
    } catch (err) {
      setAddError(err.message);
    } finally {
      setAdding(false);
    }
  }

  async function handleDeleteExpense(expense) {
    if (!window.confirm(`Delete "${expense.description}"?`)) {
      return;
    }
    setActionError("");
    setDeletingExpenseId(expense.id);
    try {
      await apiRequest(`/groups/${groupId}/expenses/${expense.id}`, {
        method: "DELETE",
      });
      if (expandedExpenseId === expense.id) {
        setExpandedExpenseId(null);
      }
      await refreshExpensesAndBalances();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setDeletingExpenseId(null);
    }
  }

  async function handleExportCsv() {
    setExportError("");
    setExportingCsv(true);
    let objectUrl = null;
    try {
      const { blob, filename } = await apiDownload(
        `/groups/${groupId}/expenses/export`
      );
      objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch (err) {
      setExportError(err.message || "Failed to export CSV.");
    } finally {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
      setExportingCsv(false);
    }
  }

  async function handleExpenseSaved() {
    setActionError("");
    await refreshExpensesAndBalances();
  }

  const netBalanceColor =
    balancesData.current_user_net_paise > 0
      ? "text-emerald-600"
      : balancesData.current_user_net_paise < 0
        ? "text-rose-600"
        : "text-slate-900";

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <Link
          to="/dashboard"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Dashboard</span>
        </Link>

        {loading ? (
          <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-500">
            Loading group details...
          </div>
        ) : loadError ? (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center max-w-lg mx-auto">
            <h1 className="text-lg font-semibold text-slate-900">
              {loadError.status === 403
                ? "Access denied"
                : loadError.status === 404
                  ? "Group not found"
                  : "Unable to load group"}
            </h1>
            <p className="text-sm text-slate-500 mt-1">{loadError.message}</p>
            <Link
              to="/dashboard"
              className="mt-4 inline-flex items-center rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium px-4 py-2"
            >
              Return to Dashboard
            </Link>
          </div>
        ) : (
          <>
            {/* Group Header */}
            <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h1 className="text-2xl font-bold text-slate-900">
                      {group.name}
                    </h1>
                    <span className="rounded-md bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                      {group.category}
                    </span>
                  </div>
                  {group.description && (
                    <p className="text-sm text-slate-500 mt-1">
                      {group.description}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-500">
                    Invite Code:{" "}
                    <span className="font-mono font-semibold text-sm text-slate-900 ml-1">
                      {group.invite_code}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyInviteCode}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700 transition cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-600" />
                        <span className="text-emerald-700">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4 text-slate-500" />
                        <span>Copy Invite Code</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyInviteLink}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700 transition cursor-pointer"
                  >
                    {linkCopied ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-600" />
                        <span className="text-emerald-700">Link copied</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="w-4 h-4 text-slate-500" />
                        <span>Copy link</span>
                      </>
                    )}
                  </button>
                  {group.created_by === user?.id && (
                    <button
                      type="button"
                      onClick={handleResetCode}
                      disabled={resettingCode}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-60 px-3 py-2 text-sm font-medium text-slate-700 transition cursor-pointer"
                    >
                      <RefreshCw className="w-4 h-4 text-slate-500" />
                      <span>{resettingCode ? "Resetting..." : "Reset code"}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleLeaveGroup}
                    disabled={leavingGroup}
                    className="inline-flex items-center rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 disabled:opacity-60 px-3 py-2 text-sm font-medium text-slate-600 transition cursor-pointer"
                  >
                    {leavingGroup ? "Leaving..." : "Leave group"}
                  </button>
                </div>
              </div>

              {actionError && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm text-rose-700"
                >
                  {actionError}
                </div>
              )}
            </section>

            {/* Compact Metrics Strip + Add Expense CTA */}
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white rounded-xl border border-slate-200 p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Total spend
                </p>
                <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">
                  {formatPaise(balancesData.total_spend_paise)}
                </p>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Expenses
                </p>
                <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">
                  {balancesData.expense_count}
                </p>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Your balance
                </p>
                <p
                  className={`mt-1 text-xl font-bold tabular-nums ${netBalanceColor}`}
                >
                  {balancesData.current_user_net_paise === 0
                    ? "Settled up"
                    : formatPaise(balancesData.current_user_net_paise, {
                        showSign: true,
                      })}
                </p>
              </div>
              <div className="flex items-stretch">
                <button
                  type="button"
                  onClick={() => {
                    setModalExpense(null);
                    setModalDuplicate(false);
                    setExpenseModalOpen(true);
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-4 py-3 text-sm transition cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add expense</span>
                </button>
              </div>
            </section>

            {/* Main 2:1 Responsive Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
              {/* Left 2 Columns: Expenses List */}
              <section className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-base font-semibold text-slate-900">
                      Expenses
                    </h2>
                    <span className="text-xs font-medium text-slate-500 tabular-nums">
                      ({filteredExpenses.length})
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={expenses.length === 0 || exportingCsv}
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed px-3 py-1.5 text-xs font-medium text-slate-700 transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-slate-500" />
                    <span>{exportingCsv ? "Exporting..." : "Export CSV"}</span>
                  </button>
                </div>

                {exportError && (
                  <p role="alert" className="text-xs text-rose-600">
                    {exportError}
                  </p>
                )}

                {expenses.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <div className="relative sm:col-span-6">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search description..."
                        aria-label="Search description"
                        className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-1.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                      />
                    </div>
                    <select
                      value={payerFilter}
                      onChange={(e) => setPayerFilter(e.target.value)}
                      aria-label="Filter by payer"
                      className="sm:col-span-3 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                    >
                      <option value="all">All payers</option>
                      {payerOptions.map((p) => (
                        <option key={p.id} value={String(p.id)}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={splitFilter}
                      onChange={(e) => setSplitFilter(e.target.value)}
                      aria-label="Filter by split type"
                      className="sm:col-span-3 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                    >
                      <option value="all">All splits</option>
                      <option value="equal">Equal</option>
                      <option value="exact">Exact</option>
                      <option value="percentage">Percentage</option>
                    </select>
                  </div>
                )}

                {expenses.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center">
                    <Receipt className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                    <p className="text-sm font-medium text-slate-900">
                      No expenses yet
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Log a shared bill with Equal, Exact, or Percentage splits.
                    </p>
                  </div>
                ) : filteredExpenses.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center space-y-2">
                    <p className="text-sm font-medium text-slate-700">
                      No expenses match your filters.
                    </p>
                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={clearFilters}
                        className="inline-flex items-center rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer"
                      >
                        Clear filters
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-5">
                    {groupedByMonth.map((monthGroup) => (
                      <div key={monthGroup.key} className="space-y-2">
                        <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                            {formatMonthHeading(monthGroup.key)} —{" "}
                            <span className="tabular-nums text-slate-700">
                              {formatPaise(monthGroup.subtotalPaise)}
                            </span>
                          </h3>
                        </div>

                        <ul className="divide-y divide-slate-100">
                          {monthGroup.items.map((expense) => {
                            const isExpanded = expandedExpenseId === expense.id;
                            const myOwed =
                              expense.splits.find((s) => s.user_id === user?.id)
                                ?.owed_paise ?? 0;

                            let involvementText = "Not involved";
                            let involvementClass = "text-slate-500";
                            if (expense.paid_by_user_id === user?.id) {
                              const netForExpense =
                                expense.amount_paise - myOwed;
                              if (netForExpense > 0) {
                                involvementText = `You get ${formatPaise(
                                  netForExpense
                                )}`;
                                involvementClass = "text-emerald-600";
                              } else {
                                involvementText = "Settled";
                                involvementClass = "text-slate-500";
                              }
                            } else if (myOwed > 0) {
                              involvementText = `You owe ${formatPaise(myOwed)}`;
                              involvementClass = "text-rose-600";
                            }

                            const equalRemainder =
                              expense.split_type === "equal" &&
                              expense.splits.length > 0
                                ? expense.amount_paise % expense.splits.length
                                : 0;

                            return (
                              <li
                                key={expense.id}
                                className="py-3 first:pt-1 last:pb-0"
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedExpenseId(
                                      isExpanded ? null : expense.id
                                    )
                                  }
                                  className="w-full text-left flex items-start justify-between gap-3 rounded-lg p-2 -mx-2 hover:bg-slate-50 transition cursor-pointer"
                                >
                                  <div className="min-w-0 space-y-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="text-sm font-semibold text-slate-900 truncate">
                                        {expense.description}
                                      </span>
                                      <span className="rounded-md bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                                        {SPLIT_LABELS[expense.split_type] ||
                                          expense.split_type}
                                      </span>
                                    </div>
                                    <p className="text-xs text-slate-500 tabular-nums">
                                      {formatExpenseDate(expense.expense_date)}{" "}
                                      · Paid by{" "}
                                      <span className="font-medium text-slate-700">
                                        {expense.paid_by.id === user?.id
                                          ? "you"
                                          : expense.paid_by.name}
                                      </span>
                                    </p>
                                  </div>

                                  <div className="flex items-center gap-2.5 shrink-0">
                                    <div className="text-right">
                                      <p className="text-sm font-semibold text-slate-900 tabular-nums">
                                        {formatPaise(expense.amount_paise)}
                                      </p>
                                      <p
                                        className={`text-xs font-medium tabular-nums ${involvementClass}`}
                                      >
                                        {involvementText}
                                      </p>
                                    </div>
                                    {isExpanded ? (
                                      <ChevronUp className="w-4 h-4 text-slate-400" />
                                    ) : (
                                      <ChevronDown className="w-4 h-4 text-slate-400" />
                                    )}
                                  </div>
                                </button>

                                {isExpanded && (
                                  <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-3">
                                    <div className="space-y-1.5">
                                      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                                        Split breakdown
                                      </p>
                                      <ul className="space-y-1">
                                        {expense.splits.map((split) => (
                                          <li
                                            key={split.id}
                                            className="flex items-center justify-between text-xs text-slate-700"
                                          >
                                            <span>
                                              {split.name}
                                              {split.user_id === user?.id
                                                ? " (You)"
                                                : ""}
                                            </span>
                                            <span className="font-medium tabular-nums">
                                              {formatPaise(split.owed_paise)}
                                            </span>
                                          </li>
                                        ))}
                                      </ul>

                                      {equalRemainder > 0 && (
                                        <p className="text-[11px] text-slate-500 pt-1 tabular-nums">
                                          {formatPaise(equalRemainder)} remainder
                                          assigned deterministically so shares
                                          match the total.
                                        </p>
                                      )}

                                      {expense.updated_at && (
                                        <p className="text-[11px] text-slate-500 pt-0.5 tabular-nums">
                                          Edited by{" "}
                                          {expense.updated_by_name || "member"}{" "}
                                          on{" "}
                                          {formatExpenseDate(
                                            expense.updated_at
                                          )}
                                        </p>
                                      )}
                                    </div>

                                    <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setModalExpense(expense);
                                          setModalDuplicate(true);
                                          setExpenseModalOpen(true);
                                        }}
                                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer"
                                      >
                                        <Copy className="w-3.5 h-3.5" />
                                        <span>Duplicate</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setModalExpense(expense);
                                          setModalDuplicate(false);
                                          setExpenseModalOpen(true);
                                        }}
                                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer"
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                        <span>Edit</span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={
                                          deletingExpenseId === expense.id
                                        }
                                        onClick={() =>
                                          handleDeleteExpense(expense)
                                        }
                                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 disabled:opacity-60 px-3 py-1.5 text-xs font-medium text-rose-600 cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                        <span>
                                          {deletingExpenseId === expense.id
                                            ? "Deleting..."
                                            : "Delete"}
                                        </span>
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Right Column: Net Balances + Members */}
              <div className="lg:col-span-1 space-y-6">
                {/* Net Balances Card */}
                <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
                  <h2 className="text-base font-semibold text-slate-900">
                    Net balances
                  </h2>

                  <ul className="divide-y divide-slate-100">
                    {balancesData.balances.map((entry) => {
                      const net = entry.net_balance_paise;
                      const netLabel =
                        net === 0
                          ? "Settled"
                          : formatPaise(net, { showSign: true });
                      const netClass =
                        net > 0
                          ? "text-emerald-600"
                          : net < 0
                            ? "text-rose-600"
                            : "text-slate-500";

                      return (
                        <li
                          key={entry.user_id}
                          className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="text-sm font-medium text-slate-900 truncate">
                                {entry.name}
                                {entry.user_id === user?.id ? " (You)" : ""}
                              </p>
                              {!entry.is_member && (
                                <span className="shrink-0 rounded bg-slate-100 border border-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                                  Former
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                              Paid {formatPaise(entry.total_paid_paise)} · Owed{" "}
                              {formatPaise(entry.total_owed_paise)}
                            </p>
                          </div>

                          <span
                            className={`shrink-0 text-sm font-semibold tabular-nums ${netClass}`}
                          >
                            {netLabel}
                          </span>
                        </li>
                      );
                    })}
                  </ul>

                  <p className="text-xs text-slate-400 pt-2 border-t border-slate-100">
                    Settle-up suggestions and UPI links coming in Week 3.
                  </p>
                </section>

                {/* Members Card */}
                <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold text-slate-900">
                      Members
                    </h2>
                    <span className="text-xs font-medium text-slate-500 tabular-nums">
                      {group.members.length}{" "}
                      {group.members.length === 1 ? "person" : "people"}
                    </span>
                  </div>

                  <ul className="divide-y divide-slate-100">
                    {group.members.map((member) => (
                      <li
                        key={member.id}
                        className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="h-9 w-9 shrink-0 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold text-sm flex items-center justify-center">
                            {member.name.charAt(0).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 truncate">
                              {member.name}
                            </p>
                            <p className="text-xs text-slate-500 truncate">
                              {member.email}
                            </p>
                          </div>
                        </div>

                        {member.upi_id ? (
                          <span
                            title={member.upi_id}
                            className="shrink-0 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-medium text-emerald-700"
                          >
                            UPI linked
                          </span>
                        ) : (
                          <span className="shrink-0 rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-xs font-medium text-slate-500">
                            No UPI yet
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>

                  {/* Add Member by Email */}
                  <form
                    onSubmit={handleAddMember}
                    className="pt-4 border-t border-slate-100 space-y-2.5"
                  >
                    <label
                      htmlFor="add-member-email"
                      className="block text-xs font-medium uppercase tracking-wide text-slate-500"
                    >
                      Add Member by Email
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="add-member-email"
                        type="email"
                        required
                        value={memberEmail}
                        onChange={(e) => setMemberEmail(e.target.value)}
                        placeholder="friend@iitr.ac.in"
                        className="flex-1 min-w-0 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                      />
                      <button
                        type="submit"
                        disabled={adding}
                        className="inline-flex items-center gap-1.5 shrink-0 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white px-3.5 py-2 text-sm font-medium transition cursor-pointer"
                      >
                        <UserPlus className="w-4 h-4" />
                        <span>{adding ? "Adding..." : "Add"}</span>
                      </button>
                    </div>

                    {addError && (
                      <p className="text-xs text-rose-600">{addError}</p>
                    )}
                    {addSuccess && (
                      <p className="text-xs text-emerald-700">{addSuccess}</p>
                    )}
                  </form>
                </section>
              </div>
            </div>
          </>
        )}
      </main>

      {expenseModalOpen && group && (
        <ExpenseModal
          groupId={group.id}
          members={group.members}
          currentUserId={user?.id}
          expense={modalExpense}
          isDuplicate={modalDuplicate}
          onClose={() => {
            setExpenseModalOpen(false);
            setModalExpense(null);
            setModalDuplicate(false);
          }}
          onSaved={handleExpenseSaved}
        />
      )}
    </div>
  );
}

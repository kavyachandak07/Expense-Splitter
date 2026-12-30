import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Plus, Receipt, Users } from "lucide-react";
import { apiRequest } from "../api/client";
import CreateGroupModal from "../components/CreateGroupModal";
import Navbar from "../components/Navbar";
import { formatPaise } from "../utils/money";
import { GROUP_CATEGORIES, PENDING_INVITE_KEY } from "../utils/validation";

const FILTER_TABS = ["All", ...GROUP_CATEGORIES];

export default function DashboardPage() {
  const navigate = useNavigate();
  const [groups, setGroups] = useState([]);
  const [summary, setSummary] = useState({
    total_owed_to_you_paise: 0,
    total_you_owe_paise: 0,
    net_balance_paise: 0,
  });
  const [loadingGroups, setLoadingGroups] = useState(true);
  const [fetchError, setFetchError] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState("All");

  const [inviteCode, setInviteCode] = useState("");
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState("");
  const [joinHint, setJoinHint] = useState("");

  useEffect(() => {
    const pending = sessionStorage.getItem(PENDING_INVITE_KEY);
    if (pending) {
      setInviteCode(pending);
      setJoinHint(
        `Invite code ${pending} pre-filled. Click Join with Code to confirm.`
      );
      sessionStorage.removeItem(PENDING_INVITE_KEY);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([apiRequest("/groups"), apiRequest("/balances/summary")])
      .then(([groupsData, summaryData]) => {
        if (!cancelled) {
          setGroups(groupsData);
          setSummary(summaryData);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setFetchError(err.message);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingGroups(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  function handleGroupCreated(createdGroup) {
    const newSummary = {
      id: createdGroup.id,
      name: createdGroup.name,
      description: createdGroup.description,
      category: createdGroup.category || "Other",
      invite_code: createdGroup.invite_code,
      created_by: createdGroup.created_by,
      created_at: createdGroup.created_at,
      member_count: createdGroup.members?.length || 1,
      my_balance_paise: 0,
      total_spend_paise: 0,
      expense_count: 0,
    };
    setGroups((prev) => [newSummary, ...prev]);
  }

  const filteredGroups =
    selectedCategory === "All"
      ? groups
      : groups.filter((g) => g.category === selectedCategory);

  async function handleJoinByCode(event) {
    event.preventDefault();
    setJoinError("");

    const normalized = inviteCode.trim().toUpperCase();
    if (normalized.length !== 6) {
      setJoinError("Enter a 6-character invite code.");
      return;
    }

    setJoining(true);
    try {
      const joined = await apiRequest("/groups/join", {
        method: "POST",
        body: JSON.stringify({ invite_code: normalized }),
      });
      setInviteCode("");
      navigate(`/groups/${joined.id}`);
    } catch (err) {
      setJoinError(err.message);
    } finally {
      setJoining(false);
    }
  }

  const netColorClass =
    summary.net_balance_paise > 0
      ? "text-emerald-600"
      : summary.net_balance_paise < 0
        ? "text-rose-600"
        : "text-slate-900";

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Action bar: Create Group + Join with Code */}
        <section className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-medium px-4 py-2.5 text-sm transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Create Group</span>
            </button>
            <p className="text-sm text-slate-500">
              Start a room, mess table, trip, or club ledger.
            </p>
          </div>

          <form
            onSubmit={handleJoinByCode}
            className="flex flex-col items-start lg:items-end gap-1.5"
          >
            <div className="flex items-center gap-2">
              <input
                type="text"
                maxLength={10}
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                placeholder="6-char code"
                aria-label="Invite code"
                className="w-36 rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono uppercase tracking-wider text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
              />
              <button
                type="submit"
                disabled={joining}
                className="rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 px-4 py-2 text-sm font-medium text-slate-800 transition cursor-pointer"
              >
                {joining ? "Joining..." : "Join with Code"}
              </button>
            </div>
            {joinHint && !joinError && (
              <p className="text-xs text-emerald-700">{joinHint}</p>
            )}
            {joinError && <p className="text-xs text-rose-600">{joinError}</p>}
          </form>
        </section>

        {/* Balance overview across all groups */}
        {!loadingGroups && !fetchError && (
          <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Net balance
              </p>
              <p
                className={`mt-1.5 text-2xl font-bold tabular-nums ${netColorClass}`}
              >
                {formatPaise(summary.net_balance_paise, { showSign: true })}
              </p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                You are owed
              </p>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-emerald-600">
                {formatPaise(summary.total_owed_to_you_paise)}
              </p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                You owe
              </p>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-rose-600">
                {formatPaise(summary.total_you_owe_paise)}
              </p>
            </div>
          </section>
        )}

        {/* Groups grid */}
        <section>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5">
              <h1 className="text-lg font-semibold text-slate-900">
                Your Groups
              </h1>
              <span className="text-sm text-slate-500 tabular-nums">
                ({filteredGroups.length})
              </span>
            </div>

            {groups.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {FILTER_TABS.map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setSelectedCategory(tab)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                      selectedCategory === tab
                        ? "bg-slate-900 text-white"
                        : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            )}
          </div>

          {loadingGroups ? (
            <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-500">
              Loading groups...
            </div>
          ) : fetchError ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
              {fetchError}
            </div>
          ) : groups.length === 0 ? (
            <div className="bg-white rounded-xl border border-dashed border-slate-300 p-10 text-center">
              <Users className="w-8 h-8 text-slate-400 mx-auto mb-3" />
              <h2 className="text-base font-semibold text-slate-900">
                No groups yet
              </h2>
              <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
                Create a group like &ldquo;Bhawan Mess&rdquo; or &ldquo;Rishikesh
                Trip&rdquo;, or enter a 6-character invite code from a friend.
              </p>
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-medium px-4 py-2 text-sm transition cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Create your first group</span>
              </button>
            </div>
          ) : filteredGroups.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
              No groups in {selectedCategory}.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredGroups.map((group) => {
                const myBal = group.my_balance_paise ?? 0;
                const expenseLabel =
                  group.expense_count === 0
                    ? "No expenses yet"
                    : `${group.expense_count} ${
                        group.expense_count === 1 ? "expense" : "expenses"
                      }`;

                return (
                  <Link
                    key={group.id}
                    to={`/groups/${group.id}`}
                    className="group bg-white rounded-xl border border-slate-200 hover:border-emerald-500 p-5 flex flex-col justify-between gap-4 transition"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h2 className="text-base font-semibold text-slate-900 group-hover:text-emerald-700 transition">
                          {group.name}
                        </h2>
                        <span className="shrink-0 rounded-md bg-slate-100 border border-slate-200 px-2 py-0.5 text-xs font-mono font-medium text-slate-700">
                          {group.invite_code}
                        </span>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                          {group.category}
                        </span>
                        {myBal > 0 ? (
                          <span className="inline-flex items-center rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-xs font-medium text-emerald-700 tabular-nums">
                            You get {formatPaise(myBal)}
                          </span>
                        ) : myBal < 0 ? (
                          <span className="inline-flex items-center rounded-md bg-rose-50 border border-rose-200 px-2 py-0.5 text-xs font-medium text-rose-700 tabular-nums">
                            You owe {formatPaise(Math.abs(myBal))}
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-md bg-slate-50 border border-slate-200 px-2 py-0.5 text-xs font-medium text-slate-500">
                            Settled up
                          </span>
                        )}
                      </div>

                      {group.description && (
                        <p className="text-sm text-slate-500 mt-2 line-clamp-2">
                          {group.description}
                        </p>
                      )}
                    </div>

                    <div className="pt-3 border-t border-slate-100 space-y-2">
                      <div className="flex items-center justify-between text-xs text-slate-500 tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Receipt className="w-3.5 h-3.5 text-slate-400" />
                          {expenseLabel}
                        </span>
                        <span>
                          Total {formatPaise(group.total_spend_paise ?? 0)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1.5 tabular-nums font-medium text-slate-600">
                          <Users className="w-3.5 h-3.5 text-slate-400" />
                          {group.member_count}{" "}
                          {group.member_count === 1 ? "member" : "members"}
                        </span>
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-600 group-hover:translate-x-0.5 transition">
                          Open <ArrowRight className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {createOpen && (
        <CreateGroupModal
          onClose={() => setCreateOpen(false)}
          onCreated={handleGroupCreated}
        />
      )}
    </div>
  );
}

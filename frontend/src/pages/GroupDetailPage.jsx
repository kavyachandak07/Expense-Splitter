import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Check, Copy, Receipt, UserPlus } from "lucide-react";
import { apiRequest } from "../api/client";
import Navbar from "../components/Navbar";

export default function GroupDetailPage() {
  const { groupId } = useParams();
  const [group, setGroup] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef(null);

  const [memberEmail, setMemberEmail] = useState("");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState("");
  const [addSuccess, setAddSuccess] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    apiRequest(`/groups/${groupId}`)
      .then((data) => {
        if (!cancelled) {
          setGroup(data);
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
    };
  }, []);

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
    } catch (err) {
      setAddError(err.message);
    } finally {
      setAdding(false);
    }
  }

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
            <section className="bg-white rounded-xl border border-slate-200 p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-slate-900">
                  {group.name}
                </h1>
                {group.description && (
                  <p className="text-sm text-slate-500 mt-1">
                    {group.description}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-500">
                  Invite Code:{" "}
                  <span className="font-mono font-semibold text-sm text-slate-900 ml-1">
                    {group.invite_code}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyInviteCode}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-700 transition cursor-pointer"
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
              </div>
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Members Card */}
              <section className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-5 space-y-4">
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

              {/* Week 2 Placeholder Card */}
              <section className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-6 flex flex-col justify-between gap-6">
                <div>
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-600 mb-3">
                    <Receipt className="w-5 h-5" />
                  </div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Expenses &amp; Net Balances — Coming in Week 2
                  </h2>
                  <p className="text-sm text-slate-500 mt-1.5 leading-relaxed">
                    Once expense logging is enabled next week, this panel will
                    track every shared bill in exact paise and compute live net
                    balances across the group.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                    <p className="text-xs font-medium text-slate-500">
                      Equal Split
                    </p>
                    <p className="text-sm font-semibold text-slate-900 mt-1 tabular-nums">
                      ₹300.00 / 3 = ₹100.00
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                    <p className="text-xs font-medium text-slate-500">
                      Exact Split
                    </p>
                    <p className="text-sm font-semibold text-slate-900 mt-1 tabular-nums">
                      ₹120.00 + ₹180.00
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                    <p className="text-xs font-medium text-slate-500">
                      Percentage Split
                    </p>
                    <p className="text-sm font-semibold text-slate-900 mt-1 tabular-nums">
                      60% / 40% of ₹500.00
                    </p>
                  </div>
                </div>
              </section>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

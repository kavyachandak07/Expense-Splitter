import { useState, useEffect, useCallback } from "react";
import SplashScreen from "./components/SplashScreen";
import ExpenseSection from "./components/ExpenseSection";
import BalancesAndGraph from "./components/BalancesAndGraph";
import { getMemberColor, getSmartInitials } from "./utils/memberStyle";

const API_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

export default function App() {
  const [showSplash, setShowSplash] = useState(
    () => sessionStorage.getItem("splashSeen") !== "true"
  );

  const handleSplashFinish = useCallback(() => {
    sessionStorage.setItem("splashSeen", "true");
    setShowSplash(false);
  }, []);

  const [theme, setTheme] = useState(() => {
    return localStorage.getItem("expense_splitter_theme") || "dark";
  });

  useEffect(() => {
    document.documentElement.classList.toggle("light-theme", theme === "light");
    localStorage.setItem("expense_splitter_theme", theme);
  }, [theme]);

  const toggleTheme = () => setTheme((t) => (t === "dark" ? "light" : "dark"));

  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem("expense_splitter_user");
    return saved ? JSON.parse(saved) : null;
  });

  const [isSignup, setIsSignup] = useState(false);

  // Auth form state
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Groups state
  const [groups, setGroups] = useState([]);
  const [groupsStatus, setGroupsStatus] = useState("loading"); // "loading" | "ready" | "error"
  const [groupName, setGroupName] = useState("");
  const [creatingGroup, setCreatingGroup] = useState(false);

  // Selected Group Workspace state
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [members, setMembers] = useState([]);
  const [showAddMember, setShowAddMember] = useState(false);
  const [memberEmail, setMemberEmail] = useState("");
  const [memberError, setMemberError] = useState("");
  const [memberSuccess, setMemberSuccess] = useState("");
  const [addingMember, setAddingMember] = useState(false);

  // Shared refresh trigger
  const [refreshKey, setRefreshKey] = useState(0);
  const triggerRefresh = () => setRefreshKey((k) => k + 1);

  useEffect(() => {
    if (user) {
      fetchGroups(user.user_id);
    }
  }, [user]);

  useEffect(() => {
    if (selectedGroup) {
      fetchMembers(selectedGroup.id);
      setShowAddMember(false);
      setMemberError("");
      setMemberSuccess("");
    }
  }, [selectedGroup]);

  async function handleAuth(e) {
    e.preventDefault();
    setError("");
    setLoading(true);

    const endpoint = isSignup ? "/auth/signup" : "/auth/login";
    const payload = isSignup ? { name, email, password } : { email, password };

    try {
      const res = await fetch(`${API_URL}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Authentication failed");

      localStorage.setItem("expense_splitter_user", JSON.stringify(data));
      setUser(data);
    } catch (err) {
      setError(
        err.message === "Failed to fetch"
          ? "Cannot reach backend. Make sure uvicorn is running on port 8000."
          : err.message
      );
    } finally {
      setLoading(false);
    }
  }

  function handleLogout() {
    localStorage.removeItem("expense_splitter_user");
    setUser(null);
    setGroups([]);
    setSelectedGroup(null);
    setMembers([]);
  }

  async function fetchGroups(userId) {
    setGroupsStatus("loading");
    try {
      const res = await fetch(`${API_URL}/groups/${userId}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Could not load groups");
      setGroups(data.groups || []);
      setGroupsStatus("ready");
    } catch (err) {
      setGroupsStatus("error");
      console.error("Failed to fetch groups:", err);
    }
  }

  async function handleCreateGroup(e) {
    e.preventDefault();
    if (!groupName.trim()) return;
    setCreatingGroup(true);

    try {
      const res = await fetch(`${API_URL}/groups`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: groupName.trim(), created_by: user.user_id }),
      });
      const data = await res.json();
      if (res.ok) {
        setGroups((prev) => [...prev, data]);
        setGroupName("");
      }
    } catch (err) {
      console.error("Failed to create group:", err);
    } finally {
      setCreatingGroup(false);
    }
  }

  async function fetchMembers(groupId) {
    try {
      const res = await fetch(`${API_URL}/groups/${groupId}/members`);
      const data = await res.json();
      if (res.ok) setMembers(data.members || []);
    } catch (err) {
      console.error("Failed to fetch members:", err);
    }
  }

  async function handleAddMember(e) {
    e.preventDefault();
    if (!memberEmail.trim()) return;
    setMemberError("");
    setMemberSuccess("");
    setAddingMember(true);

    try {
      const res = await fetch(`${API_URL}/groups/${selectedGroup.id}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: memberEmail.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Could not add member");

      setMembers((prev) => [...prev, data]);
      setMemberEmail("");
      setMemberSuccess(`Added ${data.name}`);
      triggerRefresh();
    } catch (err) {
      setMemberError(err.message);
    } finally {
      setAddingMember(false);
    }
  }

  const themeButton = (
    <button
      type="button"
      onClick={toggleTheme}
      title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
      className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#322B24] bg-[#1F1A17] hover:border-[#C9A96E]/50 text-[#D4C9BC] transition cursor-pointer"
    >
      {theme === "dark" ? "☀ Light" : "☾ Dark"}
    </button>
  );

  let content;

  if (!user) {
    // --- Logged Out View (Login / Signup) ---
    content = (
      <div className="min-h-screen bg-[#13100E] text-[#F3ECE1] flex items-center justify-center p-4 relative">
        <div className="fixed top-4 right-4">{themeButton}</div>
        <div className="w-full max-w-md bg-[#1C1815] border border-[#2E2721] rounded-2xl p-8 shadow-2xl">
          <div className="mb-7">
            <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[#C9A96E]">
              Private Ledger
            </span>
            <h1 className="text-3xl font-serif tracking-tight text-[#F7F1E8] mt-1.5">
              Expense Splitter
            </h1>
            <p className="text-[#9E9386] text-sm mt-1.5">
              {isSignup
                ? "Create your account to manage shared expenses"
                : "Sign in to access your groups and settlements"}
            </p>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-[#D47A7A]/10 border border-[#D47A7A]/30 text-[#E59898] text-sm">
              {error}
            </div>
          )}

          <form onSubmit={handleAuth} className="space-y-4">
            {isSignup && (
              <div>
                <label className="block text-xs font-medium text-[#B5A99B] mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  placeholder="Akshansh Jain"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#14110F] border border-[#322B24] text-sm text-[#F3ECE1] placeholder:text-[#6B6157] focus:outline-none focus:border-[#C9A96E] transition"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-[#B5A99B] mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#14110F] border border-[#322B24] text-sm text-[#F3ECE1] placeholder:text-[#6B6157] focus:outline-none focus:border-[#C9A96E] transition"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#B5A99B] mb-1.5">
                Password
              </label>
              <input
                type="password"
                placeholder="Minimum 6 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#14110F] border border-[#322B24] text-sm text-[#F3ECE1] placeholder:text-[#6B6157] focus:outline-none focus:border-[#C9A96E] transition"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 mt-2 rounded-lg bg-[#C9A96E] hover:bg-[#D7BA82] disabled:opacity-50 text-[#14110F] text-sm font-semibold tracking-wide transition cursor-pointer"
            >
              {loading ? "Please wait..." : isSignup ? "Create Account" : "Sign In"}
            </button>
          </form>

          <button
            onClick={() => {
              setIsSignup(!isSignup);
              setError("");
            }}
            className="mt-5 w-full text-xs text-[#9E9386] hover:text-[#C9A96E] transition cursor-pointer"
          >
            {isSignup
              ? "Already have an account? Sign in"
              : "New here? Create an account"}
          </button>
        </div>
      </div>
    );
  } else if (selectedGroup) {
    // --- Wide 2-Column Group Workspace View ---
    content = (
      <div className="min-h-screen bg-[#13100E] text-[#F3ECE1]">
        {/* Warm Top Navigation Bar */}
        <header className="bg-[#181411]/95 backdrop-blur border-b border-[#2B241E] sticky top-0 z-20">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
            <div className="flex items-center gap-3.5 min-w-0">
              <button
                onClick={() => setSelectedGroup(null)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#322B24] bg-[#1F1A17] hover:border-[#C9A96E]/50 text-[#D4C9BC] transition cursor-pointer whitespace-nowrap"
              >
                ← <span className="hidden sm:inline">Groups</span>
              </button>
              <div className="h-5 w-px bg-[#2E2721]" />
              <div className="min-w-0">
                <h1 className="text-xl font-serif tracking-tight text-[#F7F1E8] leading-tight truncate">
                  {selectedGroup.name}
                </h1>
                <p className="text-[11px] text-[#8A7F73] font-mono truncate">
                  <span className="hidden sm:inline">#{selectedGroup.id.slice(0, 8)} · </span>
                  {members.length}{" "}
                  {members.length === 1 ? "member" : "members"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0 whitespace-nowrap">
              <span className="hidden sm:inline text-xs text-[#9E9386] mr-1">
                {user.name}
              </span>
              {themeButton}
              <button
                onClick={handleLogout}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#322B24] hover:border-[#C9A96E]/40 text-[#B5A99B] hover:text-[#F3ECE1] transition cursor-pointer"
              >
                Sign out
              </button>
            </div>
          </div>
        </header>

        <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6">
          {/* Slim Horizontal Members Bar */}
          <div className="bg-[#1C1815] border border-[#2E2721] rounded-xl px-4 py-3 mb-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#8A7F73] mr-1">
                  Members
                </span>
                {members.map((m) => {
                  const color = getMemberColor(m.id);
                  return (
                    <div
                      key={m.id}
                      title={m.email}
                      className="pl-1.5 pr-3 py-1 rounded-full bg-[#14110F] border border-[#2E2721] text-xs flex items-center gap-1.5"
                    >
                      <span
                        className={`w-5 h-5 rounded-full ${color.bg} ${color.text} border ${color.border} flex items-center justify-center text-[10px] font-semibold`}
                      >
                        {getSmartInitials(m.name)}
                      </span>
                      <span className="font-medium text-[#E5DDD2]">{m.name}</span>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => {
                  setShowAddMember((prev) => !prev);
                  setMemberError("");
                  setMemberSuccess("");
                }}
                className="px-3 py-1.5 rounded-lg border border-[#C9A96E]/35 bg-[#C9A96E]/10 hover:bg-[#C9A96E]/20 text-xs font-medium text-[#DEC087] transition cursor-pointer"
              >
                {showAddMember ? "Close" : "+ Invite Member"}
              </button>
            </div>

            {showAddMember && (
              <div className="mt-3 pt-3 border-t border-[#2A241E]">
                <form onSubmit={handleAddMember} className="flex gap-2">
                  <input
                    type="email"
                    placeholder="Enter friend's registered email..."
                    value={memberEmail}
                    onChange={(e) => setMemberEmail(e.target.value)}
                    required
                    className="flex-1 px-3 py-1.5 rounded-lg bg-[#14110F] border border-[#322B24] text-sm text-[#F3ECE1] placeholder:text-[#6B6157] focus:outline-none focus:border-[#C9A96E]"
                  />
                  <button
                    type="submit"
                    disabled={addingMember}
                    className="px-4 py-1.5 rounded-lg bg-[#C9A96E] hover:bg-[#D7BA82] disabled:opacity-50 text-[#14110F] text-xs font-semibold transition cursor-pointer"
                  >
                    {addingMember ? "Adding..." : "Add"}
                  </button>
                </form>
                {memberError && (
                  <p className="mt-2 text-xs text-[#E59898]">{memberError}</p>
                )}
                {memberSuccess && (
                  <p className="mt-2 text-xs text-[#8DC4AC]">{memberSuccess}</p>
                )}
              </div>
            )}
          </div>

          {/* 2-Column Horizontal Dashboard */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Sticky Balances, Debt Graph & Settlements */}
            <div className="lg:col-span-6 lg:sticky lg:top-22">
              <BalancesAndGraph
                groupId={selectedGroup.id}
                refreshKey={refreshKey}
                onSettled={triggerRefresh}
              />
            </div>

            {/* Right Column: Unified Add Expense Card & Ledger History */}
            <div className="lg:col-span-6">
              <ExpenseSection
                groupId={selectedGroup.id}
                members={members}
                currentUser={user}
                refreshKey={refreshKey}
                onDataChange={triggerRefresh}
              />
            </div>
          </div>
        </main>
      </div>
    );
  } else {
    // --- Logged In Dashboard (Groups List) ---
    content = (
      <div className="min-h-screen bg-[#13100E] text-[#F3ECE1]">
        <header className="bg-[#181411] border-b border-[#2B241E]">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
            <div>
              <h1 className="text-xl font-serif tracking-tight text-[#F7F1E8]">
                Expense Splitter
              </h1>
              <p className="text-xs text-[#8A7F73]">
                {user.name} · {user.email}
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              {themeButton}
              <button
                onClick={handleLogout}
                className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-[#322B24] hover:border-[#C9A96E]/40 text-[#B5A99B] hover:text-[#F3ECE1] transition cursor-pointer"
              >
                Sign out
              </button>
            </div>
          </div>
        </header>

        <main className="max-w-3xl mx-auto px-4 sm:px-6 py-8">
          {/* Create Group Card */}
          <div className="bg-[#1C1815] border border-[#2E2721] rounded-2xl p-6 mb-8">
            <label className="block text-[10px] font-semibold uppercase tracking-[0.2em] text-[#C9A96E] mb-3">
              Create New Group
            </label>
            <form onSubmit={handleCreateGroup} className="flex gap-2.5">
              <input
                type="text"
                placeholder="e.g., Rishikesh Trip, Wing Canteen, Flat 402"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                className="flex-1 px-3.5 py-2.5 rounded-lg bg-[#14110F] border border-[#322B24] text-sm text-[#F3ECE1] placeholder:text-[#6B6157] focus:outline-none focus:border-[#C9A96E] transition"
              />
              <button
                type="submit"
                disabled={creatingGroup}
                className="px-5 py-2.5 rounded-lg bg-[#C9A96E] hover:bg-[#D7BA82] disabled:opacity-50 text-[#14110F] text-sm font-semibold transition cursor-pointer"
              >
                {creatingGroup ? "Creating..." : "Create"}
              </button>
            </form>
          </div>

          {/* Groups List */}
          <div className="flex items-center justify-between mb-3 px-1">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#8A7F73]">
              Your Groups
            </h2>
            <span className="text-xs text-[#6B6157]">{groups.length} total</span>
          </div>

          {groups.length === 0 ? (
            <div className="p-10 rounded-2xl bg-[#1C1815] border border-dashed border-[#322B24] text-center text-[#8A7F73] text-sm">
              {groupsStatus === "loading"
                ? "Loading your groups... the free server can take up to a minute to wake up."
                : groupsStatus === "error"
                ? "Could not load your groups. Check your connection and refresh the page."
                : "No groups yet. Create your first group above to get started."}
            </div>
          ) : (
            <div className="space-y-2.5">
              {groups.map((g) => (
                <button
                  key={g.id}
                  onClick={() => setSelectedGroup(g)}
                  className="w-full text-left px-5 py-4 rounded-xl bg-[#1C1815] border border-[#2E2721] hover:border-[#C9A96E]/55 transition flex items-center justify-between cursor-pointer group"
                >
                  <div>
                    <span className="font-serif text-lg text-[#F7F1E8]">{g.name}</span>
                    <p className="text-[11px] text-[#7D7267] font-mono mt-0.5">
                      #{g.id.slice(0, 8)}
                    </p>
                  </div>
                  <span className="text-xs font-medium text-[#9E9386] group-hover:text-[#C9A96E] transition">
                    Open workspace →
                  </span>
                </button>
              ))}
            </div>
          )}
        </main>
      </div>
    );
  }

  return (
    <>
      {showSplash && <SplashScreen onFinish={handleSplashFinish} theme={theme} />}
      {content}
    </>
  );
}
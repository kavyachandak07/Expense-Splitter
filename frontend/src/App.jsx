import { useState, useEffect } from "react";
import GroupDetail from "./GroupDetail"; // <-- NEW (1)

function App() {
  const [isLoginMode, setIsLoginMode] = useState(true);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [user, setUser] = useState(null);
  const [error, setError] = useState("");

  // Group dashboard state
  const [groups, setGroups] = useState([]);
  const [groupName, setGroupName] = useState("");
  const [groupError, setGroupError] = useState("");
  const [selectedGroup, setSelectedGroup] = useState(null); // <-- NEW (2)

  // Fetch the logged-in user's groups whenever `user` changes
  useEffect(() => {
    if (!user) {
      setGroups([]);
      return;
    }

    async function fetchGroups() {
      try {
        const response = await fetch(`http://127.0.0.1:5000/api/groups?user_id=${user.id}`);
        const data = await response.json();
        if (response.ok) {
          setGroups(data.groups);
        }
      } catch {
        setGroupError("Could not load groups from backend.");
      }
    }

    fetchGroups();
  }, [user]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    const endpoint = isLoginMode ? "/api/login" : "/api/signup";
    const payload = isLoginMode
      ? { email, password }
      : { name, email, password };

    try {
      const response = await fetch(`http://127.0.0.1:5000${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Something went wrong");
        return;
      }

      setUser(data.user);
      setName("");
      setEmail("");
      setPassword("");
    } catch {
      setError("Could not connect to backend. Is Flask running?");
    }
  }

  async function handleCreateGroup(e) {
    e.preventDefault();
    setGroupError("");

    try {
      const response = await fetch("http://127.0.0.1:5000/api/groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: groupName, created_by: user.id }),
      });

      const data = await response.json();

      if (!response.ok) {
        setGroupError(data.error || "Could not create group");
        return;
      }

      setGroups((prevGroups) => [data.group, ...prevGroups]);
      setGroupName("");
    } catch {
      setGroupError("Could not connect to backend. Is Flask running?");
    }
  }

  function handleLogout() {
    setUser(null);
    setSelectedGroup(null); // <-- NEW (3)
    setError("");
    setGroupError("");
  }

  // View 1: Shown when a user is logged in
  if (user) {
    // <-- NEW (4a): Show GroupDetail when a group is selected
    if (selectedGroup) {
      return (
        <GroupDetail
          group={selectedGroup}
          user={user}
          onBack={() => setSelectedGroup(null)}
        />
      );
    }

    return (
      <div style={{ padding: "40px", fontFamily: "sans-serif", maxWidth: "550px", margin: "0 auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "16px" }}>
          <h1>Expense Splitter</h1>
          <button onClick={handleLogout} style={{ padding: "8px 14px", cursor: "pointer" }}>
            Log Out
          </button>
        </div>

        <p style={{ marginTop: "4px", color: "#9ca3af" }}>
          Signed in as <strong>{user.name}</strong> ({user.email})
        </p>

        <hr style={{ margin: "24px 0", borderColor: "#2e303a" }} />

        <h2>Create a New Group</h2>
        {groupError && (
          <p style={{ color: "#ff6b6b", marginBottom: "12px" }}>{groupError}</p>
        )}

        <form onSubmit={handleCreateGroup} style={{ display: "flex", gap: "10px", marginBottom: "28px" }}>
          <input
            type="text"
            placeholder="e.g., Mussoorie Trip, Hostel Wing B"
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            required
            style={{ flex: 1, padding: "10px" }}
          />
          <button type="submit" style={{ padding: "10px 16px", cursor: "pointer" }}>
            Create
          </button>
        </form>

        <h2>Your Groups</h2>
        {groups.length === 0 ? (
          <p style={{ color: "#9ca3af" }}>You haven&apos;t joined any groups yet. Create one above!</p>
        ) : (
          <ul style={{ listStyle: "none", padding: 0, display: "flex", flexDirection: "column", gap: "10px" }}>
            {groups.map((group) => (
              // <-- NEW (4b): Clickable group card
              <li
                key={group.id}
                onClick={() => setSelectedGroup(group)}
                style={{
                  padding: "14px 16px",
                  backgroundColor: "#22242d",
                  borderRadius: "8px",
                  border: "1px solid #2e303a",
                  cursor: "pointer",
                  display: "flex",
                  justifyContent: "space-between",
                }}
              >
                <strong>{group.name}</strong>
                <span style={{ color: "#9ca3af" }}>Open →</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  // View 2: Shown when nobody is logged in
  return (
    <div style={{ padding: "40px", fontFamily: "sans-serif", maxWidth: "400px", margin: "0 auto" }}>
      <h1>Expense Splitter</h1>
      <h2>{isLoginMode ? "Log In" : "Create Account"}</h2>

      {error && (
        <p style={{ color: "#ff6b6b", marginBottom: "12px" }}>{error}</p>
      )}

      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        {!isLoginMode && (
          <input
            type="text"
            placeholder="Full Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            style={{ padding: "10px" }}
          />
        )}

        <input
          type="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          style={{ padding: "10px" }}
        />

        <input
          type="password"
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          style={{ padding: "10px" }}
        />

        <button type="submit" style={{ padding: "10px", cursor: "pointer" }}>
          {isLoginMode ? "Log In" : "Sign Up"}
        </button>
      </form>

      <p style={{ marginTop: "16px" }}>
        {isLoginMode ? "Don't have an account? " : "Already have an account? "}
        <button
          type="button"
          onClick={() => {
            setIsLoginMode(!isLoginMode);
            setError("");
          }}
          style={{ cursor: "pointer" }}
        >
          {isLoginMode ? "Sign Up" : "Log In"}
        </button>
      </p>
    </div>
  );
}

export default App;
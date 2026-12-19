import { useState, useEffect, useCallback } from "react";

const API_BASE = "http://127.0.0.1:5000";

function formatRupees(paise) {
  return `₹${(Math.abs(paise) / 100).toFixed(2)}`;
}

function GroupDetail({ group, user, onBack }) {
  const [members, setMembers] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [balances, setBalances] = useState([]);
  const [suggestedSettlements, setSuggestedSettlements] = useState([]);
  const [settlements, setSettlements] = useState([]);
  const [settleError, setSettleError] = useState("");

  // Add member form state
  const [memberEmail, setMemberEmail] = useState("");
  const [memberError, setMemberError] = useState("");

  // Add / Edit expense form state
  const [editingExpenseId, setEditingExpenseId] = useState(null);
  const [description, setDescription] = useState("");
  const [amountRupees, setAmountRupees] = useState("");
  const [paidBy, setPaidBy] = useState(user.id);
  const [splitType, setSplitType] = useState("equal");
  const [selectedParticipants, setSelectedParticipants] = useState([]);
  const [customValues, setCustomValues] = useState({});
  const [expenseError, setExpenseError] = useState("");

  const loadGroupData = useCallback(async () => {
    try {
      const [membersRes, expensesRes, balancesRes, settlementsRes] = await Promise.all([
        fetch(`${API_BASE}/api/groups/${group.id}/members`),
        fetch(`${API_BASE}/api/groups/${group.id}/expenses`),
        fetch(`${API_BASE}/api/groups/${group.id}/balances`),
        fetch(`${API_BASE}/api/groups/${group.id}/settlements`),
      ]);

      const [membersData, expensesData, balancesData, settlementsData] = await Promise.all([
        membersRes.json(),
        expensesRes.json(),
        balancesRes.json(),
        settlementsRes.json(),
      ]);

      if (membersRes.ok) {
        setMembers(membersData.members);
        setSelectedParticipants((prev) =>
          prev.length === 0 ? membersData.members.map((m) => m.id) : prev
        );
      }
      if (expensesRes.ok) setExpenses(expensesData.expenses);
      if (balancesRes.ok) {
        setBalances(balancesData.balances);
        setSuggestedSettlements(balancesData.suggested_settlements || []);
      }
      if (settlementsRes.ok) setSettlements(settlementsData.settlements);
    } catch {
      setExpenseError("Could not load group data. Is Flask running?");
    }
  }, [group.id]);

  useEffect(() => {
    loadGroupData();
  }, [loadGroupData]);

  function resetExpenseForm(memberList = members) {
    setEditingExpenseId(null);
    setDescription("");
    setAmountRupees("");
    setPaidBy(user.id);
    setSplitType("equal");
    setSelectedParticipants(memberList.map((m) => m.id));
    setCustomValues({});
    setExpenseError("");
  }

  async function handleSettleUp(suggestion) {
    setSettleError("");

    try {
      const res = await fetch(`${API_BASE}/api/groups/${group.id}/settlements`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          payer_id: suggestion.from_user_id,
          payee_id: suggestion.to_user_id,
          amount_paise: suggestion.amount_paise,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        setSettleError(data.error || "Could not record settlement");
        return;
      }

      loadGroupData();
    } catch {
      setSettleError("Could not connect to backend.");
    }
  }

  async function handleAddMember(e) {
    e.preventDefault();
    setMemberError("");

    try {
      const res = await fetch(`${API_BASE}/api/groups/${group.id}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: memberEmail }),
      });
      const data = await res.json();

      if (!res.ok) {
        setMemberError(data.error || "Could not add member");
        return;
      }

      setMemberEmail("");
      setSelectedParticipants((prev) => [...prev, data.member.id]);
      loadGroupData();
    } catch {
      setMemberError("Could not connect to backend.");
    }
  }

  function toggleParticipant(uid) {
    setSelectedParticipants((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  }

  async function handleSaveExpense(e) {
    e.preventDefault();
    setExpenseError("");

    const amountPaise = Math.round(Number(amountRupees) * 100);
    if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
      setExpenseError("Enter a valid positive amount in rupees.");
      return;
    }

    const payload = {
      description,
      amount_paise: amountPaise,
      paid_by: Number(paidBy),
      split_type: splitType,
    };

    if (splitType === "equal") {
      payload.participants = selectedParticipants;
    } else if (splitType === "exact") {
      payload.splits = members.map((m) => ({
        user_id: m.id,
        amount_paise: Math.round((Number(customValues[m.id]) || 0) * 100),
      }));
    } else if (splitType === "percentage") {
      payload.splits = members.map((m) => ({
        user_id: m.id,
        percentage: Number(customValues[m.id]) || 0,
      }));
    }

    const url = editingExpenseId
      ? `${API_BASE}/api/expenses/${editingExpenseId}`
      : `${API_BASE}/api/groups/${group.id}/expenses`;
    const method = editingExpenseId ? "PUT" : "POST";

    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (!res.ok) {
        setExpenseError(data.error || "Could not save expense");
        return;
      }

      resetExpenseForm();
      loadGroupData();
    } catch {
      setExpenseError("Could not connect to backend.");
    }
  }

  function startEditExpense(exp) {
    setEditingExpenseId(exp.id);
    setDescription(exp.description);
    setAmountRupees((exp.amount_paise / 100).toFixed(2));
    setPaidBy(exp.paid_by);
    setSplitType(exp.split_type);
    setExpenseError("");

    if (exp.split_type === "equal") {
      setSelectedParticipants(exp.splits.map((s) => s.user_id));
      setCustomValues({});
    } else if (exp.split_type === "exact") {
      const map = {};
      exp.splits.forEach((s) => {
        map[s.user_id] = (s.amount_paise / 100).toFixed(2);
      });
      setCustomValues(map);
    } else if (exp.split_type === "percentage") {
      const map = {};
      exp.splits.forEach((s) => {
        map[s.user_id] = ((s.amount_paise / exp.amount_paise) * 100).toFixed(2);
      });
      setCustomValues(map);
    }

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleDeleteExpense(expenseId) {
    try {
      const res = await fetch(`${API_BASE}/api/expenses/${expenseId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        if (editingExpenseId === expenseId) resetExpenseForm();
        loadGroupData();
      }
    } catch {
      setExpenseError("Could not delete expense.");
    }
  }

  return (
    <div style={{ padding: "40px", maxWidth: "650px", margin: "0 auto" }}>
      <button onClick={onBack} style={{ padding: "6px 12px", cursor: "pointer", marginBottom: "16px" }}>
        ← Back to Groups
      </button>

      <h1>{group.name}</h1>

      {/* 1. Balances Section */}
      <section style={{ marginTop: "24px" }}>
        <h2>Balances</h2>
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          {balances.map((b) => {
            const isPositive = b.net_paise > 0;
            const isNegative = b.net_paise < 0;
            const statusColor = isPositive ? "#4ade80" : isNegative ? "#f87171" : "#9ca3af";
            const statusText = isPositive
              ? `is owed ${formatRupees(b.net_paise)}`
              : isNegative
              ? `owes ${formatRupees(b.net_paise)}`
              : "settled up";

            return (
              <div
                key={b.user_id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  padding: "12px 14px",
                  backgroundColor: "#22242d",
                  borderRadius: "8px",
                  border: "1px solid #2e303a",
                }}
              >
                <span><strong>{b.name}</strong></span>
                <span style={{ color: statusColor, fontWeight: 600 }}>{statusText}</span>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. Suggested Settlements (Who Pays Whom) */}
      <section style={{ marginTop: "24px" }}>
        <h2>Who Pays Whom</h2>
        {settleError && <p style={{ color: "#ff6b6b" }}>{settleError}</p>}

        {suggestedSettlements.length === 0 ? (
          <p style={{ color: "#4ade80" }}>Everyone is all settled up!</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {suggestedSettlements.map((s) => (
              <div
                key={`${s.from_user_id}-${s.to_user_id}`}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "12px 14px",
                  backgroundColor: "#22242d",
                  borderRadius: "8px",
                  border: "1px solid #2e303a",
                  gap: "12px",
                }}
              >
                <span>
                  <strong>{s.from_name}</strong> pays <strong>{s.to_name}</strong>{" "}
                  <strong style={{ color: "#fbbf24" }}>{formatRupees(s.amount_paise)}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => handleSettleUp(s)}
                  style={{ padding: "6px 12px", cursor: "pointer", fontWeight: 600 }}
                >
                  Settle Up
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <hr style={{ margin: "28px 0", borderColor: "#2e303a" }} />

      {/* 3. Members Section */}
      <section>
        <h2>Members ({members.length})</h2>
        <p style={{ color: "#9ca3af", marginTop: "4px" }}>
          {members.map((m) => m.name).join(", ")}
        </p>

        {memberError && <p style={{ color: "#ff6b6b" }}>{memberError}</p>}

        <form onSubmit={handleAddMember} style={{ display: "flex", gap: "10px", marginTop: "12px" }}>
          <input
            type="email"
            placeholder="Friend's email (must have an account)"
            value={memberEmail}
            onChange={(e) => setMemberEmail(e.target.value)}
            required
            style={{ flex: 1, padding: "10px" }}
          />
          <button type="submit" style={{ padding: "10px 16px", cursor: "pointer" }}>
            Add Member
          </button>
        </form>
      </section>

      <hr style={{ margin: "28px 0", borderColor: "#2e303a" }} />

      {/* 4. Add / Edit Expense Section */}
      <section>
        <h2>{editingExpenseId ? "Edit Expense" : "Add Expense"}</h2>
        {expenseError && <p style={{ color: "#ff6b6b" }}>{expenseError}</p>}

        <form onSubmit={handleSaveExpense} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <input
            type="text"
            placeholder="Description (e.g., Dominos Pizza, Auto fare)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
            style={{ padding: "10px" }}
          />

          <div style={{ display: "flex", gap: "10px" }}>
            <input
              type="number"
              step="0.01"
              min="0.01"
              placeholder="Amount (₹)"
              value={amountRupees}
              onChange={(e) => setAmountRupees(e.target.value)}
              required
              style={{ flex: 1, padding: "10px" }}
            />

            <select
              value={paidBy}
              onChange={(e) => setPaidBy(Number(e.target.value))}
              style={{ flex: 1, padding: "10px" }}
            >
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  Paid by {m.name}
                </option>
              ))}
            </select>
          </div>

          <select
            value={splitType}
            onChange={(e) => setSplitType(e.target.value)}
            style={{ padding: "10px" }}
          >
            <option value="equal">Split Equally</option>
            <option value="exact">Exact Amounts (₹)</option>
            <option value="percentage">Percentage (%)</option>
          </select>

          {/* Split Inputs */}
          <div style={{ padding: "12px", backgroundColor: "#22242d", borderRadius: "8px", border: "1px solid #2e303a" }}>
            {splitType === "equal" && (
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <small style={{ color: "#9ca3af" }}>Select who shares this bill:</small>
                {members.map((m) => (
                  <label key={m.id} style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={selectedParticipants.includes(m.id)}
                      onChange={() => toggleParticipant(m.id)}
                    />
                    {m.name}
                  </label>
                ))}
              </div>
            )}

            {(splitType === "exact" || splitType === "percentage") && (
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <small style={{ color: "#9ca3af" }}>
                  {splitType === "exact"
                    ? "Enter each member's share in ₹ (must add up to total):"
                    : "Enter each member's percentage (must add up to 100%):"}
                </small>
                {members.map((m) => (
                  <div key={m.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px" }}>
                    <span>{m.name}</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder={splitType === "exact" ? "0.00" : "0"}
                      value={customValues[m.id] ?? ""}
                      onChange={(e) =>
                        setCustomValues((prev) => ({ ...prev, [m.id]: e.target.value }))
                      }
                      style={{ width: "120px", padding: "6px 8px" }}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div style={{ display: "flex", gap: "10px" }}>
            <button type="submit" style={{ flex: 1, padding: "10px", cursor: "pointer" }}>
              {editingExpenseId ? "Update Expense" : "Add Expense"}
            </button>
            {editingExpenseId && (
              <button
                type="button"
                onClick={() => resetExpenseForm()}
                style={{ padding: "10px 16px", cursor: "pointer" }}
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      </section>

      <hr style={{ margin: "28px 0", borderColor: "#2e303a" }} />

      {/* 5. Expense History Section */}
      <section>
        <h2>Expense History ({expenses.length})</h2>
        {expenses.length === 0 ? (
          <p style={{ color: "#9ca3af" }}>No expenses yet. Add your first shared bill above!</p>
        ) : (
          <ul style={{ listStyle: "none", padding: 0, display: "flex", flexDirection: "column", gap: "12px" }}>
            {expenses.map((exp) => (
              <li
                key={exp.id}
                style={{
                  padding: "14px 16px",
                  backgroundColor: "#22242d",
                  borderRadius: "8px",
                  border: "1px solid #2e303a",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <strong>{exp.description}</strong>
                  <strong>{formatRupees(exp.amount_paise)}</strong>
                </div>

                <p style={{ margin: "6px 0", fontSize: "0.9rem", color: "#9ca3af" }}>
                  Paid by {exp.paid_by_name} • Split: {exp.split_type}
                </p>

                <p style={{ margin: "4px 0 10px", fontSize: "0.85rem", color: "#d1d5db" }}>
                  {exp.splits.map((s) => `${s.user_name}: ${formatRupees(s.amount_paise)}`).join(" | ")}
                </p>

                <div style={{ display: "flex", gap: "8px" }}>
                  <button
                    type="button"
                    onClick={() => startEditExpense(exp)}
                    style={{ padding: "4px 10px", cursor: "pointer", fontSize: "0.85rem" }}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteExpense(exp.id)}
                    style={{ padding: "4px 10px", cursor: "pointer", fontSize: "0.85rem", color: "#f87171" }}
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <hr style={{ margin: "28px 0", borderColor: "#2e303a" }} />

      {/* 6. Settlement History Section */}
      <section>
        <h2>Settlement History ({settlements.length})</h2>
        {settlements.length === 0 ? (
          <p style={{ color: "#9ca3af" }}>No settlements recorded yet.</p>
        ) : (
          <ul style={{ listStyle: "none", padding: 0, display: "flex", flexDirection: "column", gap: "8px" }}>
            {settlements.map((s) => (
              <li
                key={s.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "12px 14px",
                  backgroundColor: "#22242d",
                  borderRadius: "8px",
                  border: "1px solid #2e303a",
                }}
              >
                <span>
                  <strong>{s.payer_name}</strong> paid <strong>{s.payee_name}</strong>
                </span>
                <strong style={{ color: "#4ade80" }}>{formatRupees(s.amount_paise)}</strong>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default GroupDetail;
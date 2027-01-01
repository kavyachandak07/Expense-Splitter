import { useState, useEffect } from "react";
import { getMemberColor } from "../utils/memberStyle";

const API_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

function formatRupees(paise) {
  return `₹${(paise / 100).toFixed(2)}`;
}

export default function ExpenseSection({ groupId, members, currentUser, refreshKey, onDataChange }) {
  const [expenses, setExpenses] = useState([]);
  const [loadingExpenses, setLoadingExpenses] = useState(true);
  const [deletingId, setDeletingId] = useState(null);
  const [editingExpenseId, setEditingExpenseId] = useState(null);

  // Unified input mode: "MANUAL" | "QUICK"
  const [inputMode, setInputMode] = useState("MANUAL");

  // Quick-Add state
  const [quickText, setQuickText] = useState("");
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState("");
  const [parsedPreview, setParsedPreview] = useState(null);
  const [confirmingQuick, setConfirmingQuick] = useState(false);

  // Manual form state
  const [description, setDescription] = useState("");
  const [amountRupees, setAmountRupees] = useState("");
  const [paidBy, setPaidBy] = useState(currentUser.user_id);
  const [splitType, setSplitType] = useState("EQUAL");

  // Split details state
  const [selectedIds, setSelectedIds] = useState([]);
  const [exactInputs, setExactInputs] = useState({});
  const [percentInputs, setPercentInputs] = useState({});

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchExpenses();
    setParsedPreview(null);
    setQuickText("");
    setParseError("");
  }, [groupId, refreshKey]);

  useEffect(() => {
    if (!editingExpenseId) {
      setSelectedIds(members.map((m) => m.id));
    }
  }, [members]);

  async function fetchExpenses() {
    setLoadingExpenses(true);
    try {
      const res = await fetch(`${API_URL}/groups/${groupId}/expenses`);
      const data = await res.json();
      if (res.ok) setExpenses(data.expenses || []);
    } catch (err) {
      console.error("Failed to fetch expenses:", err);
    } finally {
      setLoadingExpenses(false);
    }
  }

  async function handleDeleteExpense(expenseId) {
    setDeletingId(expenseId);
    setError("");
    try {
      const res = await fetch(`${API_URL}/groups/${groupId}/expenses/${expenseId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.detail || "Could not delete expense");
      }
      if (editingExpenseId === expenseId) {
        handleCancelEdit();
      }
      setExpenses((prev) => prev.filter((e) => e.id !== expenseId));
      if (onDataChange) onDataChange();
    } catch (err) {
      setError(err.message);
    } finally {
      setDeletingId(null);
    }
  }

  function handleStartEdit(exp) {
    setEditingExpenseId(exp.id);
    setDescription(exp.description);
    setAmountRupees((exp.total_amount_paise / 100).toFixed(2));
    setPaidBy(exp.paid_by);
    setSplitType(exp.split_type);
    setError("");

    const splits = exp.splits || [];
    if (exp.split_type === "EQUAL") {
      setSelectedIds(splits.map((s) => s.user_id));
      setExactInputs({});
      setPercentInputs({});
    } else if (exp.split_type === "EXACT") {
      const mapped = {};
      splits.forEach((s) => {
        mapped[s.user_id] = (s.owed_amount_paise / 100).toFixed(2);
      });
      setExactInputs(mapped);
      setPercentInputs({});
    } else if (exp.split_type === "PERCENTAGE") {
      const mapped = {};
      splits.forEach((s) => {
        const pct =
          exp.total_amount_paise > 0
            ? (s.owed_amount_paise / exp.total_amount_paise) * 100
            : 0;
        mapped[s.user_id] = Number(pct.toFixed(6)).toString();
      });
      setPercentInputs(mapped);
      setExactInputs({});
    }

    setInputMode("MANUAL");
  }

  function handleCancelEdit() {
    setEditingExpenseId(null);
    setDescription("");
    setAmountRupees("");
    setPaidBy(currentUser.user_id);
    setSplitType("EQUAL");
    setSelectedIds(members.map((m) => m.id));
    setExactInputs({});
    setPercentInputs({});
    setError("");
  }

  function getMemberName(userId) {
    const found = members.find((m) => m.id === userId);
    return found ? found.name : "Unknown";
  }

  function toggleParticipant(userId) {
    setSelectedIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  }

  // --- Quick-Add Handlers ---
  async function handleQuickParse(e) {
    e.preventDefault();
    if (!quickText.trim()) return;
    setParseError("");
    setParsedPreview(null);
    setParsing(true);

    try {
      const res = await fetch(`${API_URL}/groups/${groupId}/expenses/parse`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: quickText.trim(),
          current_user_id: currentUser.user_id,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Could not parse expense");
      setParsedPreview(data);
    } catch (err) {
      setParseError(err.message);
    } finally {
      setParsing(false);
    }
  }

  async function handleConfirmQuickAdd() {
    if (!parsedPreview) return;
    setConfirmingQuick(true);
    setParseError("");

    try {
      const res = await fetch(`${API_URL}/groups/${groupId}/expenses`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description: parsedPreview.description,
          paid_by: parsedPreview.paid_by,
          total_amount_paise: parsedPreview.total_amount_paise,
          split_type: parsedPreview.split_type,
          participant_ids: parsedPreview.participant_ids || [],
          exact_splits: parsedPreview.exact_splits,
          percentage_splits: parsedPreview.percentage_splits,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Could not save expense");

      setExpenses((prev) => [data, ...prev]);
      if (onDataChange) onDataChange();
      setParsedPreview(null);
      setQuickText("");
    } catch (err) {
      setParseError(err.message);
    } finally {
      setConfirmingQuick(false);
    }
  }

  function handleLoadIntoForm() {
    if (!parsedPreview) return;
    setEditingExpenseId(null);
    setDescription(parsedPreview.description);
    setAmountRupees((parsedPreview.total_amount_paise / 100).toFixed(2));
    setPaidBy(parsedPreview.paid_by);
    setSplitType(parsedPreview.split_type);

    if (parsedPreview.split_type === "EQUAL") {
      setSelectedIds(parsedPreview.participant_ids || []);
    } else if (parsedPreview.split_type === "EXACT" && parsedPreview.exact_splits) {
      const mapped = {};
      for (const [uid, paise] of Object.entries(parsedPreview.exact_splits)) {
        mapped[uid] = (paise / 100).toFixed(2);
      }
      setExactInputs(mapped);
    } else if (parsedPreview.split_type === "PERCENTAGE" && parsedPreview.percentage_splits) {
      const mapped = {};
      for (const [uid, pct] of Object.entries(parsedPreview.percentage_splits)) {
        mapped[uid] = String(pct);
      }
      setPercentInputs(mapped);
    }

    setParsedPreview(null);
    setInputMode("MANUAL");
  }

  // --- Manual Form Calculations ---
  const parsedRupees = parseFloat(amountRupees);
  const totalPaise = !isNaN(parsedRupees) && parsedRupees > 0 ? Math.round(parsedRupees * 100) : 0;

  function getEqualPreview() {
    if (totalPaise <= 0 || selectedIds.length === 0) return [];
    const base = Math.floor(totalPaise / selectedIds.length);
    const rem = totalPaise % selectedIds.length;
    return selectedIds.map((uid, idx) => ({
      userId: uid,
      name: getMemberName(uid),
      paise: base + (idx < rem ? 1 : 0),
      absorbedExtra: idx < rem,
    }));
  }

  const exactSumPaise = members.reduce((sum, m) => {
    const val = parseFloat(exactInputs[m.id] || "0");
    return sum + (!isNaN(val) && val > 0 ? Math.round(val * 100) : 0);
  }, 0);

  const percentSum = members.reduce((sum, m) => {
    const val = parseFloat(percentInputs[m.id] || "0");
    return sum + (!isNaN(val) && val > 0 ? val : 0);
  }, 0);

  async function handleSaveExpense(e) {
    e.preventDefault();
    setError("");

    if (!description.trim()) {
      setError("Please enter a description.");
      return;
    }
    if (totalPaise <= 0) {
      setError("Amount must be greater than ₹0.");
      return;
    }

    const payload = {
      description: description.trim(),
      paid_by: paidBy,
      total_amount_paise: totalPaise,
      split_type: splitType,
    };

    if (splitType === "EQUAL") {
      if (selectedIds.length === 0) {
        setError("Select at least one participant.");
        return;
      }
      payload.participant_ids = selectedIds;
    } else if (splitType === "EXACT") {
      const exactSplits = {};
      for (const m of members) {
        const val = parseFloat(exactInputs[m.id] || "0");
        const paise = !isNaN(val) && val > 0 ? Math.round(val * 100) : 0;
        if (paise > 0) exactSplits[m.id] = paise;
      }
      payload.exact_splits = exactSplits;
    } else if (splitType === "PERCENTAGE") {
      const pctSplits = {};
      for (const m of members) {
        const val = parseFloat(percentInputs[m.id] || "0");
        if (!isNaN(val) && val > 0) pctSplits[m.id] = val;
      }
      payload.percentage_splits = pctSplits;
    }

    setSubmitting(true);
    try {
      const isEditing = Boolean(editingExpenseId);
      const url = isEditing
        ? `${API_URL}/groups/${groupId}/expenses/${editingExpenseId}`
        : `${API_URL}/groups/${groupId}/expenses`;

      const res = await fetch(url, {
        method: isEditing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Could not save expense");

      if (isEditing) {
        setExpenses((prev) => prev.map((e) => (e.id === editingExpenseId ? data : e)));
      } else {
        setExpenses((prev) => [data, ...prev]);
      }

      if (onDataChange) onDataChange();
      handleCancelEdit(); // clears every field, including payer and split type
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const exampleName =
    members.find((m) => m.id !== currentUser.user_id)?.name.split(" ")[0] || "Rohan";
  const equalPreview = getEqualPreview();
  const hasRemainder = totalPaise > 0 && selectedIds.length > 0 && totalPaise % selectedIds.length !== 0;

  return (
    <div className="space-y-6">
      {/* --- Unified Record / Edit Expense Card --- */}
      <div className="bg-[#1C1815] border border-[#2E2721] rounded-2xl p-6">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-serif text-[#F7F1E8]">
              {editingExpenseId ? "Edit Expense" : "Record Expense"}
            </h2>
            {editingExpenseId && (
              <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-[#C9A96E]/15 text-[#DEC087] border border-[#C9A96E]/35">
                Editing
              </span>
            )}
          </div>

          <div className="inline-flex rounded-lg bg-[#14110F] p-0.5 border border-[#2E2721]">
            <button
              type="button"
              onClick={() => setInputMode("MANUAL")}
              className={`px-3 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                inputMode === "MANUAL"
                  ? "bg-[#C9A96E] text-[#14110F]"
                  : "text-[#9E9386] hover:text-[#F3ECE1]"
              }`}
            >
              Manual
            </button>
            <button
              type="button"
              onClick={() => {
                if (editingExpenseId) handleCancelEdit();
                setInputMode("QUICK");
              }}
              className={`px-3 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                inputMode === "QUICK"
                  ? "bg-[#C9A96E] text-[#14110F]"
                  : "text-[#9E9386] hover:text-[#F3ECE1]"
              }`}
            >
              Quick-Add
            </button>
          </div>
        </div>

        {/* TAB 1: Quick-Add */}
        {inputMode === "QUICK" && (
          <div>
            <p className="text-xs text-[#9E9386] mb-3">
              Describe an expense naturally — e.g.{" "}
              <span className="text-[#D4C9BC] italic">
                "I paid 540 for dinner, split with {exampleName}, {exampleName} had extra 60"
              </span>
            </p>

            <form onSubmit={handleQuickParse} className="flex gap-2">
              <input
                type="text"
                placeholder="Paid 600 for cab split with..."
                value={quickText}
                onChange={(e) => setQuickText(e.target.value)}
                className="flex-1 px-3.5 py-2 rounded-lg bg-[#14110F] border border-[#322B24] text-sm text-[#F3ECE1] placeholder:text-[#6B6157] focus:outline-none focus:border-[#C9A96E]"
              />
              <button
                type="submit"
                disabled={parsing}
                className="px-4 py-2 rounded-lg bg-[#C9A96E] hover:bg-[#D7BA82] disabled:opacity-50 text-[#14110F] text-sm font-semibold transition cursor-pointer"
              >
                {parsing ? "..." : "Parse"}
              </button>
            </form>

            {parseError && (
              <p className="mt-3 text-xs text-[#E59898]">{parseError}</p>
            )}

            {parsedPreview && (
              <div className="mt-4 p-4 rounded-xl bg-[#14110F] border border-[#C9A96E]/40 space-y-3">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[#F7F1E8] text-sm">
                        {parsedPreview.description}
                      </span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-[#C9A96E]/15 text-[#DEC087]">
                        {parsedPreview.split_type}
                      </span>
                    </div>
                    <p className="text-xs text-[#9E9386] mt-0.5">
                      Paid by{" "}
                      <span className="text-[#E5DDD2] font-medium">
                        {getMemberName(parsedPreview.paid_by)}
                      </span>
                    </p>
                  </div>
                  <span className="text-base font-semibold text-[#DEC087] font-mono tabular-nums">
                    {formatRupees(parsedPreview.total_amount_paise)}
                  </span>
                </div>

                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#B5A99B] pt-2 border-t border-[#2A241E]">
                  {parsedPreview.preview_splits.map((s) => (
                    <span key={s.user_id}>
                      {getMemberName(s.user_id)}:{" "}
                      <span className="font-mono font-medium text-[#F3ECE1]">
                        {formatRupees(s.owed_amount_paise)}
                      </span>
                    </span>
                  ))}
                </div>

                {parsedPreview.notes && parsedPreview.notes.length > 0 && (
                  <p className="text-[11px] text-[#8A7F73]">
                    {parsedPreview.notes.join(" ")}
                  </p>
                )}

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleConfirmQuickAdd}
                    disabled={confirmingQuick}
                    className="flex-1 py-2 rounded-lg bg-[#C9A96E] hover:bg-[#D7BA82] disabled:opacity-50 text-[#14110F] text-xs font-semibold transition cursor-pointer"
                  >
                    {confirmingQuick ? "Saving..." : "Confirm & Save"}
                  </button>
                  <button
                    type="button"
                    onClick={handleLoadIntoForm}
                    className="px-3 py-2 rounded-lg border border-[#322B24] bg-[#1C1815] hover:border-[#C9A96E]/40 text-[#D4C9BC] text-xs font-medium transition cursor-pointer"
                  >
                    Edit in Form
                  </button>
                  <button
                    type="button"
                    onClick={() => setParsedPreview(null)}
                    className="px-3 py-2 rounded-lg text-[#8A7F73] hover:text-[#F3ECE1] text-xs transition cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: Manual Expense Form */}
        {inputMode === "MANUAL" && (
          <div>
            {error && (
              <div className="mb-4 p-3 rounded-lg bg-[#D47A7A]/10 border border-[#D47A7A]/30 text-[#E59898] text-xs">
                {error}
              </div>
            )}

            <form onSubmit={handleSaveExpense} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  placeholder="Description (e.g., Dinner, Cab)"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  required
                  className="sm:col-span-2 px-3.5 py-2 rounded-lg bg-[#14110F] border border-[#322B24] text-sm text-[#F3ECE1] placeholder:text-[#6B6157] focus:outline-none focus:border-[#C9A96E]"
                />
                <div className="relative">
                  <span className="absolute left-3 top-2 text-[#8A7F73] text-sm">₹</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    placeholder="0.00"
                    value={amountRupees}
                    onChange={(e) => setAmountRupees(e.target.value)}
                    required
                    className="w-full pl-7 pr-3 py-2 rounded-lg bg-[#14110F] border border-[#322B24] text-sm text-[#F3ECE1] font-mono tabular-nums placeholder:text-[#6B6157] focus:outline-none focus:border-[#C9A96E]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-[#9E9386]">Paid by</span>
                  <select
                    value={paidBy}
                    onChange={(e) => setPaidBy(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#14110F] border border-[#322B24] text-[#F3ECE1] text-xs font-medium focus:outline-none focus:border-[#C9A96E]"
                  >
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} {m.id === currentUser.user_id ? "(You)" : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="inline-flex rounded-lg bg-[#14110F] p-0.5 border border-[#2E2721]">
                  {["EQUAL", "EXACT", "PERCENTAGE"].map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => {
                        setSplitType(type);
                        setError("");
                      }}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                        splitType === type
                          ? "bg-[#C9A96E] text-[#14110F]"
                          : "text-[#9E9386] hover:text-[#F3ECE1]"
                      }`}
                    >
                      {type === "EQUAL" ? "Equal" : type === "EXACT" ? "Exact" : "%"}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#14110F] border border-[#2A241E]">
                {splitType === "EQUAL" && (
                  <div>
                    <div className="flex flex-wrap gap-2">
                      {members.map((m) => {
                        const checked = selectedIds.includes(m.id);
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => toggleParticipant(m.id)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition cursor-pointer ${
                              checked
                                ? "bg-[#C9A96E]/15 border-[#C9A96E]/55 text-[#F3ECE1]"
                                : "bg-transparent border-[#2E2721] text-[#6B6157]"
                            }`}
                          >
                            {checked ? "✓ " : ""}
                            {m.name}
                          </button>
                        );
                      })}
                    </div>

                    {equalPreview.length > 0 && (
                      <div className="mt-3 pt-2.5 border-t border-[#2A241E] text-xs text-[#9E9386] flex flex-wrap gap-x-3 gap-y-1">
                        {equalPreview.map((item) => (
                          <span key={item.userId}>
                            {item.name}:{" "}
                            <span className="text-[#F3ECE1] font-mono tabular-nums">
                              {formatRupees(item.paise)}
                            </span>
                            {hasRemainder && item.absorbedExtra && (
                              <span className="text-[#DEC087] ml-1">(+₹0.01)</span>
                            )}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {splitType === "EXACT" && (
                  <div className="space-y-2">
                    {members.map((m) => (
                      <div key={m.id} className="flex items-center justify-between gap-3">
                        <span className="text-xs font-medium text-[#D4C9BC]">{m.name}</span>
                        <div className="relative w-28">
                          <span className="absolute left-2.5 top-1.5 text-[#7A7065] text-xs">₹</span>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="0.00"
                            value={exactInputs[m.id] || ""}
                            onChange={(e) =>
                              setExactInputs((prev) => ({ ...prev, [m.id]: e.target.value }))
                            }
                            className="w-full pl-6 pr-2.5 py-1 rounded-lg bg-[#1C1815] border border-[#322B24] text-xs text-right font-mono tabular-nums text-[#F3ECE1] focus:outline-none focus:border-[#C9A96E]"
                          />
                        </div>
                      </div>
                    ))}
                    <div className="pt-2 border-t border-[#2A241E] flex justify-between text-xs">
                      <span className="text-[#8A7F73]">Allocated: {formatRupees(exactSumPaise)}</span>
                      <span
                        className={
                          totalPaise > 0 && exactSumPaise === totalPaise
                            ? "text-[#8DC4AC] font-medium"
                            : "text-[#DEC087]"
                        }
                      >
                        Left: {formatRupees(totalPaise - exactSumPaise)}
                      </span>
                    </div>
                  </div>
                )}

                {splitType === "PERCENTAGE" && (
                  <div className="space-y-2">
                    {members.map((m) => (
                      <div key={m.id} className="flex items-center justify-between gap-3">
                        <span className="text-xs font-medium text-[#D4C9BC]">{m.name}</span>
                        <div className="relative w-24">
                          <input
                            type="number"
                            step="any"
                            min="0"
                            max="100"
                            placeholder="0"
                            value={percentInputs[m.id] || ""}
                            onChange={(e) =>
                              setPercentInputs((prev) => ({ ...prev, [m.id]: e.target.value }))
                            }
                            className="w-full pl-2.5 pr-6 py-1 rounded-lg bg-[#1C1815] border border-[#322B24] text-xs text-right font-mono tabular-nums text-[#F3ECE1] focus:outline-none focus:border-[#C9A96E]"
                          />
                          <span className="absolute right-2.5 top-1.5 text-[#7A7065] text-xs">%</span>
                        </div>
                      </div>
                    ))}
                    <div className="pt-2 border-t border-[#2A241E] flex justify-between text-xs">
                      <span className="text-[#8A7F73]">Total</span>
                      <span
                        className={
                          Math.abs(percentSum - 100) <= 0.01
                            ? "text-[#8DC4AC] font-medium"
                            : "text-[#DEC087]"
                        }
                      >
                        {percentSum.toFixed(1)}% / 100%
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2.5 rounded-lg bg-[#C9A96E] hover:bg-[#D7BA82] disabled:opacity-50 text-[#14110F] font-semibold text-sm tracking-wide transition cursor-pointer"
                >
                  {submitting
                    ? "Saving..."
                    : editingExpenseId
                    ? "Update Expense"
                    : "Add Expense"}
                </button>
                {editingExpenseId && (
                  <button
                    type="button"
                    onClick={handleCancelEdit}
                    className="px-4 py-2.5 rounded-lg border border-[#322B24] bg-[#14110F] hover:border-[#C9A96E]/40 text-[#D4C9BC] text-xs font-medium transition cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>
          </div>
        )}
      </div>

      {/* --- Ledger History --- */}
      <div>
        <div className="flex items-center justify-between mb-3 px-1">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#8A7F73]">
            Ledger History
          </h2>
          <span className="text-xs text-[#6B6157]">{expenses.length} entries</span>
        </div>

        {loadingExpenses ? (
          <p className="text-sm text-[#8A7F73] px-1">Loading entries...</p>
        ) : expenses.length === 0 ? (
          <div className="p-8 rounded-2xl bg-[#1C1815] border border-dashed border-[#322B24] text-center text-[#8A7F73] text-sm">
            No expenses recorded yet.
          </div>
        ) : (
          <div className="space-y-2.5">
            {expenses.map((exp) => {
              const payerColor = getMemberColor(exp.paid_by);
              const isBeingEdited = editingExpenseId === exp.id;
              return (
                <div
                  key={exp.id}
                  className={`p-4 rounded-xl border transition ${
                    exp.is_settlement
                      ? "bg-[#76B59C]/8 border-[#76B59C]/30"
                      : isBeingEdited
                      ? "bg-[#1C1815] border-[#C9A96E]/60"
                      : "bg-[#1C1815] border-[#2E2721]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-medium text-[#F7F1E8] text-sm">
                          {exp.description}
                        </h3>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                            exp.is_settlement
                              ? "bg-[#76B59C]/15 text-[#96CFB8]"
                              : "bg-[#2A241E] text-[#9E9386]"
                          }`}
                        >
                          {exp.is_settlement ? "SETTLEMENT" : exp.split_type}
                        </span>
                      </div>
                      <p className="text-xs text-[#8A7F73] mt-1 flex items-center gap-1.5">
                        <span>Paid by</span>
                        <span className={`w-1.5 h-1.5 rounded-full ${payerColor.dot}`} />
                        <span className="text-[#D4C9BC] font-medium">
                          {getMemberName(exp.paid_by)}
                        </span>
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold text-[#DEC087] font-mono tabular-nums mr-1">
                        {formatRupees(exp.total_amount_paise)}
                      </span>
                      {!exp.is_settlement && (
                        <button
                          type="button"
                          onClick={() => handleStartEdit(exp)}
                          title="Edit entry"
                          className="w-6 h-6 rounded-md text-xs text-[#7A7065] hover:text-[#DEC087] hover:bg-[#C9A96E]/15 transition flex items-center justify-center cursor-pointer"
                        >
                          ✎
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDeleteExpense(exp.id)}
                        disabled={deletingId === exp.id}
                        title="Delete entry"
                        className="w-6 h-6 rounded-md text-xs text-[#7A7065] hover:text-[#DF8989] hover:bg-[#D47A7A]/15 disabled:opacity-40 transition flex items-center justify-center cursor-pointer"
                      >
                        {deletingId === exp.id ? "…" : "✕"}
                      </button>
                    </div>
                  </div>

                  {exp.splits && exp.splits.length > 0 && (
                    <div className="mt-2.5 pt-2 border-t border-[#2A241E] flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#8A7F73]">
                      {exp.splits.map((s) => (
                        <span key={s.user_id}>
                          {getMemberName(s.user_id)}:{" "}
                          <span className="text-[#D4C9BC] font-mono tabular-nums">
                            {formatRupees(s.owed_amount_paise)}
                          </span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
import { useMemo, useState } from "react";
import { X } from "lucide-react";
import { apiRequest } from "../api/client";
import {
  bpsToInputString,
  deriveBpsFromSplits,
  formatPaise,
  getAmountValidationError,
  paiseToInputString,
  parseRupeesToPaise,
  previewSplits,
  splitEvenBps,
} from "../utils/money";

const SPLIT_TYPES = [
  { key: "equal", label: "Equal" },
  { key: "exact", label: "Exact" },
  { key: "percentage", label: "Percentage" },
];

function getTodayDateString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function isoToDateString(isoValue) {
  if (!isoValue) {
    return getTodayDateString();
  }
  const d = new Date(isoValue);
  if (Number.isNaN(d.getTime())) {
    return getTodayDateString();
  }
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export default function ExpenseModal({
  groupId,
  members,
  currentUserId,
  expense = null,
  isDuplicate = false,
  onClose,
  onSaved,
}) {
  const isEdit = Boolean(expense) && !isDuplicate;
  const duplicatedFromPercentage =
    isDuplicate && expense?.split_type === "percentage";

  const initialSplitMap = useMemo(() => {
    const map = {};
    if (expense?.splits) {
      expense.splits.forEach((s) => {
        map[s.user_id] = s.owed_paise;
      });
    }
    return map;
  }, [expense]);

  const initialSplitType = duplicatedFromPercentage
    ? "exact"
    : expense?.split_type || "equal";

  const [description, setDescription] = useState(expense?.description || "");
  const [amountInput, setAmountInput] = useState(
    expense ? paiseToInputString(expense.amount_paise) : ""
  );
  const [dateInput, setDateInput] = useState(
    isEdit ? isoToDateString(expense.expense_date) : getTodayDateString()
  );

  const payerIsCurrentMember = members.some(
    (m) => m.id === (expense?.paid_by_user_id ?? currentUserId)
  );
  const fallbackPayerId = members.some((m) => m.id === currentUserId)
    ? currentUserId
    : members[0]?.id || "";
  const defaultPayerId =
    expense && (payerIsCurrentMember || isEdit)
      ? expense.paid_by_user_id
      : fallbackPayerId;

  const [paidById, setPaidById] = useState(defaultPayerId);
  const [splitType, setSplitType] = useState(initialSplitType);

  const [rows, setRows] = useState(() => {
    const memberIds = members.map((m) => m.id);
    const evenPct = splitEvenBps(memberIds);
    const editPct =
      !duplicatedFromPercentage && expense?.split_type === "percentage"
        ? deriveBpsFromSplits(expense.amount_paise, expense.splits)
        : evenPct;

    return members.map((member) => ({
      user_id: member.id,
      name: member.name,
      included: expense ? Boolean(initialSplitMap[member.id]) : true,
      amountInput:
        initialSplitType === "exact"
          ? initialSplitMap[member.id]
            ? paiseToInputString(initialSplitMap[member.id])
            : "0.00"
          : "",
      percentageInput:
        initialSplitType === "percentage"
          ? editPct[member.id] || "0"
          : evenPct[member.id] || "",
    }));
  });

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const amountError = getAmountValidationError(amountInput);
  const totalPaise = parseRupeesToPaise(amountInput);
  const preview = useMemo(
    () => previewSplits(totalPaise, splitType, rows),
    [totalPaise, splitType, rows]
  );

  const descriptionValid = description.trim().length > 0;
  const canSubmit =
    descriptionValid &&
    totalPaise !== null &&
    Boolean(dateInput) &&
    Boolean(paidById) &&
    preview.valid &&
    !submitting;

  function updateRow(userId, patch) {
    setRows((prev) =>
      prev.map((row) => (row.user_id === userId ? { ...row, ...patch } : row))
    );
  }

  function handleSplitEvenly() {
    const even = splitEvenBps(rows.map((r) => r.user_id));
    setRows((prev) =>
      prev.map((row) => ({
        ...row,
        percentageInput: even[row.user_id] || "0",
      }))
    );
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    if (!descriptionValid) {
      setError("Enter a description.");
      return;
    }
    if (totalPaise === null) {
      setError(
        amountError || "Enter a valid positive amount (up to 2 decimal places)."
      );
      return;
    }
    if (!preview.valid) {
      setError(preview.error || "Check your split breakdown.");
      return;
    }

    let participants;
    if (splitType === "equal") {
      participants = rows
        .filter((r) => r.included)
        .map((r) => ({ user_id: r.user_id }));
    } else if (splitType === "exact") {
      participants = rows.map((r) => ({
        user_id: r.user_id,
        amount_paise:
          parseRupeesToPaise(r.amountInput || "0", { allowZero: true }) ?? 0,
      }));
    } else {
      participants = rows.map((r) => ({
        user_id: r.user_id,
        percentage: String(r.percentageInput || "0").trim() || "0",
      }));
    }

    const payload = {
      paid_by_user_id: Number(paidById),
      description: description.trim(),
      amount_paise: totalPaise,
      split_type: splitType,
      expense_date: `${dateInput}T12:00:00Z`,
      participants,
    };

    setSubmitting(true);
    try {
      const path = isEdit
        ? `/groups/${groupId}/expenses/${expense.id}`
        : `/groups/${groupId}/expenses`;
      const saved = await apiRequest(path, {
        method: isEdit ? "PATCH" : "POST",
        body: JSON.stringify(payload),
      });
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const payerOptions = [...members];
  if (isEdit && !payerIsCurrentMember && expense?.paid_by) {
    payerOptions.unshift({
      id: expense.paid_by.id,
      name: `${expense.paid_by.name} (Former)`,
      former: true,
    });
  }

  const modalTitle = isEdit
    ? "Edit expense"
    : isDuplicate
      ? "Duplicate expense"
      : "Add expense";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4 py-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="expense-modal-title"
    >
      <div className="w-full max-w-lg bg-white rounded-xl border border-slate-200 shadow-lg p-6 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h2
            id="expense-modal-title"
            className="text-lg font-semibold text-slate-900"
          >
            {modalTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {duplicatedFromPercentage && (
          <div className="mb-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
            Percentage shares copied as exact rupee amounts.
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="expense-description"
              className="block text-sm font-medium text-slate-700 mb-1"
            >
              Description
            </label>
            <input
              id="expense-description"
              type="text"
              required
              maxLength={200}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Bhawan mess lunch"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="expense-amount"
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                Amount (₹)
              </label>
              <input
                id="expense-amount"
                type="text"
                inputMode="decimal"
                required
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
              />
              {amountError && (
                <p className="text-xs text-rose-600 mt-1">{amountError}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="expense-date"
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                Date
              </label>
              <input
                id="expense-date"
                type="date"
                required
                value={dateInput}
                onChange={(e) => setDateInput(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="expense-payer"
              className="block text-sm font-medium text-slate-700 mb-1"
            >
              Paid by
            </label>
            <select
              id="expense-payer"
              value={paidById}
              onChange={(e) => setPaidById(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
            >
              {payerOptions.map((member) => (
                <option
                  key={member.id}
                  value={member.id}
                  disabled={Boolean(member.former)}
                >
                  {member.name}
                  {member.id === currentUserId ? " (You)" : ""}
                </option>
              ))}
            </select>
          </div>

          {/* Split Type Segmented Control */}
          <div>
            <span className="block text-sm font-medium text-slate-700 mb-1.5">
              Split method
            </span>
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
              {SPLIT_TYPES.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setSplitType(item.key)}
                  className={`rounded-md py-1.5 text-sm font-medium transition cursor-pointer ${
                    splitType === item.key
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Participant Breakdown */}
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Participants
              </span>

              {splitType === "percentage" && (
                <button
                  type="button"
                  onClick={handleSplitEvenly}
                  className="text-xs font-medium text-emerald-600 hover:text-emerald-700 cursor-pointer"
                >
                  Split evenly
                </button>
              )}
            </div>

            <div className="space-y-2">
              {rows.map((row) => {
                const sharePaise = preview.sharesByUserId[row.user_id] ?? 0;

                if (splitType === "equal") {
                  return (
                    <label
                      key={row.user_id}
                      className="flex items-center justify-between gap-3 rounded-lg bg-white border border-slate-200 px-3 py-2 cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={row.included}
                          onChange={(e) =>
                            updateRow(row.user_id, {
                              included: e.target.checked,
                            })
                          }
                          className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                        />
                        <span className="text-sm font-medium text-slate-800 truncate">
                          {row.name}
                        </span>
                      </span>
                      <span className="text-sm font-medium tabular-nums text-slate-700 shrink-0">
                        {row.included && totalPaise !== null
                          ? formatPaise(sharePaise)
                          : "—"}
                      </span>
                    </label>
                  );
                }

                if (splitType === "exact") {
                  return (
                    <div
                      key={row.user_id}
                      className="flex items-center justify-between gap-3 rounded-lg bg-white border border-slate-200 px-3 py-2"
                    >
                      <span className="text-sm font-medium text-slate-800 truncate">
                        {row.name}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-xs text-slate-400">₹</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={row.amountInput}
                          onChange={(e) =>
                            updateRow(row.user_id, {
                              amountInput: e.target.value,
                            })
                          }
                          placeholder="0.00"
                          aria-label={`Exact amount for ${row.name}`}
                          className="w-24 rounded-md border border-slate-300 px-2.5 py-1 text-sm text-right tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                        />
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={row.user_id}
                    className="flex items-center justify-between gap-3 rounded-lg bg-white border border-slate-200 px-3 py-2"
                  >
                    <span className="text-sm font-medium text-slate-800 truncate">
                      {row.name}
                    </span>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-xs text-slate-500 tabular-nums w-20 text-right">
                        {totalPaise !== null && preview.totalBps === 10000
                          ? formatPaise(sharePaise)
                          : "—"}
                      </span>
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={row.percentageInput}
                          onChange={(e) =>
                            updateRow(row.user_id, {
                              percentageInput: e.target.value,
                            })
                          }
                          placeholder="0"
                          aria-label={`Percentage for ${row.name}`}
                          className="w-18 rounded-md border border-slate-300 px-2 py-1 text-sm text-right tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                        />
                        <span className="text-xs text-slate-500">%</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {preview.error && (
              <p className="text-xs text-rose-600">{preview.error}</p>
            )}

            {splitType === "exact" && !preview.error && totalPaise !== null && (
              <p
                className={`text-xs font-medium tabular-nums ${
                  preview.deltaPaise === 0
                    ? "text-emerald-700"
                    : "text-rose-600"
                }`}
              >
                {preview.deltaPaise === 0
                  ? "Matches total"
                  : preview.deltaPaise > 0
                    ? `${formatPaise(preview.deltaPaise)} left to assign`
                    : `Over by ${formatPaise(Math.abs(preview.deltaPaise))}`}
              </p>
            )}

            {splitType === "percentage" && !preview.error && (
              <p
                className={`text-xs font-medium tabular-nums ${
                  preview.totalBps === 10000
                    ? "text-emerald-700"
                    : "text-rose-600"
                }`}
              >
                {bpsToInputString(preview.totalBps)}% / 100%
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-4 py-2 text-sm font-medium text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed px-4 py-2 text-sm font-medium text-white cursor-pointer"
            >
              {submitting
                ? "Saving..."
                : isEdit
                  ? "Save changes"
                  : "Add expense"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

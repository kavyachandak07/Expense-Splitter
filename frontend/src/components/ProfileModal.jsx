import { useState } from "react";
import { X } from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { validateUpiId } from "../utils/validation";

export default function ProfileModal({ onClose }) {
  const { user, setUser } = useAuth();
  const [name, setName] = useState(user?.name || "");
  const [upiId, setUpiId] = useState(user?.upi_id || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSavedMsg("");

    if (!name.trim()) {
      setError("Name cannot be blank.");
      return;
    }

    const upiCheck = validateUpiId(upiId);
    if (!upiCheck.valid) {
      setError(upiCheck.error);
      return;
    }

    setSaving(true);
    try {
      const updated = await apiRequest("/auth/me", {
        method: "PATCH",
        body: JSON.stringify({
          name: name.trim(),
          upi_id: upiCheck.value,
        }),
      });
      setUser(updated);
      setSavedMsg("Profile updated.");
      setTimeout(onClose, 500);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
    >
      <div className="w-full max-w-md bg-white rounded-xl border border-slate-200 shadow-lg p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2
              id="profile-modal-title"
              className="text-lg font-semibold text-slate-900"
            >
              Profile &amp; UPI ID
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {error}
          </div>
        )}
        {savedMsg && (
          <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
            {savedMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="profile-name"
              className="block text-sm font-medium text-slate-700 mb-1"
            >
              Name
            </label>
            <input
              id="profile-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
            />
          </div>

          <div>
            <label
              htmlFor="profile-upi"
              className="block text-sm font-medium text-slate-700 mb-1"
            >
              UPI ID <span className="text-slate-400 font-normal">(optional)</span>
            </label>
            <input
              id="profile-upi"
              type="text"
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="name@oksbi"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
            />
            <p className="text-xs text-slate-500 mt-1">
              Used in Week 3 for one-tap UPI settlement links.
            </p>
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
              disabled={saving}
              className="rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 px-4 py-2 text-sm font-medium text-white cursor-pointer"
            >
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

import { useState, type FormEvent } from "react";
import { Link } from "react-router";

import { setMyUpiId } from "../api/auth";
import { ApiError, errorText } from "../api/client";
import { useAuth, useCurrentUser } from "../auth/authContext";
import { Button, Card, ErrorMessage, TextField } from "../components/ui";

/** /account: who I am, and the UPI ID that friends can pay me on. */
export function AccountPage() {
  const me = useCurrentUser();
  const { updateUser } = useAuth();
  const [upiId, setUpiId] = useState(me.upi_id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaved(false);
    setSaving(true);
    try {
      const updated = await setMyUpiId(upiId.trim() || null); // an empty box removes it
      updateUser(updated);
      setUpiId(updated.upi_id ?? ""); // the server tidies it: no capitals, no spaces around it
      setSaved(true);
    } catch (caught) {
      setError(upiIdError(caught));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <Link to="/" className="inline-block py-3 text-sm font-medium text-teal-700 hover:underline">
          ← All groups
        </Link>
        <h1 className="text-2xl font-semibold">Your account</h1>
        <p className="break-words text-slate-600">
          {me.name} · {me.email}
        </p>
      </div>
      <Card>
        <form onSubmit={handleSubmit} noValidate className="space-y-3">
          <TextField
            label="UPI ID"
            placeholder="name@okaxis"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={100}
            value={upiId}
            onChange={(e) => {
              setUpiId(e.target.value);
              setSaved(false);
            }}
          />
          <p className="text-sm text-slate-600">
            Friends can then pay you with a link or a QR code. Everyone in your groups can see it. Leave it
            empty to remove it. Never type your UPI PIN here.
          </p>
          {error && <ErrorMessage>{error}</ErrorMessage>}
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </Button>
            {saved && (
              <p role="status" className="text-sm text-teal-800">
                Saved
              </p>
            )}
          </div>
        </form>
      </Card>
    </div>
  );
}

/** The server explains a wrong UPI ID with the pattern it didn't match, which helps nobody. */
function upiIdError(caught: unknown): string {
  if (caught instanceof ApiError && caught.status === 422) {
    return "That doesn't look like a UPI ID. It should be like name@okaxis";
  }
  return errorText(caught);
}

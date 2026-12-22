/** The form that records a payment, either one from the Settle-Up plan or any other. */

import { useState, type FormEvent } from "react";

import { errorText } from "../api/client";
import type { SettlementInput, User } from "../api/types";
import { useCurrentUser } from "../auth/authContext";
import { Button, ErrorMessage, SelectField, TextField } from "../components/ui";
import { capitalised, makeNameOf } from "./names";
import { checkPayment, type PaymentDraft } from "./paymentDraft";

interface PaymentFormProps {
  members: User[];
  start: PaymentDraft;
  /** Sends the request. If it throws, the form stays open and shows the reason. */
  save: (input: SettlementInput) => Promise<void>;
  onCancel: () => void;
}

export function PaymentForm({ members, start, save, onCancel }: PaymentFormProps) {
  const me = useCurrentUser();
  const [draft, setDraft] = useState(start);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = checkPayment(draft, me.id);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await save(result.input); // on success the parent closes this form
    } catch (caught) {
      setError(errorText(caught));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate aria-label="Record a payment" className="space-y-3">
      <p className="text-sm text-slate-600">
        Pay by UPI or cash first, then write it down here. HostelSplit doesn't move any money.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <PersonField
          label="Who paid"
          members={members}
          value={draft.fromId}
          onChange={(fromId) => setDraft({ ...draft, fromId })}
        />
        <PersonField
          label="Who was paid"
          members={members}
          value={draft.toId}
          onChange={(toId) => setDraft({ ...draft, toId })}
        />
      </div>
      <TextField
        label="Amount paid (₹)"
        inputMode="decimal"
        placeholder="0.00"
        value={draft.amount}
        onChange={(e) => setDraft({ ...draft, amount: e.target.value })}
      />
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex gap-2">
        <Button type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save payment"}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

interface PersonFieldProps {
  label: string;
  members: User[];
  value: number | null;
  onChange: (userId: number | null) => void;
}

function PersonField({ label, members, value, onChange }: PersonFieldProps) {
  const me = useCurrentUser();
  const nameOf = makeNameOf(members, me.id);
  return (
    <SelectField
      label={label}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
    >
      <option value="">Choose…</option>
      {members.map((member) => (
        <option key={member.id} value={member.id}>
          {capitalised(nameOf(member.id))}
        </option>
      ))}
    </SelectField>
  );
}

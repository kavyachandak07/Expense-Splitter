/** The form for one expense. Adding and editing use the same form with a different start. */

import { useState, type FormEvent } from "react";

import { errorText } from "../api/client";
import type { ExpenseInput, SplitType, User } from "../api/types";
import { useCurrentUser } from "../auth/authContext";
import { Button, ErrorMessage, SelectField, TextField } from "../components/ui";
import { checkDraft, splitHint, type ExpenseDraft, type TextByUser } from "./expenseDraft";
import { capitalised, makeNameOf } from "./names";

const SPLIT_TYPES: { type: SplitType; label: string }[] = [
  { type: "equal", label: "Equally" },
  { type: "exact", label: "Exact amounts" },
  { type: "percent", label: "Percentages" },
];

interface ExpenseFormProps {
  title: string;
  members: User[];
  start: ExpenseDraft;
  /** Sends the request. If it throws, the form stays open and shows the reason. */
  save: (input: ExpenseInput) => Promise<void>;
  onCancel: () => void;
}

export function ExpenseForm({ title, members, start, save, onCancel }: ExpenseFormProps) {
  const me = useCurrentUser();
  const nameOf = makeNameOf(members, me.id);
  const [draft, setDraft] = useState(start);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function change(changes: Partial<ExpenseDraft>) {
    setDraft((old) => ({ ...old, ...changes }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = checkDraft(draft);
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
    // noValidate: our own messages are clearer than the browser's, and all appear in one place.
    <form onSubmit={handleSubmit} noValidate aria-label={title} className="space-y-4">
      <h3 className="text-lg font-semibold">{title}</h3>
      <TextField
        label="What was it for?"
        placeholder="Canteen dinner"
        maxLength={200}
        value={draft.description}
        onChange={(e) => change({ description: e.target.value })}
      />
      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="Amount (₹)"
          inputMode="decimal" // a number keypad on phones
          placeholder="0.00"
          value={draft.amount}
          onChange={(e) => change({ amount: e.target.value })}
        />
        <SelectField
          label="Paid by"
          value={draft.paidById}
          onChange={(e) => change({ paidById: Number(e.target.value) })}
        >
          {members.map((member) => (
            <option key={member.id} value={member.id}>
              {capitalised(nameOf(member.id))}
            </option>
          ))}
        </SelectField>
      </div>

      <fieldset>
        <legend className="mb-1 text-sm font-medium text-slate-700">Split</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {SPLIT_TYPES.map(({ type, label }) => (
            <label key={type} className="flex items-center gap-2 py-1">
              <input
                type="radio"
                name="split-type"
                className="accent-teal-700"
                checked={draft.splitType === type}
                onChange={() => change({ splitType: type })}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      {draft.splitType === "equal" && (
        <EqualFields
          members={members}
          nameOf={nameOf}
          sharedBy={draft.sharedBy}
          onChange={(sharedBy) => change({ sharedBy })}
        />
      )}
      {draft.splitType === "exact" && (
        <NumberFields
          legend="Each person's share (₹)"
          members={members}
          nameOf={nameOf}
          texts={draft.exactShares}
          onChange={(exactShares) => change({ exactShares })}
        />
      )}
      {draft.splitType === "percent" && (
        <NumberFields
          legend="Each person's percentage"
          members={members}
          nameOf={nameOf}
          texts={draft.percents}
          onChange={(percents) => change({ percents })}
        />
      )}
      <p className="text-sm text-slate-600">{splitHint(draft)}</p>

      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex gap-2">
        <Button type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

interface EqualFieldsProps {
  members: User[];
  nameOf: (userId: number) => string;
  sharedBy: number[];
  onChange: (sharedBy: number[]) => void;
}

/** A tick box per member: untick whoever skipped dinner. */
function EqualFields({ members, nameOf, sharedBy, onChange }: EqualFieldsProps) {
  function toggle(userId: number) {
    const isTicked = sharedBy.includes(userId);
    onChange(isTicked ? sharedBy.filter((id) => id !== userId) : [...sharedBy, userId]);
  }
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium text-slate-700">Shared by</legend>
      {members.map((member) => (
        <label key={member.id} className="flex items-center gap-2 py-1">
          <input
            type="checkbox"
            className="h-4 w-4 accent-teal-700"
            checked={sharedBy.includes(member.id)}
            onChange={() => toggle(member.id)}
          />
          {capitalised(nameOf(member.id))}
        </label>
      ))}
    </fieldset>
  );
}

interface NumberFieldsProps {
  legend: string;
  members: User[];
  nameOf: (userId: number) => string;
  texts: TextByUser;
  onChange: (texts: TextByUser) => void;
}

/** A number box per member, used for exact amounts and for percentages. */
function NumberFields({ legend, members, nameOf, texts, onChange }: NumberFieldsProps) {
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium text-slate-700">{legend}</legend>
      <div className="grid grid-cols-2 gap-3">
        {members.map((member) => (
          <TextField
            key={member.id}
            label={capitalised(nameOf(member.id))}
            inputMode="decimal"
            placeholder="0"
            value={texts[member.id] ?? ""}
            onChange={(e) => onChange({ ...texts, [member.id]: e.target.value })}
          />
        ))}
      </div>
    </fieldset>
  );
}

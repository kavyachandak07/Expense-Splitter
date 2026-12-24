/** Scan a bill: choose a photo, check what was read, tick who shared what, save. */

import { useState, type ChangeEvent, type FormEvent } from "react";

import { scanBill } from "../api/billScan";
import { errorText } from "../api/client";
import type { ExpenseInput, GroupDetail, User } from "../api/types";
import { useCurrentUser } from "../auth/authContext";
import { Button, ErrorMessage, LoadingMessage, RowButton, SelectField, TextField } from "../components/ui";
import { formatRupees } from "../money";
import {
  addLine,
  billTotal,
  checkBill,
  draftFromScan,
  onlyTheTotal,
  totalWarning,
  type BillDraft,
  type BillLine,
} from "./billDraft";
import type { ExpenseDraft } from "./expenseDraft";
import { capitalised, makeNameOf } from "./names";
import { shrinkPhoto } from "./shrinkPhoto";

interface BillScanProps {
  group: GroupDetail;
  /** Sends the finished expense. If it throws, the form stays open and shows the reason. */
  save: (input: ExpenseInput) => Promise<void>;
  /** Continue in the normal expense form, with only the description and the total filled in. */
  onUseTotal: (start: ExpenseDraft) => void;
  onCancel: () => void;
}

export function BillScan({ group, save, onUseTotal, onCancel }: BillScanProps) {
  const me = useCurrentUser();
  const [bill, setBill] = useState<BillDraft | null>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handlePhoto(event: ChangeEvent<HTMLInputElement>) {
    const photo = event.target.files?.[0];
    if (photo === undefined) return;
    setError(null);
    setReading(true);
    try {
      const scanned = await scanBill(group.id, await shrinkPhoto(photo));
      setBill(draftFromScan(scanned, group.members, me.id));
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setReading(false);
    }
  }

  if (bill !== null) {
    return (
      <BillReview
        bill={bill}
        setBill={setBill}
        members={group.members}
        save={save}
        onUseTotal={() => onUseTotal(onlyTheTotal(bill, group.members, me.id))}
        onCancel={onCancel}
      />
    );
  }
  return (
    <div className="space-y-4">
      <h3 className="text-lg font-semibold">Scan a bill</h3>
      {reading ? (
        <LoadingMessage>Reading the bill. This can take a few seconds…</LoadingMessage>
      ) : (
        <TextField label="Photo of the bill" type="file" accept="image/*" onChange={handlePhoto} />
      )}
      <p className="text-sm text-slate-600">
        The photo is sent to Google&apos;s Gemini to read it, and Google may use it to improve its products. Don&apos;t
        scan anything private. HostelSplit doesn&apos;t keep the photo.
      </p>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <Button type="button" variant="secondary" onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}

interface BillReviewProps {
  bill: BillDraft;
  setBill: (bill: BillDraft) => void;
  members: User[];
  save: (input: ExpenseInput) => Promise<void>;
  onUseTotal: () => void;
  onCancel: () => void;
}

/** What was read, as a form in which everything can be corrected. */
function BillReview({ bill, setBill, members, save, onUseTotal, onCancel }: BillReviewProps) {
  const me = useCurrentUser();
  const nameOf = makeNameOf(members, me.id);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const total = billTotal(bill);
  const warning = totalWarning(bill);
  const result = checkBill(bill); // worked out again on every change, for the shares at the bottom

  function changeLine(id: number, changes: Partial<BillLine>) {
    setBill({ ...bill, lines: bill.lines.map((line) => (line.id === id ? { ...line, ...changes } : line)) });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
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
    <form onSubmit={handleSubmit} noValidate aria-label="Check the bill" className="space-y-4">
      <div>
        <h3 className="text-lg font-semibold">Check the bill</h3>
        <p className="text-sm text-slate-600">
          The scan can be wrong. Compare it with the bill, and untick whoever didn&apos;t share an item.
        </p>
      </div>
      <TextField
        label="What was it for?"
        maxLength={200}
        value={bill.description}
        onChange={(e) => setBill({ ...bill, description: e.target.value })}
      />
      <SelectField
        label="Paid by"
        value={bill.paidById}
        onChange={(e) => setBill({ ...bill, paidById: Number(e.target.value) })}
      >
        {members.map((member) => (
          <option key={member.id} value={member.id}>
            {capitalised(nameOf(member.id))}
          </option>
        ))}
      </SelectField>

      <ul aria-label="Items" className="divide-y divide-slate-200 border-y border-slate-200">
        {bill.lines.map((line, index) => (
          <LineFields
            key={line.id}
            number={index + 1}
            line={line}
            members={members}
            nameOf={nameOf}
            onChange={(changes) => changeLine(line.id, changes)}
            onRemove={() => setBill({ ...bill, lines: bill.lines.filter((old) => old.id !== line.id) })}
          />
        ))}
      </ul>
      <RowButton className="-ml-2" onClick={() => setBill(addLine(bill, members))}>
        Add an item
      </RowButton>

      <TextField
        label="Tax and other charges, minus discounts (₹)"
        value={bill.charges}
        onChange={(e) => setBill({ ...bill, charges: e.target.value })}
      />
      <p className="font-medium">Total: {total === null ? "fill in every price" : formatRupees(total)}</p>
      {warning && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{warning}</p>}

      {result.ok && result.input.split.type === "exact" && (
        <div>
          <h4 className="text-sm font-medium text-slate-700">Each person&apos;s share, with their part of the charges</h4>
          <ul aria-label="Shares" className="mt-1 space-y-1 text-sm">
            {result.input.split.shares.map((share) => (
              <li key={share.user_id} className="flex justify-between gap-3">
                <span className="min-w-0 truncate">{capitalised(nameOf(share.user_id))}</span>
                <span>{formatRupees(share.share_paise)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </Button>
        <Button type="button" variant="secondary" onClick={onUseTotal} disabled={saving}>
          Split only the total
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

interface LineFieldsProps {
  number: number;
  line: BillLine;
  members: User[];
  nameOf: (userId: number) => string;
  onChange: (changes: Partial<BillLine>) => void;
  onRemove: () => void;
}

/** One item: its name, its price, and a tick box for each member. */
function LineFields({ number, line, members, nameOf, onChange, onRemove }: LineFieldsProps) {
  function toggle(userId: number) {
    const isTicked = line.sharedBy.includes(userId);
    onChange({ sharedBy: isTicked ? line.sharedBy.filter((id) => id !== userId) : [...line.sharedBy, userId] });
  }
  return (
    <li className="space-y-2 py-3">
      <div className="grid grid-cols-[1fr_6.5rem] gap-3">
        <TextField label={`Item ${number}`} value={line.name} onChange={(e) => onChange({ name: e.target.value })} />
        <TextField
          label={`Price ${number} (₹)`}
          inputMode="decimal"
          placeholder="?"
          value={line.price}
          onChange={(e) => onChange({ price: e.target.value })}
        />
      </div>
      <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <legend className="sr-only">Who shared item {number}</legend>
        {members.map((member) => (
          <label key={member.id} className="flex items-center gap-2 py-1">
            <input
              type="checkbox"
              className="h-4 w-4 accent-teal-700"
              checked={line.sharedBy.includes(member.id)}
              onChange={() => toggle(member.id)}
            />
            {capitalised(nameOf(member.id))}
          </label>
        ))}
        <RowButton className="ml-auto" aria-label={`Remove item ${number}`} onClick={onRemove}>
          Remove
        </RowButton>
      </fieldset>
    </li>
  );
}

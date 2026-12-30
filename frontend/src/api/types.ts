/**
 * The shapes the backend sends back. Each one mirrors a Pydantic model in backend/app/schemas.py,
 * so if a field is renamed there, it must be renamed here too.
 */

export interface User {
  id: number;
  name: string;
  email: string;
  /** Where UPI payments to this person go, like riya@okaxis. null until they add it. */
  upi_id: string | null;
}

export interface Token {
  access_token: string;
  token_type: string;
}

/** One row in "my groups" (GroupSummary). */
export interface GroupSummary {
  id: number;
  name: string;
  member_count: number;
}

/** One opened group with its members, in the order they joined (GroupDetail). */
export interface GroupDetail {
  id: number;
  name: string;
  created_by_id: number;
  members: User[];
  /** They left, but old expenses still need their names. Missing in replies of an older server. */
  former_members?: User[];
}

export type SplitType = "equal" | "exact" | "percent";

/** One person's part of a saved expense (SplitOut). */
export interface ExpenseShare {
  user_id: number;
  share_paise: number;
  /** Basis points: 2500 is 25%. Only set when the expense was split by percentage. */
  percent_bp: number | null;
}

/** One saved expense (ExpenseOut). People are ids; the group has their names. */
export interface Expense {
  id: number;
  description: string;
  amount_paise: number;
  paid_by_id: number;
  split_type: SplitType;
  splits: ExpenseShare[];
  created_by_id: number;
  created_at: string;
  updated_at: string;
}

/** What the expense form sends, for a new expense and for an edited one (ExpenseInput). */
export interface ExpenseInput {
  description: string;
  amount_paise: number;
  paid_by_id: number;
  split:
    | { type: "equal"; user_ids: number[] }
    | { type: "exact"; shares: { user_id: number; share_paise: number }[] }
    | { type: "percent"; shares: { user_id: number; percent_bp: number }[] };
}

/** One arrow: `from` owes `to`, or should pay `to` (DebtOut). */
export interface Debt {
  from_user_id: number;
  to_user_id: number;
  amount_paise: number;
}

/** Everything the balances part of the page needs (BalancesOut). */
export interface Balances {
  /** Positive: gets money back. Negative: owes money. */
  members: { user_id: number; net_paise: number }[];
  debts: Debt[];
  settle_up: Debt[];
}

/** What the payment form sends (SettlementInput). It has the same three fields as a debt. */
export type SettlementInput = Debt;

/** One recorded payment (SettlementOut). */
export interface Settlement extends Debt {
  id: number;
  created_by_id: number;
  created_at: string;
}

/** Optional parts that are switched on for this server (Features). */
export interface Features {
  bill_scan: boolean;
}

/** What was read from a photo of a bill (BillScanOut). A suggestion, to be checked by a person. */
export interface ScannedBill {
  description: string;
  /** null: the price could not be read. */
  items: { name: string; price_paise: number | null }[];
  /** Taxes and other charges, minus discounts. */
  charges_paise: number;
  /** As printed on the bill. */
  total_paise: number | null;
}

export type ActivityKind =
  | "group_created"
  | "member_added"
  | "member_left"
  | "expense_added"
  | "expense_edited"
  | "expense_deleted"
  | "payment_recorded"
  | "payment_undone";

/** One line of a group's history (ActivityOut). Which fields are filled in depends on the kind. */
export interface Activity {
  id: number;
  kind: ActivityKind;
  /** Who did it. */
  actor_id: number;
  /** Of the expense, as it was then. */
  description: string | null;
  amount_paise: number | null;
  /** Before an edit. */
  old_amount_paise: number | null;
  payer_id: number | null;
  /** Who was paid, or who was added. */
  person_id: number | null;
  created_at: string;
}

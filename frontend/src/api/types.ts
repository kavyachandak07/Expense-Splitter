/**
 * The shapes the backend sends back. Each one mirrors a Pydantic model in backend/app/schemas.py,
 * so if a field is renamed there, it must be renamed here too.
 */

export interface User {
  id: number;
  name: string;
  email: string;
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

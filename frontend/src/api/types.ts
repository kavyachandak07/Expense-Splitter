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

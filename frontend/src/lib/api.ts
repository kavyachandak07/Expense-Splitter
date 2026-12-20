export interface ApiHealthResponse {
  status: string;
  service: string;
  version: string;
  environment: string;
  supabase_configured: boolean;
}

export interface DbHealthResponse {
  status: string;
  database: string;
  dialect: string;
}

export interface ProfileDto {
  id: string;
  email: string;
  full_name: string;
  upi_id: string | null;
  avatar_url: string | null;
  email_verified: boolean;
  created_at: string;
  updated_at: string;
}

export interface DataExportDto {
  exported_at: string;
  currency: string;
  profile: ProfileDto;
  summary: {
    groups_count: number;
    expenses_created_count: number;
    settlements_count: number;
  };
  memberships: Array<Record<string, unknown>>;
  expenses: Array<Record<string, unknown>>;
  settlements: Array<Record<string, unknown>>;
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details: unknown = null) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL as string | undefined;
  return configured?.trim() ? configured.replace(/\/$/, '') : '/api/v1';
}

async function requestJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 55_000);
  const res = await (async () => {
    try {
      return await fetch(`${getApiBaseUrl()}${path}`, {
        ...init,
        headers,
        signal: init.signal ?? controller.signal,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new ApiClientError(
          504,
          'request_timeout',
          'Server took too long to respond. Please try again.'
        );
      }
      throw err;
    } finally {
      window.clearTimeout(timeoutId);
    }
  })();

  if (!res.ok) {
    let code = `http_${res.status}`;
    let message = `Request failed (${res.status})`;
    let details: unknown = null;
    try {
      const payload = (await res.json()) as {
        code?: string;
        message?: string;
        details?: unknown;
      };
      if (payload.code) code = payload.code;
      if (payload.message) message = payload.message;
      details = payload.details ?? null;
    } catch {
      // Ignore non-JSON error body
    }
    throw new ApiClientError(res.status, code, message, details);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}

function authHeaders(accessToken: string): HeadersInit {
  return { Authorization: `Bearer ${accessToken}` };
}

export function fetchApiHealth(): Promise<ApiHealthResponse> {
  return requestJson<ApiHealthResponse>('/health');
}

export function fetchDbHealth(): Promise<DbHealthResponse> {
  return requestJson<DbHealthResponse>('/health/db');
}

export function fetchMyProfile(accessToken: string): Promise<ProfileDto> {
  return requestJson<ProfileDto>('/me', {
    headers: authHeaders(accessToken),
  });
}

export function updateMyProfile(
  accessToken: string,
  payload: { full_name?: string; upi_id?: string | null; avatar_url?: string | null }
): Promise<ProfileDto> {
  return requestJson<ProfileDto>('/me', {
    method: 'PATCH',
    headers: authHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function uploadMyAvatar(accessToken: string, file: File): Promise<ProfileDto> {
  const form = new FormData();
  form.append('file', file);
  return requestJson<ProfileDto>('/me/avatar', {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: form,
  });
}

export function exportMyData(accessToken: string): Promise<DataExportDto> {
  return requestJson<DataExportDto>('/me/export', {
    headers: authHeaders(accessToken),
  });
}

export function deleteMyAccount(
  accessToken: string
): Promise<{ deleted: boolean; anonymized_ledger_history: boolean }> {
  return requestJson<{ deleted: boolean; anonymized_ledger_history: boolean }>('/me', {
    method: 'DELETE',
    headers: authHeaders(accessToken),
  });
}

export type GroupTypeDto = 'room' | 'trip' | 'mess' | 'club' | 'other';
export type MemberRoleDto = 'admin' | 'member';
export type InviteStatusDto = 'active' | 'expired' | 'revoked' | 'archived';
export type FriendDirectionDto = 'accepted' | 'incoming' | 'outgoing';

export interface MemberPreviewDto {
  user_id: string;
  full_name: string;
  avatar_url: string | null;
}

export interface GroupSummaryDto {
  id: string;
  name: string;
  group_type: GroupTypeDto;
  simplify_debts: boolean;
  archived_at: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  my_role: MemberRoleDto;
  my_net_paise: number;
  total_spend_paise: number;
  member_count: number;
  preview_members: MemberPreviewDto[];
}

export interface GroupsOverviewDto {
  groups: GroupSummaryDto[];
  total_net_paise: number;
  you_are_owed_paise: number;
  you_owe_paise: number;
  active_groups_count: number;
  archived_groups_count: number;
}

export interface GroupMemberDto {
  user_id: string;
  email: string;
  full_name: string;
  upi_id: string | null;
  avatar_url: string | null;
  role: MemberRoleDto;
  net_paise: number;
  joined_at: string;
}

export interface InviteDto {
  id: string;
  group_id: string;
  code: string;
  invite_path: string;
  created_by: string;
  expires_at: string;
  revoked_at: string | null;
  status: InviteStatusDto;
  created_at: string;
}

export interface GroupDetailDto {
  id: string;
  name: string;
  group_type: GroupTypeDto;
  simplify_debts: boolean;
  archived_at: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  my_role: MemberRoleDto;
  my_net_paise: number;
  total_spend_paise: number;
  members: GroupMemberDto[];
  invites: InviteDto[];
}

export interface InvitePreviewDto {
  code: string;
  group_id: string;
  group_name: string;
  group_type: GroupTypeDto;
  member_count: number;
  created_by_name: string;
  expires_at: string;
  status: InviteStatusDto;
  is_already_member: boolean;
}

export function fetchGroups(
  accessToken: string,
  includeArchived = false
): Promise<GroupsOverviewDto> {
  const qs = includeArchived ? '?include_archived=true' : '';
  return requestJson<GroupsOverviewDto>(`/groups${qs}`, {
    headers: authHeaders(accessToken),
  });
}

export function createGroup(
  accessToken: string,
  payload: { name: string; group_type: GroupTypeDto; simplify_debts: boolean }
): Promise<GroupDetailDto> {
  return requestJson<GroupDetailDto>('/groups', {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function fetchGroupDetail(
  accessToken: string,
  groupId: string
): Promise<GroupDetailDto> {
  return requestJson<GroupDetailDto>(`/groups/${encodeURIComponent(groupId)}`, {
    headers: authHeaders(accessToken),
  });
}

export function updateGroup(
  accessToken: string,
  groupId: string,
  payload: {
    name?: string;
    group_type?: GroupTypeDto;
    simplify_debts?: boolean;
    archived?: boolean;
  }
): Promise<GroupDetailDto> {
  return requestJson<GroupDetailDto>(`/groups/${encodeURIComponent(groupId)}`, {
    method: 'PATCH',
    headers: authHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function archiveGroup(
  accessToken: string,
  groupId: string
): Promise<GroupDetailDto> {
  return requestJson<GroupDetailDto>(`/groups/${encodeURIComponent(groupId)}/archive`, {
    method: 'POST',
    headers: authHeaders(accessToken),
  });
}

export function unarchiveGroup(
  accessToken: string,
  groupId: string
): Promise<GroupDetailDto> {
  return requestJson<GroupDetailDto>(`/groups/${encodeURIComponent(groupId)}/unarchive`, {
    method: 'POST',
    headers: authHeaders(accessToken),
  });
}

export function leaveGroup(
  accessToken: string,
  groupId: string
): Promise<{ left: boolean; group_id: string }> {
  return requestJson<{ left: boolean; group_id: string }>(
    `/groups/${encodeURIComponent(groupId)}/leave`,
    {
      method: 'POST',
      headers: authHeaders(accessToken),
    }
  );
}

export function addGroupMember(
  accessToken: string,
  groupId: string,
  payload: { email: string; role?: MemberRoleDto }
): Promise<GroupDetailDto> {
  return requestJson<GroupDetailDto>(`/groups/${encodeURIComponent(groupId)}/members`, {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function updateGroupMemberRole(
  accessToken: string,
  groupId: string,
  memberUserId: string,
  role: MemberRoleDto
): Promise<GroupDetailDto> {
  return requestJson<GroupDetailDto>(
    `/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(memberUserId)}`,
    {
      method: 'PATCH',
      headers: authHeaders(accessToken),
      body: JSON.stringify({ role }),
    }
  );
}

export function removeGroupMember(
  accessToken: string,
  groupId: string,
  memberUserId: string
): Promise<GroupDetailDto> {
  return requestJson<GroupDetailDto>(
    `/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(memberUserId)}`,
    {
      method: 'DELETE',
      headers: authHeaders(accessToken),
    }
  );
}

export function createGroupInvite(
  accessToken: string,
  groupId: string,
  expiresInHours = 168
): Promise<InviteDto> {
  return requestJson<InviteDto>(`/groups/${encodeURIComponent(groupId)}/invites`, {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: JSON.stringify({ expires_in_hours: expiresInHours }),
  });
}

export function revokeGroupInvite(
  accessToken: string,
  groupId: string,
  inviteId: string
): Promise<InviteDto> {
  return requestJson<InviteDto>(
    `/groups/${encodeURIComponent(groupId)}/invites/${encodeURIComponent(inviteId)}/revoke`,
    {
      method: 'POST',
      headers: authHeaders(accessToken),
    }
  );
}

export function previewInvite(
  accessToken: string,
  code: string
): Promise<InvitePreviewDto> {
  return requestJson<InvitePreviewDto>(`/invites/${encodeURIComponent(code)}`, {
    headers: authHeaders(accessToken),
  });
}

export function joinInvite(accessToken: string, code: string): Promise<GroupDetailDto> {
  return requestJson<GroupDetailDto>(`/invites/${encodeURIComponent(code)}/join`, {
    method: 'POST',
    headers: authHeaders(accessToken),
  });
}

export interface FriendPeerDto {
  friendship_id: string;
  user_id: string;
  email: string;
  full_name: string;
  upi_id: string | null;
  avatar_url: string | null;
  status: string;
  direction: FriendDirectionDto;
  direct_net_paise: number;
  shared_groups_count: number;
  created_at: string;
}

export interface FriendsOverviewDto {
  friends: FriendPeerDto[];
  incoming_requests: FriendPeerDto[];
  outgoing_requests: FriendPeerDto[];
  direct_net_paise: number;
  direct_owed_to_you_paise: number;
  direct_you_owe_paise: number;
}

export function fetchFriends(accessToken: string): Promise<FriendsOverviewDto> {
  return requestJson<FriendsOverviewDto>('/friends', {
    headers: authHeaders(accessToken),
  });
}

export function sendFriendRequest(
  accessToken: string,
  email: string
): Promise<FriendPeerDto> {
  return requestJson<FriendPeerDto>('/friends', {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: JSON.stringify({ email }),
  });
}

export function acceptFriendRequest(
  accessToken: string,
  friendshipId: string
): Promise<FriendPeerDto> {
  return requestJson<FriendPeerDto>(
    `/friends/${encodeURIComponent(friendshipId)}/accept`,
    {
      method: 'POST',
      headers: authHeaders(accessToken),
    }
  );
}

export function removeFriend(
  accessToken: string,
  friendshipId: string
): Promise<{ removed: boolean; friendship_id: string }> {
  return requestJson<{ removed: boolean; friendship_id: string }>(
    `/friends/${encodeURIComponent(friendshipId)}`,
    {
      method: 'DELETE',
      headers: authHeaders(accessToken),
    }
  );
}

export type ExpenseCategoryDto =
  | 'food'
  | 'groceries'
  | 'travel'
  | 'stay'
  | 'utilities'
  | 'entertainment'
  | 'shopping'
  | 'mess'
  | 'health'
  | 'other';

export type SplitTypeDto = 'equal' | 'exact' | 'percentage' | 'shares';

export interface ExpensePayerDto {
  user_id: string;
  full_name: string;
  avatar_url: string | null;
  amount_paise: number;
}

export interface ExpenseSplitDto {
  user_id: string;
  full_name: string;
  avatar_url: string | null;
  amount_paise: number;
  percentage_bp: number | null;
  shares: number | null;
}

export interface ExpenseSummaryDto {
  id: string;
  group_id: string | null;
  group_name: string | null;
  group_archived: boolean;
  created_by: string;
  creator_name: string;
  description: string;
  category: ExpenseCategoryDto;
  split_type: SplitTypeDto;
  amount_paise: number;
  occurred_at: string;
  notes: string;
  has_receipt: boolean;
  your_paid_paise: number;
  your_owed_paise: number;
  your_net_paise: number;
  comment_count: number;
  payers: ExpensePayerDto[];
  splits: ExpenseSplitDto[];
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface ExpenseCommentDto {
  id: string;
  expense_id: string;
  author_id: string;
  author_name: string;
  author_avatar_url: string | null;
  body: string;
  can_delete: boolean;
  created_at: string;
  updated_at: string;
}

export interface ExpenseDetailDto extends ExpenseSummaryDto {
  receipt_url: string | null;
  comments: ExpenseCommentDto[];
}

export interface ExpenseListDto {
  expenses: ExpenseSummaryDto[];
  next_cursor: string | null;
}

export interface ExpenseCreatePayload {
  group_id?: string | null;
  description: string;
  category: ExpenseCategoryDto;
  split_type: SplitTypeDto;
  amount_paise: number;
  occurred_at: string;
  notes?: string;
  payers: Array<{ user_id: string; amount_paise: number }>;
  splits: Array<{
    user_id: string;
    amount_paise?: number | null;
    percentage_bp?: number | null;
    shares?: number | null;
  }>;
  idempotency_key?: string | null;
}

export interface ExpenseUpdatePayload {
  description?: string;
  category?: ExpenseCategoryDto;
  split_type?: SplitTypeDto;
  amount_paise?: number;
  occurred_at?: string;
  notes?: string;
  payers?: Array<{ user_id: string; amount_paise: number }>;
  splits?: Array<{
    user_id: string;
    amount_paise?: number | null;
    percentage_bp?: number | null;
    shares?: number | null;
  }>;
}

export interface ExpenseListFilters {
  groupId?: string;
  friendId?: string;
  q?: string;
  category?: ExpenseCategoryDto | '';
  dateFrom?: string;
  dateTo?: string;
  cursor?: string | null;
  limit?: number;
}

export interface ActivityItemDto {
  id: string;
  group_id: string | null;
  group_name: string | null;
  actor_id: string;
  actor_name: string;
  actor_avatar_url: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  expense_id: string | null;
  summary: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface ActivityFeedDto {
  items: ActivityItemDto[];
  next_cursor: string | null;
}

export function fetchExpenses(
  accessToken: string,
  filters: ExpenseListFilters = {}
): Promise<ExpenseListDto> {
  const params = new URLSearchParams();
  if (filters.groupId) params.set('group_id', filters.groupId);
  if (filters.friendId) params.set('friend_id', filters.friendId);
  if (filters.q?.trim()) params.set('q', filters.q.trim());
  if (filters.category) params.set('category', filters.category);
  if (filters.dateFrom) params.set('date_from', filters.dateFrom);
  if (filters.dateTo) params.set('date_to', filters.dateTo);
  if (filters.cursor) params.set('cursor', filters.cursor);
  if (filters.limit) params.set('limit', String(filters.limit));
  const qs = params.toString();
  return requestJson<ExpenseListDto>(qs ? `/expenses?${qs}` : '/expenses', {
    headers: authHeaders(accessToken),
  });
}

export function createExpense(
  accessToken: string,
  payload: ExpenseCreatePayload,
  idempotencyKey?: string
): Promise<ExpenseDetailDto> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
  };
  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }
  return requestJson<ExpenseDetailDto>('/expenses', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
}

export function fetchExpenseDetail(
  accessToken: string,
  expenseId: string,
  includeDeleted = false
): Promise<ExpenseDetailDto> {
  const qs = includeDeleted ? '?include_deleted=true' : '';
  return requestJson<ExpenseDetailDto>(
    `/expenses/${encodeURIComponent(expenseId)}${qs}`,
    {
      headers: authHeaders(accessToken),
    }
  );
}

export function updateExpense(
  accessToken: string,
  expenseId: string,
  payload: ExpenseUpdatePayload
): Promise<ExpenseDetailDto> {
  return requestJson<ExpenseDetailDto>(`/expenses/${encodeURIComponent(expenseId)}`, {
    method: 'PATCH',
    headers: authHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function deleteExpense(
  accessToken: string,
  expenseId: string
): Promise<ExpenseDetailDto> {
  return requestJson<ExpenseDetailDto>(`/expenses/${encodeURIComponent(expenseId)}`, {
    method: 'DELETE',
    headers: authHeaders(accessToken),
  });
}

export function restoreExpense(
  accessToken: string,
  expenseId: string
): Promise<ExpenseDetailDto> {
  return requestJson<ExpenseDetailDto>(
    `/expenses/${encodeURIComponent(expenseId)}/restore`,
    {
      method: 'POST',
      headers: authHeaders(accessToken),
    }
  );
}

export function uploadExpenseReceipt(
  accessToken: string,
  expenseId: string,
  file: File
): Promise<ExpenseDetailDto> {
  const form = new FormData();
  form.append('file', file);
  return requestJson<ExpenseDetailDto>(
    `/expenses/${encodeURIComponent(expenseId)}/receipt`,
    {
      method: 'POST',
      headers: authHeaders(accessToken),
      body: form,
    }
  );
}

export function removeExpenseReceipt(
  accessToken: string,
  expenseId: string
): Promise<ExpenseDetailDto> {
  return requestJson<ExpenseDetailDto>(
    `/expenses/${encodeURIComponent(expenseId)}/receipt`,
    {
      method: 'DELETE',
      headers: authHeaders(accessToken),
    }
  );
}

export function addExpenseComment(
  accessToken: string,
  expenseId: string,
  body: string
): Promise<ExpenseCommentDto> {
  return requestJson<ExpenseCommentDto>(
    `/expenses/${encodeURIComponent(expenseId)}/comments`,
    {
      method: 'POST',
      headers: authHeaders(accessToken),
      body: JSON.stringify({ body }),
    }
  );
}

export async function deleteExpenseComment(
  accessToken: string,
  expenseId: string,
  commentId: string
): Promise<void> {
  const res = await fetch(
    `${getApiBaseUrl()}/expenses/${encodeURIComponent(expenseId)}/comments/${encodeURIComponent(commentId)}`,
    {
      method: 'DELETE',
      headers: authHeaders(accessToken),
    }
  );
  if (!res.ok) {
    throw new ApiClientError(
      res.status,
      `http_${res.status}`,
      'Unable to delete comment.'
    );
  }
}

export function fetchActivityFeed(
  accessToken: string,
  options: { groupId?: string; cursor?: string | null; limit?: number } = {}
): Promise<ActivityFeedDto> {
  const params = new URLSearchParams();
  if (options.groupId) params.set('group_id', options.groupId);
  if (options.cursor) params.set('cursor', options.cursor);
  if (options.limit) params.set('limit', String(options.limit));
  const qs = params.toString();
  return requestJson<ActivityFeedDto>(qs ? `/activity?${qs}` : '/activity', {
    headers: authHeaders(accessToken),
  });
}

export interface UserRefDto {
  user_id: string;
  full_name: string;
  upi_id: string | null;
  avatar_url: string | null;
}

export interface GroupBalanceSummaryDto {
  group_id: string;
  group_name: string;
  group_type: GroupTypeDto;
  simplify_debts: boolean;
  archived_at: string | null;
  net_paise: number;
  total_spend_paise: number;
  member_count: number;
}

export interface FriendBalanceSummaryDto {
  friendship_id: string;
  user_id: string;
  full_name: string;
  email: string;
  upi_id: string | null;
  avatar_url: string | null;
  net_paise: number;
  upi_link: string | null;
}

export interface OverallBalancesDto {
  total_net_paise: number;
  you_are_owed_paise: number;
  you_owe_paise: number;
  groups_net_paise: number;
  direct_net_paise: number;
  groups: GroupBalanceSummaryDto[];
  friends: FriendBalanceSummaryDto[];
}

export interface MemberBalanceDto {
  user_id: string;
  email: string;
  full_name: string;
  upi_id: string | null;
  avatar_url: string | null;
  role: MemberRoleDto;
  net_paise: number;
}

export interface SuggestedTransferDto {
  from_user: UserRefDto;
  to_user: UserRefDto;
  amount_paise: number;
  upi_link: string | null;
}

export interface CategoryTotalDto {
  category: ExpenseCategoryDto;
  amount_paise: number;
  expense_count: number;
}

export interface GroupSettleUpPlanDto {
  group_id: string;
  group_name: string;
  group_type: GroupTypeDto;
  group_archived: boolean;
  group_simplify_debts: boolean;
  effective_simplify: boolean;
  my_role: MemberRoleDto;
  my_net_paise: number;
  total_spend_paise: number;
  total_settled_paise: number;
  expense_count: number;
  settlement_count: number;
  member_balances: MemberBalanceDto[];
  suggested_payments: SuggestedTransferDto[];
  simplified_payments: SuggestedTransferDto[];
  pairwise_payments: SuggestedTransferDto[];
  category_totals: CategoryTotalDto[];
}

export type SettlementMethodDto = 'upi' | 'cash';

export interface SettlementDto {
  id: string;
  group_id: string | null;
  group_name: string | null;
  group_archived: boolean;
  from_user: UserRefDto;
  to_user: UserRefDto;
  amount_paise: number;
  method: SettlementMethodDto;
  note: string;
  settled_at: string;
  upi_link: string | null;
  can_delete: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface SettlementListDto {
  settlements: SettlementDto[];
  next_cursor: string | null;
}

export interface SettlementCreatePayload {
  group_id?: string | null;
  from_user_id: string;
  to_user_id: string;
  amount_paise: number;
  method: SettlementMethodDto;
  note?: string;
  settled_at?: string;
  idempotency_key?: string | null;
}

export interface NotificationDto {
  id: string;
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
  group_id: string | null;
  entity_type: string | null;
  entity_id: string | null;
  expense_id: string | null;
}

export interface NotificationsListDto {
  notifications: NotificationDto[];
  unread_count: number;
  next_cursor: string | null;
}

export function fetchOverallBalances(accessToken: string): Promise<OverallBalancesDto> {
  return requestJson<OverallBalancesDto>('/balances', {
    headers: authHeaders(accessToken),
  });
}

export function fetchGroupSettleUpPlan(
  accessToken: string,
  groupId: string,
  simplifyOverride?: boolean
): Promise<GroupSettleUpPlanDto> {
  const qs =
    typeof simplifyOverride === 'boolean' ? `?simplify=${String(simplifyOverride)}` : '';
  return requestJson<GroupSettleUpPlanDto>(
    `/groups/${encodeURIComponent(groupId)}/settle-up-plan${qs}`,
    {
      headers: authHeaders(accessToken),
    }
  );
}

export function fetchSettlements(
  accessToken: string,
  options: {
    groupId?: string;
    friendId?: string;
    cursor?: string | null;
    limit?: number;
  } = {}
): Promise<SettlementListDto> {
  const params = new URLSearchParams();
  if (options.groupId) params.set('group_id', options.groupId);
  if (options.friendId) params.set('friend_id', options.friendId);
  if (options.cursor) params.set('cursor', options.cursor);
  if (options.limit) params.set('limit', String(options.limit));
  const qs = params.toString();
  return requestJson<SettlementListDto>(qs ? `/settlements?${qs}` : '/settlements', {
    headers: authHeaders(accessToken),
  });
}

export function createSettlement(
  accessToken: string,
  payload: SettlementCreatePayload,
  idempotencyKey?: string
): Promise<SettlementDto> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
  };
  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }
  return requestJson<SettlementDto>('/settlements', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
}

export function deleteSettlement(
  accessToken: string,
  settlementId: string
): Promise<SettlementDto> {
  return requestJson<SettlementDto>(`/settlements/${encodeURIComponent(settlementId)}`, {
    method: 'DELETE',
    headers: authHeaders(accessToken),
  });
}

export function restoreSettlement(
  accessToken: string,
  settlementId: string
): Promise<SettlementDto> {
  return requestJson<SettlementDto>(
    `/settlements/${encodeURIComponent(settlementId)}/restore`,
    {
      method: 'POST',
      headers: authHeaders(accessToken),
    }
  );
}

export function fetchNotifications(
  accessToken: string,
  options: { unreadOnly?: boolean; cursor?: string | null; limit?: number } = {}
): Promise<NotificationsListDto> {
  const params = new URLSearchParams();
  if (options.unreadOnly) params.set('unread_only', 'true');
  if (options.cursor) params.set('cursor', options.cursor);
  if (options.limit) params.set('limit', String(options.limit));
  const qs = params.toString();
  return requestJson<NotificationsListDto>(
    qs ? `/notifications?${qs}` : '/notifications',
    {
      headers: authHeaders(accessToken),
    }
  );
}

export function markNotificationRead(
  accessToken: string,
  notificationId: string
): Promise<NotificationDto> {
  return requestJson<NotificationDto>(
    `/notifications/${encodeURIComponent(notificationId)}/read`,
    {
      method: 'POST',
      headers: authHeaders(accessToken),
    }
  );
}

export function markAllNotificationsRead(
  accessToken: string
): Promise<{ marked_read: number; unread_count: number }> {
  return requestJson<{ marked_read: number; unread_count: number }>(
    '/notifications/read-all',
    {
      method: 'POST',
      headers: authHeaders(accessToken),
    }
  );
}

export interface ReminderDto {
  id: string;
  group_id: string | null;
  sender_id: string;
  recipient_id: string;
  recipient_name: string;
  recipient_email: string;
  amount_paise: number;
  channel: 'in_app' | 'email';
  delivery_status: 'sent' | 'in_app_only' | 'failed';
  message: string;
  cooldown_until: string;
  mailto_link: string;
  created_at: string;
}

export function sendPaymentReminder(
  accessToken: string,
  payload: {
    group_id?: string | null;
    recipient_id: string;
    channel?: 'in_app' | 'email';
    message?: string;
  }
): Promise<ReminderDto> {
  return requestJson<ReminderDto>('/reminders', {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function fetchReminders(
  accessToken: string,
  groupId?: string
): Promise<ReminderDto[]> {
  const qs = groupId ? `?group_id=${encodeURIComponent(groupId)}` : '';
  return requestJson<ReminderDto[]>(`/reminders${qs}`, {
    headers: authHeaders(accessToken),
  });
}

export type RecurringCadenceDto = 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface RecurringRuleDto {
  id: string;
  group_id: string | null;
  group_name: string | null;
  friend_id: string | null;
  created_by: string;
  creator_name: string;
  description: string;
  category: ExpenseCategoryDto;
  split_type: SplitTypeDto;
  amount_paise: number;
  cadence: RecurringCadenceDto;
  interval_count: number;
  next_run_at: string;
  last_run_at: string | null;
  is_active: boolean;
  notes: string;
  can_manage: boolean;
  created_at: string;
}

export interface RecurringRuleCreatePayload {
  group_id?: string | null;
  friend_id?: string | null;
  description: string;
  category: ExpenseCategoryDto;
  split_type: SplitTypeDto;
  amount_paise: number;
  cadence: RecurringCadenceDto;
  interval_count?: number;
  next_run_at: string;
  notes?: string;
  payers: Array<{ user_id: string; amount_paise: number }>;
  splits: Array<{
    user_id: string;
    amount_paise?: number | null;
    percentage_bp?: number | null;
    shares?: number | null;
  }>;
}

export interface RecurringRuleUpdatePayload {
  is_active?: boolean;
  description?: string;
  amount_paise?: number;
  cadence?: RecurringCadenceDto;
  interval_count?: number;
  next_run_at?: string;
  notes?: string;
}

export function fetchRecurringRules(
  accessToken: string,
  options: { groupId?: string; friendId?: string } = {}
): Promise<RecurringRuleDto[]> {
  const params = new URLSearchParams();
  if (options.groupId) params.set('group_id', options.groupId);
  if (options.friendId) params.set('friend_id', options.friendId);
  const qs = params.toString();
  return requestJson<RecurringRuleDto[]>(qs ? `/recurring?${qs}` : '/recurring', {
    headers: authHeaders(accessToken),
  });
}

export function createRecurringRule(
  accessToken: string,
  payload: RecurringRuleCreatePayload
): Promise<RecurringRuleDto> {
  return requestJson<RecurringRuleDto>('/recurring', {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function updateRecurringRule(
  accessToken: string,
  ruleId: string,
  payload: RecurringRuleUpdatePayload
): Promise<RecurringRuleDto> {
  return requestJson<RecurringRuleDto>(`/recurring/${encodeURIComponent(ruleId)}`, {
    method: 'PATCH',
    headers: authHeaders(accessToken),
    body: JSON.stringify(payload),
  });
}

export function deleteRecurringRule(accessToken: string, ruleId: string): Promise<void> {
  return requestJson<void>(`/recurring/${encodeURIComponent(ruleId)}`, {
    method: 'DELETE',
    headers: authHeaders(accessToken),
  });
}

export function runRecurringRuleNow(
  accessToken: string,
  ruleId: string
): Promise<{ rule: RecurringRuleDto; expense: ExpenseDetailDto }> {
  return requestJson<{ rule: RecurringRuleDto; expense: ExpenseDetailDto }>(
    `/recurring/${encodeURIComponent(ruleId)}/run`,
    {
      method: 'POST',
      headers: authHeaders(accessToken),
    }
  );
}

async function downloadAuthorizedBlob(
  accessToken: string,
  path: string,
  fallbackFilename: string
): Promise<void> {
  const res = await fetch(`${getApiBaseUrl()}${path}`, {
    headers: authHeaders(accessToken),
  });
  if (!res.ok) {
    throw new ApiClientError(
      res.status,
      `http_${res.status}`,
      `Export failed (${res.status})`
    );
  }
  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition') ?? '';
  const match = /filename="([^"]+)"/.exec(disposition);
  const filename = match?.[1] ?? fallbackFilename;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadGroupCsv(
  accessToken: string,
  groupId: string,
  groupName: string
): Promise<void> {
  return downloadAuthorizedBlob(
    accessToken,
    `/groups/${encodeURIComponent(groupId)}/export.csv`,
    `splitit-${groupName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`
  );
}

export function downloadGroupPdf(
  accessToken: string,
  groupId: string,
  groupName: string
): Promise<void> {
  return downloadAuthorizedBlob(
    accessToken,
    `/groups/${encodeURIComponent(groupId)}/export.pdf`,
    `splitit-${groupName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`
  );
}

export function downloadPersonalCsv(accessToken: string): Promise<void> {
  return downloadAuthorizedBlob(
    accessToken,
    '/me/export.csv',
    'splitit-personal-ledger.csv'
  );
}

export interface MessMemberBreakdownDto {
  user_id: string;
  full_name: string;
  avatar_url: string | null;
  days_present: number;
  leave_days: number;
  share_paise: number;
}

export interface MessCycleSummaryDto {
  cycle_month: string;
  days_in_month: number;
  total_bill_paise: number;
  paid_by_user_id: string;
  expense_id: string | null;
  finalized: boolean;
  updated_at: string;
}

export interface MessWorkspaceDto {
  group_id: string;
  group_name: string;
  group_type: GroupTypeDto;
  group_archived: boolean;
  cycle_month: string;
  days_in_month: number;
  total_days_present: number;
  total_bill_paise: number;
  paid_by_user_id: string;
  expense_id: string | null;
  finalized: boolean;
  notes: string;
  members: MessMemberBreakdownDto[];
  past_cycles: MessCycleSummaryDto[];
}

export function fetchMessWorkspace(
  accessToken: string,
  groupId: string,
  month?: string
): Promise<MessWorkspaceDto> {
  const qs = month ? `?month=${encodeURIComponent(month)}` : '';
  return requestJson<MessWorkspaceDto>(
    `/groups/${encodeURIComponent(groupId)}/mess${qs}`,
    {
      headers: authHeaders(accessToken),
    }
  );
}

export function saveMessAttendance(
  accessToken: string,
  groupId: string,
  cycleMonth: string,
  payload: {
    total_bill_paise: number;
    paid_by_user_id: string;
    notes?: string;
    attendance: Array<{ user_id: string; days_present: number }>;
  }
): Promise<MessWorkspaceDto> {
  return requestJson<MessWorkspaceDto>(
    `/groups/${encodeURIComponent(groupId)}/mess/${encodeURIComponent(cycleMonth)}`,
    {
      method: 'PUT',
      headers: authHeaders(accessToken),
      body: JSON.stringify(payload),
    }
  );
}

export function finalizeMessBill(
  accessToken: string,
  groupId: string,
  cycleMonth: string,
  payload: {
    description?: string;
    total_bill_paise: number;
    paid_by_user_id: string;
    notes?: string;
    attendance: Array<{ user_id: string; days_present: number }>;
  }
): Promise<MessWorkspaceDto> {
  return requestJson<MessWorkspaceDto>(
    `/groups/${encodeURIComponent(groupId)}/mess/${encodeURIComponent(cycleMonth)}/finalize`,
    {
      method: 'POST',
      headers: authHeaders(accessToken),
      body: JSON.stringify(payload),
    }
  );
}

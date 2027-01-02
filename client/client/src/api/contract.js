export const PATHS = {
  signup: "/auth/signup",
  verifyEmail: "/auth/verify-email",
  resendOtp: "/auth/resend-otp",
  login: "/auth/login",
  refresh: "/auth/refresh",
  logout: "/auth/logout",
  forgotPassword: "/auth/forgot-password",
  resetPassword: "/auth/reset-password",
  me: "/auth/me",
};

export const FIELDS = {
  otp: "otp",
  newPassword: "newPassword",
};

export const GROUP_PATHS = {
  groups: "/groups",
  group: (id) => `/groups/${id}`,
  members: (id) => `/groups/${id}/members`,
  member: (id, memberId) => `/groups/${id}/members/${memberId}`,
  leave: (id) => `/groups/${id}/leave`,
  transfer: (id) => `/groups/${id}/transfer-ownership`,
  groupInvites: (id) => `/groups/${id}/invites`,
  groupInvite: (id, inviteId) => `/groups/${id}/invites/${inviteId}`,
  myInvites: "/invites",
  acceptInvite: (inviteId) => `/invites/${inviteId}/accept`,
  declineInvite: (inviteId) => `/invites/${inviteId}/decline`,
  previewInvite: (token) => `/invites/${token}`,
};

export const transferBody = (member) => ({ memberId: member.id, userId: member.userId });

export const EMPTY_DESCRIPTION = "";

export const EXPENSE_PATHS = {
  expenses: (g) => `/groups/${g}/expenses`,
  expense: (g, e) => `/groups/${g}/expenses/${e}`,
  balances: (g) => `/groups/${g}/balances`,
  summary: (g) => `/groups/${g}/summary`,
  settlePlan: (g) => `/groups/${g}/settle-plan`,
  settlements: (g) => `/groups/${g}/settlements`,
  settlement: (g, s) => `/groups/${g}/settlements/${s}`,
  upiLinks: (g) => `/groups/${g}/upi-links`,
  exportCsv: (g, type) => `/groups/${g}/export.csv?type=${type}`,
  myUpi: "/users/me/upi",
};

export const CATEGORIES = [
  ["general", "General"],
  ["food", "Food"],
  ["groceries", "Groceries"],
  ["travel", "Travel"],
  ["rent", "Rent"],
  ["utilities", "Utilities"],
  ["entertainment", "Entertainment"],
  ["shopping", "Shopping"],
  ["health", "Health"],
  ["other", "Other"],
];
export const categoryLabel = (key) => CATEGORIES.find(([k]) => k === key)?.[1] || "General";
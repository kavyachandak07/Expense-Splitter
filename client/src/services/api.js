const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const TOKEN_KEY = 'expense_splitter_token';

export function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearStoredToken() {
  localStorage.removeItem(TOKEN_KEY);
}

async function request(path, { method = 'GET', body } = {}) {
  const token = getStoredToken();
  const headers = { 'Content-Type': 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data;
}

export const authApi = {
  signup: (payload) => request('/api/auth/signup', { method: 'POST', body: payload }),
  login: (payload) => request('/api/auth/login', { method: 'POST', body: payload }),
  me: () => request('/api/auth/me'),
};

export const groupsApi = {
  list: () => request('/api/groups'),
  create: (payload) => request('/api/groups', { method: 'POST', body: payload }),
  getById: (id) => request(`/api/groups/${id}`),
  addMember: (id, email) =>
    request(`/api/groups/${id}/members`, { method: 'POST', body: { email } }),
};

export const expensesApi = {
  list: (groupId) => request(`/api/groups/${groupId}/expenses`),
  create: (groupId, payload) =>
    request(`/api/groups/${groupId}/expenses`, { method: 'POST', body: payload }),
  update: (groupId, expenseId, payload) =>
    request(`/api/groups/${groupId}/expenses/${expenseId}`, {
      method: 'PUT',
      body: payload,
    }),
  remove: (groupId, expenseId) =>
    request(`/api/groups/${groupId}/expenses/${expenseId}`, { method: 'DELETE' }),
};

export const settleUpApi = {
  getSummary: (groupId) => request(`/api/groups/${groupId}/settle-up`),
  recordSettlement: (groupId, payload) =>
    request(`/api/groups/${groupId}/settlements`, { method: 'POST', body: payload }),
  deleteSettlement: (groupId, settlementId) =>
    request(`/api/groups/${groupId}/settlements/${settlementId}`, {
      method: 'DELETE',
    }),
};

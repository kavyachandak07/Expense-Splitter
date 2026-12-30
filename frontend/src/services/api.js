const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';

async function request(path, { method = 'GET', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const activeToken = token || localStorage.getItem('token');
  if (activeToken) {
    headers.Authorization = `Bearer ${activeToken}`;
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || 'Request failed');
  }
  return data;
}

export const authApi = {
  register: (payload) => request('/auth/register', { method: 'POST', body: payload }),
  login: (payload) => request('/auth/login', { method: 'POST', body: payload }),
  me: (token) => request('/auth/me', { token }),
};

export const groupApi = {
  list: () => request('/groups'),
  create: (payload) => request('/groups', { method: 'POST', body: payload }),
  getById: (groupId) => request(`/groups/${groupId}`),
  addMember: (groupId, email) =>
    request(`/groups/${groupId}/members`, { method: 'POST', body: { email } }),
  removeMember: (groupId, userId) =>
    request(`/groups/${groupId}/members/${userId}`, { method: 'DELETE' }),
};

export const expenseApi = {
  listByGroup: (groupId) => request(`/groups/${groupId}/expenses`),
  create: (groupId, payload) =>
    request(`/groups/${groupId}/expenses`, { method: 'POST', body: payload }),
  update: (expenseId, payload) =>
    request(`/expenses/${expenseId}`, { method: 'PUT', body: payload }),
  remove: (expenseId) => request(`/expenses/${expenseId}`, { method: 'DELETE' }),
};

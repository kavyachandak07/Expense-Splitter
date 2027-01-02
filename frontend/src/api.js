const API_BASE_URL = (
  import.meta.env.VITE_API_URL || 'http://localhost:8000'
).replace(/\/$/, '')

function formatErrorDetail(detail, status) {
  if (typeof detail === 'string' && detail.trim()) {
    return detail
  }

  if (Array.isArray(detail) && detail.length > 0) {
    const messages = detail
      .map((item) => {
        if (typeof item === 'string') return item
        if (item && typeof item === 'object' && item.msg) {
          const field = Array.isArray(item.loc)
            ? item.loc.filter((part) => part !== 'body').join('.')
            : ''
          return field ? `${field}: ${item.msg}` : item.msg
        }
        return null
      })
      .filter(Boolean)

    if (messages.length > 0) {
      return messages.join('; ')
    }
  }

  return `Request failed with status ${status}`
}

export async function apiFetch(path, options = {}, token = null) {
  const { body, headers: customHeaders, ...rest } = options
  const headers = new Headers(customHeaders)

  const fetchOptions = { ...rest, headers }
  if (body !== undefined && body !== null) {
    if (!headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json')
    }
    fetchOptions.body = JSON.stringify(body)
  }

  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const res = await fetch(`${API_BASE_URL}${path}`, fetchOptions)

  if (!res.ok) {
    let detail = null
    try {
      const errorData = await res.json()
      detail = errorData?.detail
    } catch {
      // Non-JSON or empty error body; fall back to HTTP status message.
    }
    const error = new Error(formatErrorDetail(detail, res.status))
    error.status = res.status
    throw error
  }

  if (res.status === 204 || res.status === 205) {
    return null
  }

  const text = await res.text()
  if (!text) {
    return null
  }
  return JSON.parse(text)
}

export function signup({ name, email, password }) {
  return apiFetch('/auth/signup', {
    method: 'POST',
    body: { name, email, password },
  })
}

export function login({ email, password }) {
  return apiFetch('/auth/login', {
    method: 'POST',
    body: { email, password },
  })
}

export function getMe(token) {
  return apiFetch('/auth/me', { method: 'GET' }, token)
}

export function getGroups(token) {
  return apiFetch('/groups', { method: 'GET' }, token)
}

export function createGroup(name, token) {
  return apiFetch(
    '/groups',
    {
      method: 'POST',
      body: { name },
    },
    token,
  )
}

export function getGroupMembers(groupId, token) {
  return apiFetch(`/groups/${groupId}/members`, { method: 'GET' }, token)
}

export function addGroupMember(groupId, email, token) {
  return apiFetch(
    `/groups/${groupId}/members`,
    {
      method: 'POST',
      body: { email },
    },
    token,
  )
}

export function getExpenses(groupId, token) {
  return apiFetch(`/groups/${groupId}/expenses`, { method: 'GET' }, token)
}

export function createExpense(groupId, payload, token) {
  return apiFetch(
    `/groups/${groupId}/expenses`,
    {
      method: 'POST',
      body: payload,
    },
    token,
  )
}

export function updateExpense(groupId, expenseId, payload, token) {
  return apiFetch(
    `/groups/${groupId}/expenses/${expenseId}`,
    {
      method: 'PUT',
      body: payload,
    },
    token,
  )
}

export function deleteExpense(groupId, expenseId, token) {
  return apiFetch(
    `/groups/${groupId}/expenses/${expenseId}`,
    { method: 'DELETE' },
    token,
  )
}

export function getBalances(groupId, token) {
  return apiFetch(`/groups/${groupId}/balances`, { method: 'GET' }, token)
}

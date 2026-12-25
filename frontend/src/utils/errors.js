/**
 * Extract a user-friendly error message from an Axios / FastAPI error response.
 */
export function extractApiErrorMessage(error, fallback = 'Something went wrong. Please try again.') {
  if (!error) {
    return fallback
  }

  if (!error.response) {
    if (error.code === 'ECONNABORTED') {
      return 'The request timed out. Please verify the backend server is responding.'
    }
    return 'Unable to reach the server. Please check that the backend is running.'
  }

  const detail = error.response.data?.detail

  if (typeof detail === 'string' && detail.trim()) {
    return detail.trim()
  }

  if (Array.isArray(detail) && detail.length > 0) {
    const messages = detail
      .map((item) => {
        if (typeof item === 'string') return item.trim()
        const rawMsg = item?.msg ? String(item.msg).trim() : ''
        return rawMsg.replace(/^Value error,\s*/i, '')
      })
      .filter(Boolean)

    if (messages.length > 0) {
      return messages.join(' ')
    }
  }

  return fallback
}

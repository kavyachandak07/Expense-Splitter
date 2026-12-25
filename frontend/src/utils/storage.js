import { AUTH_CONFIG } from './constants'

export const tokenStorage = {
  getAccessToken() {
    try {
      return window.localStorage.getItem(AUTH_CONFIG.TOKEN_STORAGE_KEY)
    } catch {
      return null
    }
  },

  setAccessToken(token) {
    try {
      if (token) {
        window.localStorage.setItem(AUTH_CONFIG.TOKEN_STORAGE_KEY, token)
      }
    } catch {
      // Ignore storage failures in restricted browser contexts.
    }
  },

  clearAccessToken() {
    try {
      window.localStorage.removeItem(AUTH_CONFIG.TOKEN_STORAGE_KEY)
    } catch {
      // Ignore storage failures in restricted browser contexts.
    }
  },
}

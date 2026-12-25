import { useCallback, useEffect, useMemo, useState } from 'react'
import { setUnauthorizedHandler } from '../services/apiClient'
import { authService } from '../services/authService'
import { AUTH_CONFIG } from '../utils/constants'
import { tokenStorage } from '../utils/storage'
import { AuthContext } from './auth-context'

/**
 * Provides authenticated user state, session restoration via `/auth/me`,
 * login/register/logout actions, and route-guard configuration.
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [token, setToken] = useState(() => tokenStorage.getAccessToken())
  const [isLoading, setIsLoading] = useState(() => Boolean(tokenStorage.getAccessToken()))
  const [didLogout, setDidLogout] = useState(false)

  const clearSession = useCallback(() => {
    tokenStorage.clearAccessToken()
    setToken(null)
    setUser(null)
  }, [])

  const setSessionToken = useCallback((accessToken, nextUser = null) => {
    tokenStorage.setAccessToken(accessToken)
    setToken(accessToken)
    setDidLogout(false)
    if (nextUser) {
      setUser(nextUser)
    }
  }, [])

  useEffect(() => {
    setUnauthorizedHandler(clearSession)
    return () => setUnauthorizedHandler(null)
  }, [clearSession])

  useEffect(() => {
    let isCancelled = false

    async function restoreSession() {
      const storedToken = tokenStorage.getAccessToken()
      if (!storedToken) {
        if (!isCancelled) {
          setIsLoading(false)
        }
        return
      }

      try {
        const currentUser = await authService.getCurrentUser()
        if (!isCancelled) {
          setToken(storedToken)
          setUser(currentUser)
        }
      } catch (error) {
        if (!isCancelled) {
          // Clear invalid/expired tokens automatically; keep user unauthenticated if restore fails.
          if (error?.response?.status === 401 || error?.response?.status === 403) {
            clearSession()
          } else {
            setUser(null)
          }
        }
      } finally {
        if (!isCancelled) {
          setIsLoading(false)
        }
      }
    }

    restoreSession()

    return () => {
      isCancelled = true
    }
  }, [clearSession])

  const login = useCallback(
    async ({ email, password }) => {
      const tokenResponse = await authService.login({ email, password })
      const accessToken = tokenResponse?.access_token
      if (!accessToken) {
        throw new Error('Authentication succeeded without an access token.')
      }

      tokenStorage.setAccessToken(accessToken)
      setToken(accessToken)
      setDidLogout(false)

      try {
        const currentUser = await authService.getCurrentUser()
        setUser(currentUser)
        return currentUser
      } catch (error) {
        clearSession()
        throw error
      }
    },
    [clearSession],
  )

  const register = useCallback(async ({ name, email, password }) => {
    return authService.register({ name, email, password })
  }, [])

  const logout = useCallback(() => {
    setDidLogout(true)
    clearSession()
  }, [clearSession])

  const value = useMemo(
    () => ({
      user,
      token,
      isAuthenticated: Boolean(token && user),
      isLoading,
      didLogout,
      authGuardEnabled: AUTH_CONFIG.ENFORCE_ROUTE_GUARD,
      setUser,
      setSessionToken,
      clearSession,
      login,
      register,
      logout,
    }),
    [user, token, isLoading, didLogout, setSessionToken, clearSession, login, register, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

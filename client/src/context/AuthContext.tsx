
import {
  createContext,
  useContext,
  useState,
  type ReactNode,
} from 'react'

import { loginUser } from '../services/auth.service'
import type { AuthUser, LoginInput } from '../types/auth'

interface AuthContextType {
  user: AuthUser | null
  token: string | null
  isAuthenticated: boolean
  login: (input: LoginInput) => Promise<void>
  logout: () => void
}

interface StoredSession {
  user: AuthUser | null
  token: string | null
}

const STORAGE_KEY = 'expense-splitter-auth'

function loadStoredSession(): StoredSession {
  const storedSession = localStorage.getItem(STORAGE_KEY)

  if (!storedSession) {
    return { user: null, token: null }
  }

  try {
    const parsed = JSON.parse(storedSession) as StoredSession

    if (!parsed.user || typeof parsed.token !== 'string') {
      localStorage.removeItem(STORAGE_KEY)
      return { user: null, token: null }
    }

    return parsed
  } catch {
    localStorage.removeItem(STORAGE_KEY)
    return { user: null, token: null }
  }
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<StoredSession>(() =>
    loadStoredSession(),
  )

  async function login(input: LoginInput) {
    const response = await loginUser(input)

    const newSession: StoredSession = {
      user: response.data.user,
      token: response.data.accessToken,
    }

    localStorage.setItem(STORAGE_KEY, JSON.stringify(newSession))
    setSession(newSession)
  }

  function logout() {
    localStorage.removeItem(STORAGE_KEY)
    setSession({ user: null, token: null })
  }

  return (
    <AuthContext.Provider
      value={{
        user: session.user,
        token: session.token,
        isAuthenticated: Boolean(session.token && session.user),
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)

  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }

  return context
}

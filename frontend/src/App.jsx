import { useCallback, useEffect, useState } from 'react'
import { getGroups, getMe } from './api'
import AuthForm from './AuthForm'
import GroupDetailView from './GroupDetailView'
import GroupsView from './GroupsView'
import './App.css'

const TOKEN_KEY = 'expense_splitter_token'

function isValidToken(value) {
  return (
    typeof value === 'string' &&
    Boolean(value.trim()) &&
    value !== 'null' &&
    value !== 'undefined'
  )
}

function readStoredToken() {
  try {
    const value = localStorage.getItem(TOKEN_KEY)
    if (!isValidToken(value)) {
      if (value !== null) {
        localStorage.removeItem(TOKEN_KEY)
      }
      return null
    }
    return value
  } catch {
    return null
  }
}

function writeStoredToken(value) {
  try {
    if (value) {
      localStorage.setItem(TOKEN_KEY, value)
    } else {
      localStorage.removeItem(TOKEN_KEY)
    }
  } catch {
    // Ignore storage access errors (e.g., restricted browser context).
  }
}

function App() {
  const [token, setToken] = useState(() => readStoredToken())
  const [user, setUser] = useState(null)
  const [groups, setGroups] = useState([])
  const [selectedGroup, setSelectedGroup] = useState(null)
  const [loadingSession, setLoadingSession] = useState(() => Boolean(token))
  const [sessionError, setSessionError] = useState('')
  const [authNotice, setAuthNotice] = useState('')
  const [reloadCount, setReloadCount] = useState(0)

  const clearSession = useCallback((notice = '') => {
    writeStoredToken(null)
    setToken(null)
    setUser(null)
    setGroups([])
    setSelectedGroup(null)
    setSessionError('')
    setAuthNotice(notice)
    setLoadingSession(false)
  }, [])

  function handleLoginSuccess(accessToken) {
    if (!isValidToken(accessToken)) {
      return
    }
    writeStoredToken(accessToken)
    setAuthNotice('')
    setSessionError('')
    setLoadingSession(true)
    setToken(accessToken)
  }

  const handleLogout = useCallback(() => {
    clearSession()
  }, [clearSession])

  const handleUnauthorized = useCallback(() => {
    clearSession('Session expired. Please log in again.')
  }, [clearSession])

  function handleGroupCreated(createdGroup) {
    setGroups((prev) => [createdGroup, ...prev])
  }

  useEffect(() => {
    if (!token) {
      return
    }

    let cancelled = false

    async function loadSession() {
      setLoadingSession(true)
      setSessionError('')

      try {
        const [meData, groupsData] = await Promise.all([
          getMe(token),
          getGroups(token),
        ])
        if (cancelled) return
        setUser(meData)
        setGroups(groupsData)
      } catch (err) {
        if (cancelled) return
        if (err.status === 401) {
          clearSession('Session expired. Please log in again.')
        } else {
          setSessionError(err.message || 'Could not load your account.')
        }
      } finally {
        if (!cancelled) {
          setLoadingSession(false)
        }
      }
    }

    loadSession()

    return () => {
      cancelled = true
    }
  }, [token, reloadCount, clearSession])

  let content
  if (!token) {
    content = (
      <AuthForm
        notice={authNotice}
        onClearNotice={() => setAuthNotice('')}
        onLoginSuccess={handleLoginSuccess}
      />
    )
  } else if (user && selectedGroup) {
    content = (
      <GroupDetailView
        group={selectedGroup}
        user={user}
        token={token}
        onBack={() => setSelectedGroup(null)}
        onLogout={handleLogout}
        onUnauthorized={handleUnauthorized}
      />
    )
  } else if (user) {
    content = (
      <GroupsView
        user={user}
        token={token}
        groups={groups}
        error={sessionError}
        onGroupCreated={handleGroupCreated}
        onSelectGroup={setSelectedGroup}
        onLogout={handleLogout}
        onUnauthorized={handleUnauthorized}
      />
    )
  } else if (loadingSession) {
    content = (
      <section className="card">
        <p className="muted">Loading your account...</p>
      </section>
    )
  } else {
    content = (
      <section className="card stack">
        <p className="error" role="alert">
          {sessionError || 'Could not load your account.'}
        </p>
        <div className="row-actions">
          <button
            type="button"
            className="primary-btn"
            onClick={() => setReloadCount((c) => c + 1)}
          >
            Retry
          </button>
          <button
            type="button"
            className="secondary-btn"
            onClick={handleLogout}
          >
            Log Out
          </button>
        </div>
      </section>
    )
  }

  return (
    <main className="page">
      <header className="header">
        <h1>Expense Splitter</h1>
      </header>
      {content}
    </main>
  )
}

export default App

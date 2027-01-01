import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import Navbar from './components/Navbar';
import DashboardPage from './pages/DashboardPage';
import GroupDetailPage from './pages/GroupDetailPage';
import LoginPage from './pages/LoginPage';
import SignupPage from './pages/SignupPage';
import {
  authApi,
  clearStoredToken,
  getStoredToken,
  setStoredToken,
} from './services/api';

const THEME_KEY = 'expense_splitter_theme';

function getInitialTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === 'light' || saved === 'dark') {
    return saved;
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

export default function App() {
  const [user, setUser] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(Boolean(getStoredToken()));
  const [theme, setTheme] = useState(getInitialTheme);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    if (!getStoredToken()) {
      return;
    }

    let active = true;
    authApi
      .me()
      .then((data) => {
        if (active) {
          setUser(data.user);
        }
      })
      .catch(() => {
        clearStoredToken();
      })
      .finally(() => {
        if (active) {
          setCheckingAuth(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  function handleAuthSuccess({ token, user: authedUser }) {
    setStoredToken(token);
    setUser(authedUser);
  }

  function handleLogout() {
    clearStoredToken();
    setUser(null);
  }

  function handleToggleTheme() {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }

  return (
    <BrowserRouter>
      <Navbar user={user} theme={theme} onToggleTheme={handleToggleTheme} onLogout={handleLogout} />
      <main className="container">
        {checkingAuth ? (
          <p className="muted">Checking session...</p>
        ) : (
          <Routes>
            <Route
              path="/"
              element={user ? <DashboardPage /> : <Navigate to="/login" replace />}
            />
            <Route
              path="/groups/:id"
              element={
                user ? (
                  <GroupDetailPage currentUser={user} />
                ) : (
                  <Navigate to="/login" replace />
                )
              }
            />
            <Route
              path="/login"
              element={
                user ? (
                  <Navigate to="/" replace />
                ) : (
                  <LoginPage onAuthSuccess={handleAuthSuccess} />
                )
              }
            />
            <Route
              path="/signup"
              element={
                user ? (
                  <Navigate to="/" replace />
                ) : (
                  <SignupPage onAuthSuccess={handleAuthSuccess} />
                )
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        )}
      </main>
    </BrowserRouter>
  );
}

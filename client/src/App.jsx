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

export default function App() {
  const [user, setUser] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(Boolean(getStoredToken()));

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

  return (
    <BrowserRouter>
      <Navbar user={user} onLogout={handleLogout} />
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

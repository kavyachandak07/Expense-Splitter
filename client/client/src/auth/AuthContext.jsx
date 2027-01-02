import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, checkHealth, refreshSession, setAccessToken, setSessionLostHandler } from "../api/http";
import { FIELDS, PATHS } from "../api/contract";

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

const HINT = "es_session";
const hint = {
  get() {
    try {
      return localStorage.getItem(HINT) === "1";
    } catch {
      return false;
    }
  },
  set(on) {
    try {
      on ? localStorage.setItem(HINT, "1") : localStorage.removeItem(HINT);
    } catch {

    }
  },
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const clear = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    hint.set(false);
  }, []);

  useEffect(() => {
    setSessionLostHandler(clear);
  }, [clear]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let retryTimer;
    const deadline = setTimeout(() => {
      controller.abort();
      clearTimeout(retryTimer);
      setFailed(true);
    }, 90000);

    async function connect() {
      const ready = await checkHealth(signal).catch(() => false);
      if (signal.aborted) return;
      if (!ready) {
        retryTimer = setTimeout(connect, 5000);
        return;
      }
      if (hint.get()) {
        try {
          const data = await refreshSession();
          const me = data.user ? data : await api(PATHS.me);
          if (signal.aborted) return;
          setUser(me.user);
        } catch (err) {
          if (signal.aborted) return;
          // Only poll health. Never automatically replay a rotating refresh token.
          if (err.status !== 401) {
            clearTimeout(deadline);
            setFailed(true);
            return;
          }
          clear();
        }
      }
      clearTimeout(deadline);
      setBooting(false);
    }
    connect();
    return () => {
      controller.abort();
      clearTimeout(deadline);
      clearTimeout(retryTimer);
    };
  }, [clear, attempt]);

  const startSession = useCallback((data) => {
    setAccessToken(data.accessToken);
    setUser(data.user);
    hint.set(true);
  }, []);

  const login = useCallback(
    async (email, password) => {
      const data = await api(PATHS.login, { method: "POST", auth: false, body: { email, password } });
      startSession(data);
    },
    [startSession]
  );

  const signup = useCallback(
    (name, email, password) => api(PATHS.signup, { method: "POST", auth: false, body: { name, email, password } }),
    []
  );

  const verifyEmail = useCallback(
    async (email, otp, password) => {
      const data = await api(PATHS.verifyEmail, {
        method: "POST",
        auth: false,
        body: { email, [FIELDS.otp]: otp, password },
      });
      startSession(data);
    },
    [startSession]
  );

  const resendOtp = useCallback((email) => api(PATHS.resendOtp, { method: "POST", auth: false, body: { email } }), []);

  const forgotPassword = useCallback(
    (email) => api(PATHS.forgotPassword, { method: "POST", auth: false, body: { email } }),
    []
  );

  const resetPassword = useCallback(
    (email, otp, newPassword) =>
      api(PATHS.resetPassword, {
        method: "POST",
        auth: false,
        body: { email, [FIELDS.otp]: otp, [FIELDS.newPassword]: newPassword },
      }),
    []
  );

  const logout = useCallback(async () => {
    try {
      await api(PATHS.logout, { method: "POST", auth: false });
    } catch {
    }
    clear();
  }, [clear]);

  const renameUser = useCallback((name) => setUser((u) => (u ? { ...u, name } : u)), []);
  const value = useMemo(
    () => ({ user, booting, login, renameUser,  signup, verifyEmail, resendOtp, forgotPassword, resetPassword, logout }),
    [user, booting, renameUser, login, signup, verifyEmail, resendOtp, forgotPassword, resetPassword, logout]
  );

  if (booting) {
    return (
      <main className="splash">
        <div className="splash-card startup-card">
          <div className="splash-logo-wrap">
            {!failed && <span className="splash-ring" aria-hidden="true" />}
            <img className="splash-logo" src="/main%20logo.png" alt="" />
          </div>
          <strong className="splash-title">Kharcha Club</strong>
          <div role="status">
            {failed ? "We couldn't connect. Check your internet connection and try again."
              : "Connecting to Kharcha Club… The server may take a minute to wake up."}
          </div>
          {failed && <button className="btn primary" onClick={() => {
            setFailed(false);
            setAttempt(n => n + 1);
          }}>Try again</button>}
        </div>
      </main>
    );
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

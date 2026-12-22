import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api, refreshSession, setAccessToken, setSessionLostHandler } from "../api/http";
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
  const started = useRef(false);

  const clear = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    hint.set(false);
  }, []);

  useEffect(() => {
    setSessionLostHandler(clear);
  }, [clear]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      const minDelay = new Promise((resolve) => setTimeout(resolve, 2000));
      if (hint.get()) {
        try {
          const data = await refreshSession();
          const me = data.user ? data : await api(PATHS.me);
          setUser(me.user);
        } catch {
          clear();
        }
      }
      await minDelay;
      setBooting(false);
    })();
  }, [clear]);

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

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

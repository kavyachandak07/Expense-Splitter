import { useCallback, useEffect, useMemo, useState } from "react";
import { forgetAllPictures, hasToken, saveToken, setSignedOutHandler } from "../api/client.js";
import { whoAmI } from "../api/auth.js";
import { AuthContext } from "../hooks/useAuth.js";

export default function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(hasToken); // is an earlier login still valid?
  const [error, setError] = useState("");

  const signOut = useCallback(() => {
    saveToken(null);
    forgetAllPictures();
    setUser(null);
  }, []);

  useEffect(() => {
    setSignedOutHandler(signOut);
    if (!hasToken()) return;
    whoAmI()
      .then(setUser)
      .catch((err) => err.status !== 401 && setError(err.message))
      .finally(() => setChecking(false));
  }, [signOut]);

  const value = useMemo(() => ({ user, setUser, signOut }), [user, signOut]);

  if (checking) return null;
  if (error)
    return (
      <div className="boot-error">
        <p>{error}</p>
        <button className="btn" onClick={() => window.location.reload()}>Try again</button>
      </div>
    );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

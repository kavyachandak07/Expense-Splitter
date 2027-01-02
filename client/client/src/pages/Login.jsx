import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import AuthLayout from "../components/AuthLayout";
import { Alert, PasswordField, TextField } from "../components/Fields";
import { useAuth } from "../auth/AuthContext";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState(location.state?.email || "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [needsVerify, setNeedsVerify] = useState(false);
  const [busy, setBusy] = useState(false);
  const notice = location.state?.notice || "";

  async function onSubmit(e) {
    e.preventDefault();
    setError("");
    setNeedsVerify(false);
    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL.test(cleanEmail)) return setError("Enter a valid email address.");
    if (!password) return setError("Enter your password.");

    setBusy(true);
    try {
      await login(cleanEmail, password);
      navigate(location.state?.from || "/", { replace: true });
    } catch (err) {
      setError(err.message);
      if (/verif/i.test(err.message)) setNeedsVerify(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      cardLogo="/side%20logo.png"
      title="Welcome back"
      subtitle="Log in to see your groups and balances."
      footer={
        <>
          New here? <Link to="/signup">Create an account</Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate>
        <Alert message={notice} kind="success" />
        <TextField
          id="email"
          label="Email"
          type="email"
          inputMode="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <PasswordField
          id="password"
          label="Password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        <p className="aside">
          <Link to="/forgot-password" state={{ email }}>
            Forgot password?
          </Link>
        </p>
        <Alert message={error} />
        {needsVerify && (
          <p className="aside">
            <Link to="/verify" state={{ email: email.trim().toLowerCase() }}>
              Enter your verification code
            </Link>
          </p>
        )}
        <button className="btn primary" type="submit" disabled={busy}>
          {busy ? "Logging in…" : "Log in"}
        </button>
      </form>
    </AuthLayout>
  );
}

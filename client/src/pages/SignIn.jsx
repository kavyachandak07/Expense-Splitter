import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import AuthCard from "../components/AuthCard.jsx";
import { signIn } from "../api/auth.js";
import { useAuth } from "../hooks/useAuth.js";

export default function SignIn() {
  const navigate = useNavigate();
  const { setUser } = useAuth();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    if (!identifier.trim() || !password) {
      setError("Enter your email or username and password");
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      setUser(await signIn({ identifier: identifier.trim(), password }));
      navigate("/home");
    } catch (err) {
      setError(err.message || "Could not sign in");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthCard
      title="WELCOME BACK"
      subtitle="Sign in to your account"
      footer={
        <>
          Don’t have an account? <Link to="/signup">Sign-up</Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate>
        <div className="field">
          <input
            className="input centered"
            placeholder="Email id or username"
            autoComplete="username"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
          />
        </div>
        <div className="field">
          <input
            className="input centered"
            type="password"
            placeholder="Password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        {error && <p className="msg error center">{error}</p>}
        <button className="btn-primary" disabled={submitting}>
          {submitting ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </AuthCard>
  );
}

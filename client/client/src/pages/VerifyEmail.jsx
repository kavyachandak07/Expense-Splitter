import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import AuthLayout from "../components/AuthLayout";
import { Alert, PasswordField, TextField } from "../components/Fields";
import { useAuth } from "../auth/AuthContext";
import useCooldown from "../auth/useCooldown";

export default function VerifyEmail() {
  const { verifyEmail, resendOtp } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState(location.state?.email || "");
  const [password, setPassword] = useState(location.state?.password || "");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState(location.state?.fresh ? "We sent a 6-digit code to your email." : "");
  const [busy, setBusy] = useState(false);
  const [left, startCooldown] = useCooldown(location.state?.fresh ? 60 : 0);

  useEffect(() => {

    if (location.state?.password) window.history.replaceState({ ...window.history.state, usr: { email: location.state.email } }, "");
  }, [location.state]);

  async function onSubmit(e) {
    e.preventDefault();
    setError("");
    setInfo("");
    if (!email.trim()) return setError("Enter your email.");
    if (!/^\d{6}$/.test(code)) return setError("The code is 6 digits.");
    if (!password) return setError("Enter your password to finish signing in.");

    setBusy(true);
    try {
      await verifyEmail(email.trim().toLowerCase(), code, password);
      navigate("/", { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function onResend() {
    setError("");
    setInfo("");
    if (!email.trim()) return setError("Enter your email first.");
    try {
      await resendOtp(email.trim().toLowerCase());
      setInfo("A new code is on its way.");
      startCooldown(60);
    } catch (err) {
      setError(err.message);
      if (err.status === 429) startCooldown(60);
    }
  }

  return (
    <AuthLayout
      title="Check your email"
      subtitle="Enter the 6-digit code we sent. It expires in 10 minutes."
      footer={
        <>
          Wrong email? <Link to="/signup">Start again</Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate>
        <TextField
          id="email"
          label="Email"
          type="email"
          inputMode="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <div className="field">
          <label htmlFor="code">Verification code</label>
          <input
            id="code"
            name="code"
            className="code-input"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            placeholder="······"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            autoFocus
          />
        </div>
        {!location.state?.password && (
          <PasswordField
            id="password"
            label="Password"
            autoComplete="current-password"
            hint="The password you chose when signing up."
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        )}
        <Alert message={error || info} kind={error ? "error" : "success"} />
        <button className="btn primary" type="submit" disabled={busy}>
          {busy ? "Verifying…" : "Verify and continue"}
        </button>
        <button className="btn ghost" type="button" onClick={onResend} disabled={left > 0}>
          {left > 0 ? `Resend code in ${left}s` : "Resend code"}
        </button>
      </form>
    </AuthLayout>
  );
}

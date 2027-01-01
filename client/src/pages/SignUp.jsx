import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import AuthCard from "../components/AuthCard.jsx";
import { isUsernameTaken, signUp } from "../api/auth.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/;

export default function SignUp() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: "", email: "", username: "", password: "", confirm: "" });
  const [errors, setErrors] = useState({});
  const [nameStatus, setNameStatus] = useState("idle"); // idle | checking | taken | available
  const [submitting, setSubmitting] = useState(false);

  function onChange(e) {
    const { name, value } = e.target;
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((er) => ({ ...er, [name]: undefined, form: undefined }));
    if (name === "username") setNameStatus(USERNAME_RE.test(value.trim()) ? "checking" : "idle");
  }

  // live "username already exists" check, 500 ms after the user stops typing
  useEffect(() => {
    const name = form.username.trim();
    if (!USERNAME_RE.test(name)) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const taken = await isUsernameTaken(name);
        if (!cancelled) setNameStatus(taken ? "taken" : "available");
      } catch {
        if (!cancelled) setNameStatus("idle"); // the server checks again on submit
      }
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [form.username]);

  function validate() {
    const e = {};
    if (!form.name.trim()) e.name = "Enter your name";
    if (!EMAIL_RE.test(form.email.trim())) e.email = "Enter a valid email address";
    if (!USERNAME_RE.test(form.username.trim()))
      e.username = "3–20 characters: letters, numbers or underscore";
    else if (nameStatus === "taken") e.username = "Username already exists";
    if (form.password.length < 8) e.password = "At least 8 characters";
    if (form.confirm !== form.password) e.confirm = "Passwords do not match";
    return e;
  }

  async function onSubmit(ev) {
    ev.preventDefault();
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length || nameStatus === "checking") return;

    setSubmitting(true);
    try {
      await signUp({
        name: form.name.trim(),
        email: form.email.trim(),
        username: form.username.trim(),
        password: form.password,
      });
      navigate("/signin");
    } catch (err) {
      if (err.field === "username") setNameStatus("taken");
      setErrors({ [err.field || "form"]: err.message || "Could not create account" });
    } finally {
      setSubmitting(false);
    }
  }

  const usernameError = errors.username || (nameStatus === "taken" ? "Username already exists" : "");

  return (
    <AuthCard
      title="Sign up"
      footer={
        <>
          Already have an account? <Link to="/signin">Sign in</Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate>
        <div className="field">
          <label htmlFor="name">Name</label>
          <input
            id="name" name="name" autoComplete="name" maxLength={60}
            className={`input${errors.name ? " invalid" : ""}`}
            value={form.name} onChange={onChange}
          />
          {errors.name && <p className="msg error">{errors.name}</p>}
        </div>

        <div className="field">
          <label htmlFor="email">Email id</label>
          <input
            id="email" name="email" type="email" autoComplete="email"
            className={`input${errors.email ? " invalid" : ""}`}
            value={form.email} onChange={onChange}
          />
          {errors.email && <p className="msg error">{errors.email}</p>}
        </div>

        <div className="row">
          <div className="field">
            <label htmlFor="username">User Name</label>
            <input
              id="username" name="username" autoComplete="username"
              className={`input${usernameError ? " invalid" : ""}`}
              value={form.username} onChange={onChange}
            />
            {usernameError ? (
              <p className="msg error">{usernameError}</p>
            ) : nameStatus === "checking" ? (
              <p className="msg hint">Checking…</p>
            ) : nameStatus === "available" ? (
              <p className="msg ok">Username is available</p>
            ) : null}
          </div>

          <div className="field">
            <label htmlFor="password">Password</label>
            <input
              id="password" name="password" type="password" autoComplete="new-password"
              className={`input${errors.password ? " invalid" : ""}`}
              value={form.password} onChange={onChange}
            />
            {errors.password && <p className="msg error">{errors.password}</p>}
          </div>
        </div>

        <div className="field">
          <label htmlFor="confirm">Confirm Password</label>
          <input
            id="confirm" name="confirm" type="password" autoComplete="new-password"
            className={`input${errors.confirm ? " invalid" : ""}`}
            value={form.confirm} onChange={onChange}
          />
          {errors.confirm && <p className="msg error">{errors.confirm}</p>}
        </div>

        {errors.form && <p className="msg error center">{errors.form}</p>}
        <button className="btn-primary" disabled={submitting}>
          {submitting ? "Creating account…" : "Create account"}
        </button>
      </form>
    </AuthCard>
  );
}

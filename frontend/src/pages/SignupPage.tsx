import { useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router";

import { errorText } from "../api/client";
import { useAuth } from "../auth/authContext";
import { AuthCard } from "../components/AuthCard";
import { SlowServerHint } from "../components/SlowServerHint";
import { Button, ErrorMessage, TextField } from "../components/ui";

/** Matches UserCreate in backend/app/schemas.py. Checked here too, to answer without a request. */
const MIN_PASSWORD_LENGTH = 8;

export function SignupPage() {
  const { state, signup } = useAuth();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (state.status === "signed-in") {
    return <Navigate to="/" replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters long`);
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await signup(name, email, password);
    } catch (caught) {
      setError(errorText(caught));
      setSubmitting(false);
    }
  }

  return (
    <AuthCard title="Create an account">
      <form onSubmit={handleSubmit} className="space-y-4">
        <TextField
          label="Name"
          autoComplete="name"
          required
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="new-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <p className="-mt-2 text-xs text-slate-500">At least {MIN_PASSWORD_LENGTH} characters.</p>
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <Button type="submit" disabled={submitting} className="w-full">
          {submitting ? "Creating account…" : "Sign up"}
        </Button>
        {submitting && <SlowServerHint />}
      </form>
      <p className="mt-4 text-center text-sm text-slate-600">
        Already have an account?{" "}
        <Link to="/login" className="font-medium text-teal-700 hover:underline">
          Log in
        </Link>
      </p>
    </AuthCard>
  );
}

import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation } from "react-router";

import { errorText } from "../api/client";
import { useAuth } from "../auth/authContext";
import { AuthCard } from "../components/AuthCard";
import { SlowServerHint } from "../components/SlowServerHint";
import { Button, ErrorMessage, TextField } from "../components/ui";

/** Where to go after logging in: the page RequireAuth sent us away from, or the home page. */
function useReturnPath(): string {
  const location = useLocation();
  const from = (location.state as { from?: unknown } | null)?.from;
  return typeof from === "string" && from.startsWith("/") ? from : "/";
}

export function LoginPage() {
  const { state, login } = useAuth();
  const returnPath = useReturnPath();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (state.status === "signed-in") {
    return <Navigate to={returnPath} replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); // stop the browser from reloading the page
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password);
      // Logged in: the state change re-renders this page, and the <Navigate> above moves on.
    } catch (caught) {
      setError(errorText(caught));
      setSubmitting(false);
    }
  }

  return (
    <AuthCard title="Log in">
      <form onSubmit={handleSubmit} className="space-y-4">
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
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <Button type="submit" disabled={submitting} className="w-full">
          {submitting ? "Logging in…" : "Log in"}
        </Button>
        {submitting && <SlowServerHint />}
      </form>
      <p className="mt-4 text-center text-sm text-slate-600">
        New here?{" "}
        <Link to="/signup" className="font-medium text-teal-700 hover:underline">
          Create an account
        </Link>
      </p>
    </AuthCard>
  );
}

import { Alert } from "./Fields";

export const initials = (name = "") =>
  name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || "").join("") || "?";

export function Avatar({ name }) {
  return (
    <span className="avatar" aria-hidden="true">
      {initials(name)}
    </span>
  );
}

export const formatDate = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
};

export function Spinner() {
  return (
    <div className="center-pad" role="status" aria-label="Loading">
      <div className="spinner" />
    </div>
  );
}

export function LoadError({ error, onRetry }) {
  return (
    <div className="panel">
      <Alert message={error?.message || "Could not load this."} />
      {onRetry && (
        <button className="btn ghost small" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
import Picture from "./Picture.jsx";

export function PersonIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="8" r="4.2" fill="currentColor" />
      <path d="M3.5 22c0-5 3.8-8 8.5-8s8.5 3 8.5 8z" fill="currentColor" />
    </svg>
  );
}

export function UserAvatar({ user, className = "" }) {
  return (
    <span className={`face ${className}`}>
      <Picture path={user.has_avatar ? `/users/${user.id}/avatar` : null} fallback={<PersonIcon />} />
    </span>
  );
}

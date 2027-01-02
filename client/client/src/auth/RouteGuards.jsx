import { useEffect, useState } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "./AuthContext";

export function Splash({ overlay = false, tagline = "Apna group, apna hisaab." }) {
  const [percent, setPercent] = useState(12);

  useEffect(() => {
    const id = setInterval(() => {
      setPercent((p) => {
        if (p >= 96) return 96;
        const step = p < 55 ? 9 : p < 82 ? 4 : 1;
        return Math.min(96, p + step);
      });
    }, 80);
    return () => clearInterval(id);
  }, []);

  return (
    <div
      className={`splash${overlay ? " splash-overlay" : ""}`}
      role="status"
      aria-label={`Setting up Kharcha Club ${percent}%`}
    >
      <div className="splash-card">
        <div className="splash-logo-wrap">
          <span className="splash-ring" aria-hidden="true" />
          <span className="splash-ring splash-ring-outer" aria-hidden="true" />
          <img
            src="/main%20logo.png"
            alt="Kharcha Club — Apna group, apna hisaab."
            className="splash-logo"
          />
        </div>
        <div className="splash-brand-text">
          <strong className="splash-title">Kharcha Club</strong>
          <span className="splash-tagline">{tagline}</span>
        </div>
        <div className="splash-progress-wrap">
          <div className="splash-progress-track" aria-hidden="true">
            <div
              className="splash-progress-fill"
              style={{ width: `${percent}%` }}
            />
          </div>
          <span className="splash-percent">{percent}%</span>
        </div>
      </div>
    </div>
  );
}

export function RequireAuth() {
  const { user, booting } = useAuth();
  const location = useLocation();
  if (booting) return <Splash />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

export function PublicOnly() {
  const { user, booting } = useAuth();
  if (booting) return <Splash />;
  if (user) return <Navigate to="/" replace />;
  return <Outlet />;
}

export function HomeRoute({ landing, shell }) {
  const { user, booting } = useAuth();
  if (booting) return <Splash />;
  return user ? shell : landing;
}

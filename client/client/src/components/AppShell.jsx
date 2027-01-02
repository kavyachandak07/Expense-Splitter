import { useCallback, useEffect, useState } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { Logo } from "./AuthLayout";
import OfflineBanner from "./OfflineBanner";
import { Avatar } from "./Bits";
import { useAuth } from "../auth/AuthContext";
import { listMyInvites } from "../api/groups";
import { startRealtime } from "../api/realtime";
import useLive from "../hooks/useLive";
import "./shell.css";

function CalcIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="5" y="3" width="14" height="18" rx="2" />
      <path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01" />
    </svg>
  );
}

function BellIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  );
}

export default function AppShell() {
  const { user } = useAuth();
  const location = useLocation();
  const [count, setCount] = useState(0);
  const [live, setLive] = useState(true);

  const refreshCount = useCallback(async () => {
    try {
      setCount((await listMyInvites()).length);
    } catch {

    }
  }, []);

  useEffect(() => {
    refreshCount();
  }, [refreshCount, location.pathname]);

  useEffect(() => {
    const stop = startRealtime();
    const onStatus = (e) => setLive(e.detail.online);
    window.addEventListener("realtime-status", onStatus);
    return () => {
      stop();
      window.removeEventListener("realtime-status", onStatus);
    };
  }, []);

  useLive(refreshCount, { types: ["invites"] });

  useEffect(() => {
    window.addEventListener("invites-changed", refreshCount);
    return () => window.removeEventListener("invites-changed", refreshCount);
  }, [refreshCount]);

  return (
    <div className="app-shell">
      <OfflineBanner />
      <header className="topbar">
        <Logo />
        <nav className="topbar-actions" aria-label="Account">
          <span className={`live-dot ${live ? "on" : "off"}`} role="status" title={live ? "Live: changes appear automatically" : "Reconnecting…"}>
            <span className="sr-only">{live ? "Live updates on" : "Reconnecting"}</span>
          </span>
            <Link to="/calculator" className="icon-btn" aria-label="Split a bill" title="Split a bill">
            <CalcIcon />
          </Link>
          <Link to="/invites" className="icon-btn" aria-label={count ? `Invites, ${count} waiting` : "Invites"}>
            <BellIcon />
            {count > 0 && <span className="count-badge">{count > 9 ? "9+" : count}</span>}
          </Link>
          <Link to="/profile" className="icon-btn" aria-label="Profile and settings">
            <Avatar name={user?.name} />
          </Link>
        </nav>
      </header>
      <main className="content">
        <Outlet />
      </main>
    </div>
  );
}
import { useState } from "react";
import InstallApp from "../components/InstallApp";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { getTheme, setTheme } from "../theme";
import "../components/profile.css";
import UpiPanel from "../components/expenses/UpiPanel";
import NameEditor from "../components/profile/NameEditor";
import ReminderToggle from "../components/profile/ReminderToggle";

const IMG = {
  upi: "upi.webp",
  wallet: "profile wallet.webp",
  bell: "bell.webp",
};

const hide = (e) => (e.currentTarget.style.display = "none");

const svgProps = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true };

const THEMES = [
  ["system", "Match my device", <path key="a" d="M3 5h18v11H3zM8 21h8M12 16v5" />],
  ["light", "Light", <path key="a" d="M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm0-15v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />],
  ["dark", "Dark", <path key="a" d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />],
];

export default function Profile() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [theme, setThemeState] = useState(getTheme());
  const [busy, setBusy] = useState(false);

  function choose(value) {
    setTheme(value);
    setThemeState(value);
  }

  async function onLogout() {
    setBusy(true);
    await logout();
    navigate("/login", { replace: true });
  }

  const initial = (user?.name || "?").trim()[0]?.toUpperCase() || "?";

  return (
    <div className="pf">
      <aside className="pf-art" aria-hidden="true">
        <p className="pf-script">
          <span>Keep the</span>
          <span>accounts balanced!</span>
        </p>
        <svg className="pf-scribble" viewBox="0 0 250 22" fill="none">
          <path d="M4 16C70 4 150 4 246 6" stroke="#f5b83d" strokeWidth="4" strokeLinecap="round" />
        </svg>
        <img className="pf-wallet" src={IMG.wallet} alt="" onError={hide} />
      </aside>

      <div className="pf-main">
        <Link to="/" className="pf-back">
          <svg {...svgProps}>
            <path d="M19 12H5m6-6-6 6 6 6" />
          </svg>
          All Groups
        </Link>
        <h1>Profile</h1>

        <section className="pf-card" aria-label="Account">
          <div className="pf-id">
            <div className="pf-avatar" aria-hidden="true">{initial}</div>
            <div className="pf-who">
              <strong>{user?.name}</strong>
              <span>{user?.email}</span>
            </div>
          </div>
          <NameEditor />
        </section>

        <UpiPanel
          showMyQr 
          art={IMG.upi}
          icon={
            <svg {...svgProps}>
              <path d="M3 8l4 4 5-7 5 7 4-4-2 11H5Z" />
            </svg>
          }
        />

        <InstallApp />
        <section className="pf-card" aria-labelledby="theme-h">
          <h2 id="theme-h">
            <svg {...svgProps}>
              <path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.5-.8 1.2-1.6-.4-1 .2-2.1 1.4-2.1H17a4 4 0 0 0 4-4c0-5-4-10.3-9-10.3Z" />
              <path d="M7.5 11h.01M10 7.5h.01M14.5 7.5h.01" />
            </svg>
            Appearance
          </h2>
          <div className="pf-seg" role="radiogroup" aria-label="Theme">
            {THEMES.map(([value, label, icon]) => (
              <button key={value} type="button" role="radio" aria-checked={theme === value} className={theme === value ? "on" : ""} onClick={() => choose(value)}>
                <svg {...svgProps}>{icon}</svg>
                {label}
              </button>
            ))}
          </div>
        </section>
                <section className="pf-card" aria-labelledby="rem-h">
          <h2 id="rem-h">
            <svg {...svgProps}>
              <path d="M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Zm0 1 8 5.5L20 7" />
            </svg>
            Monthly reminder
          </h2>
          <ReminderToggle />
        </section>
        <section className="pf-card" aria-labelledby="live-h">
          <h2 id="live-h">
            <svg {...svgProps}>
              <path d="M5 20V10M12 20V4M19 20v-7" />
            </svg>
            Live updates
          </h2>
          <div className="pf-live">
            <img src={IMG.bell} alt="" onError={hide} />
            <p>
              The dot at the top of the screen is <strong>green</strong> when changes from your friends appear instantly, and <strong>amber</strong> while it reconnects.
            </p>
          </div>
        </section>

        <button className="pf-logout" onClick={onLogout} disabled={busy}>
          <svg {...svgProps}>
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
          </svg>
          {busy ? "Logging out…" : "Log out"}
        </button>
      </div>
    </div>
  );
}

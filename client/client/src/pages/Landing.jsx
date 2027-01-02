import { useState } from "react";
import InstallApp from "../components/InstallApp";
import { Link } from "react-router-dom";

const IMG = {
  logo: "main logo.png",
  building: "/main building.webp",

  hero: "/landing page.webp",
};

function hideOnError(e) {
  e.currentTarget.style.display = "none";
}

function HeroVisual() {
  const [heroOk, setHeroOk] = useState(true);

  if (heroOk) {
    return (
      <div className="ln-visual">
        <img
          src={IMG.hero}
          alt="Kharcha Club group expense preview"
          className="ln-hero-img"
          onError={() => setHeroOk(false)}
          draggable="false"
        />
      </div>
    );
  }

  return (
    <div className="ln-visual">
      <div className="ln-mockup">
        <div className="ln-toast">
          <span className="ln-toast-ico" aria-hidden="true">✓</span>
          <span>You&apos;re all set!</span>
        </div>
        <div className="ln-phone">
          <div className="ln-phone-head">
            <span className="ln-trip-badge" aria-hidden="true">🌴</span>
            <strong>Trip to Goa</strong>
          </div>
          <ul className="ln-trip-list">
            <li>
              <span className="ln-av v1">H</span>
              <span className="ln-bar" />
              <b>₹800</b>
            </li>
            <li>
              <span className="ln-av v2">R</span>
              <span className="ln-bar" />
              <b>₹600</b>
            </li>
            <li>
              <span className="ln-av v3">A</span>
              <span className="ln-bar" />
              <b>₹600</b>
            </li>
          </ul>
        </div>
        <div className="ln-stage" aria-hidden="true" />
      </div>
    </div>
  );
}

const FEATURES = [
  {
    title: "Create Groups",
    desc: "Trips, Hostel, or more",
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <circle cx="9" cy="8.5" r="3" />
        <path d="M3.5 18.5c.6-3 2.8-4.5 5.5-4.5s4.9 1.5 5.5 4.5z" />
        <circle cx="16.5" cy="9.5" r="2.3" opacity=".8" />
        <path d="M16 14.2c2.2.2 3.8 1.4 4.3 3.8h-3.6c-.2-1.4-.7-2.7-1.6-3.7.3-.1.6-.1.9-.1z" opacity=".8" />
      </svg>
    ),
  },
  {
    title: "Track Expenses",
    desc: "In real-time",
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <rect x="4" y="13" width="4" height="7" rx="1.2" />
        <rect x="10" y="9" width="4" height="11" rx="1.2" />
        <rect x="16" y="5" width="4" height="15" rx="1.2" />
      </svg>
    ),
  },
  {
    title: "Settle Fairly",
    desc: "No more awkward maths",
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 2.5 4.5 5.8v5.5c0 4.9 3.2 9.4 7.5 10.7 4.3-1.3 7.5-5.8 7.5-10.7V5.8L12 2.5zm-1.1 12.6-3-3 1.3-1.3 1.7 1.7 4.1-4.1 1.3 1.3-5.4 5.4z" />
      </svg>
    ),
  },
];

export default function Landing() {
  return (
    <main className="au au-landing">
      <div className="au-bg" aria-hidden="true">
        <svg className="au-rings" viewBox="0 0 400 400" fill="none">
          {[60, 100, 140, 180, 220].map((r) => (
            <circle key={r} cx="400" cy="0" r={r} stroke="currentColor" strokeWidth="1" />
          ))}
        </svg>
        <svg className="au-waves" viewBox="0 0 1440 220" preserveAspectRatio="none">
          <path d="M0 120C240 40 420 190 720 120S1200 40 1440 110V220H0Z" fill="currentColor" opacity=".10" />
          <path d="M0 160C260 90 480 220 760 160S1220 100 1440 150V220H0Z" fill="currentColor" opacity=".14" />
        </svg>
        <img className="au-building" src={IMG.building} alt="" onError={hideOnError} />
      </div>

      <div className="ln-wrap">
        <header className="ln-header">
          <Link to="/" className="ln-brand" aria-label="Kharcha Club home">
            <img src={IMG.logo} alt="" className="ln-logo" onError={hideOnError} />
            <span className="ln-brand-text">
              <strong>Kharcha Club</strong>
              <small>Dosti Apni, Hisaab Apna.</small>
            </span>
          </Link>
        </header>
        <InstallApp dismissible />

        <section className="ln-hero">
          <div className="ln-copy">
            <span className="ln-pill">
              <span className="ln-sparkle" aria-hidden="true">✦</span> Group Expense Tracker
            </span>

            <h1 className="ln-title">
              Plan. Split. <span>Enjoy.</span>
            </h1>

            <p className="ln-sub">
              Manage group expenses effortlessly with Kharcha Club.
            </p>

            <div className="ln-cta">
              <Link to="/signup" className="au-btn ln-signup-btn">
                Get Started <span aria-hidden="true">→</span>
              </Link>
              <Link to="/login" className="ln-login-btn">
                Already have an account? <span>Log in</span>
              </Link>
            </div>
          </div>

          <HeroVisual />
        </section>

        <section className="ln-cards" aria-label="Highlights">
          {FEATURES.map((f) => (
            <div key={f.title} className="ln-card">
              <span className="ln-card-ico">{f.icon}</span>
              <div>
                <h2>{f.title}</h2>
                <p>{f.desc}</p>
              </div>
            </div>
          ))}
        </section>
      </div>
    </main>
  );
}

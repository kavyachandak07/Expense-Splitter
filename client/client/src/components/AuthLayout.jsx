import { useId, useState } from "react";
import { Link } from "react-router-dom";

const IMG = {
  logo: "/main logo.png",
  building: "/main building.webp",
};

function hideOnError(e) {
  e.currentTarget.style.display = "none";
}

function WalletMark({ size = 30 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <linearGradient id="wm" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8b72f0" />
          <stop offset="1" stopColor="#5b3fd0" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#wm)" />
      <path d="M8 11.5A2.5 2.5 0 0 1 10.5 9H22a1 1 0 0 1 0 2H10.5a.5.5 0 0 0 0 1H23a1.5 1.5 0 0 1 1.5 1.5V22a2 2 0 0 1-2 2h-12A2.5 2.5 0 0 1 8 21.5Z" fill="#fff" />
      <circle cx="20.5" cy="17.5" r="1.5" fill="#f5b83d" />
    </svg>
  );
}

export function Logo() {
  const [imgOk, setImgOk] = useState(true);
  return (
    <Link to="/" className="brand" aria-label="Kharcha Club home">
      {imgOk ? (
        <img
          src="/main logo.png"
          alt=""
          width="44"
          height="44"
          style={{ width: 44, height: 44, objectFit: "contain" }}
          onError={() => setImgOk(false)}
        />
      ) : (
        <svg width="36" height="36" viewBox="0 0 32 32" aria-hidden="true">
          <rect width="32" height="32" rx="9" fill="#7357e8" />
          <path d="M8 11.5A2.5 2.5 0 0 1 10.5 9H22a1 1 0 0 1 0 2H10.5a.5.5 0 0 0 0 1H23a1.5 1.5 0 0 1 1.5 1.5V22a2 2 0 0 1-2 2h-12A2.5 2.5 0 0 1 8 21.5Z" fill="#fff" />
        </svg>
      )}
      <span className="brand-text">
        <b>Kharcha Club</b>
        <small>Dosti Apni, Hisaab Apna.</small>
      </span>
    </Link>
  );
}

const ICONS = {
  mail: <path d="M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Zm0 1 8 5.5L20 7" />,
  lock: <path d="M7 11V8a5 5 0 0 1 10 0v3M6 11h12a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1Z" />,
  user: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0" />,
};

function Icon({ name }) {
  return (
    <svg className="au-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}

export function AuthField({ id, label, icon = "mail", hint, ...inputProps }) {
  return (
    <div className="au-field">
      <label htmlFor={id}>{label}</label>
      <div className="au-input">
        <Icon name={icon} />
        <input id={id} name={id} {...inputProps} />
      </div>
      {hint && <p className="au-hint">{hint}</p>}
    </div>
  );
}

export function AuthPasswordField({ id, label, hint, children, ...inputProps }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="au-field">
      <label htmlFor={id}>{label}</label>
      <div className="au-input">
        <Icon name="lock" />
        <input id={id} name={id} type={shown ? "text" : "password"} {...inputProps} />
        <button type="button" className="au-show" onClick={() => setShown((s) => !s)} aria-pressed={shown}>
          {shown ? "Hide" : "Show"}
        </button>
      </div>
      {hint && <p className="au-hint">{hint}</p>}
      {children}
    </div>
  );
}

export default function AuthLayout({ title, subtitle, children, footer, cardLogo = IMG.logo }) {
  const uid = useId();
  const [cardLogoOk, setCardLogoOk] = useState(true);
  return (
    <main className="au" aria-labelledby={uid}>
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

      <section className="au-brand">
        <img className="au-biglogo" src={IMG.logo} alt="" onError={hideOnError} />
        <h2 className="au-name">
          Kharcha <span>Club</span>
        </h2>
        <svg className="au-underline" viewBox="0 0 120 10" aria-hidden="true">
          <path d="M2 6C30 1 60 9 118 3" fill="none" stroke="#f5b83d" strokeWidth="3.5" strokeLinecap="round" />
        </svg>
        <p className="au-tag">Dosti Apni, Hisaab Apna.</p>
      </section>

      <div className="au-card">
        <header className="au-cardhead">
          {cardLogoOk ? (
            <img
              src={cardLogo}
              alt=""
              width="38"
              height="38"
              style={{ width: 38, height: 38, objectFit: "contain" }}
              onError={() => setCardLogoOk(false)}
            />
          ) : (
            <WalletMark size={38} />
          )}
          <div>
            <strong>Kharcha Club</strong>
            <small>Split. Track. Settle.</small>
          </div>
        </header>
        <hr className="au-rule" />
        <h1 id={uid}>{title}</h1>
        {subtitle && <p className="au-sub">{subtitle}</p>}
        {children}
        {footer && <p className="au-footer">{footer}</p>}
      </div>
    </main>
  );
}

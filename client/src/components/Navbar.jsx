import { useLayoutEffect, useRef, useState, useEffect } from "react";
import { NavLink, Link, useLocation } from "react-router-dom";
import Logo from "./Logo.jsx";

const LINKS = [
  { to: "/home", label: "Home", key: "home" },
  { to: "/add", label: "Add Expense", key: "add", isAdd: true },
  { to: "/groups", label: "Groups", key: "groups" },
];

export default function Navbar() {
  const { pathname } = useLocation();
  const listRef = useRef(null);
  const labelRefs = useRef({});            // key -> label <span>
  const [line, setLine] = useState({ x: 0, w: 0, visible: false });

  const activeKey = LINKS.find((l) => !l.isAdd && pathname.startsWith(l.to))?.key ?? null;

  // measure the active label and move the glass line under it
  const measure = () => {
    const label = labelRefs.current[activeKey];
    const list = listRef.current;
    if (!label || !list) {
      setLine((s) => ({ ...s, visible: false }));   // e.g. on the profile page
      return;
    }
    const l = label.getBoundingClientRect();
    const b = list.getBoundingClientRect();
    setLine({ x: l.left - b.left, w: l.width, visible: true });
  };

  useLayoutEffect(measure, [activeKey]);

  useEffect(() => {
    window.addEventListener("resize", measure);
    document.fonts?.ready.then(measure);             // re-measure once Poppins loads
    return () => window.removeEventListener("resize", measure);
  }, [activeKey]);

  return (
    <header className="nav-wrap">
      <nav className="nav glass" aria-label="Main">
        <Link to="/home" className="brand" aria-label="Expense Splitter home">
          <Logo />
          <span className="brand-text">
            Expense
            <br />
            Splitter
          </span>
        </Link>

        <ul className="links" ref={listRef}>
          {LINKS.map(({ to, label, key, isAdd }) => (
            <li key={key}>
              <NavLink to={to} className={({ isActive }) => `link${isAdd ? " link-add" : ""}${isActive ? " active" : ""}`}>
                {isAdd && (
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M12 3v18M3 12h18" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
                  </svg>
                )}
                <span ref={(el) => (labelRefs.current[key] = el)}>{label}</span>
              </NavLink>
            </li>
          ))}

          <span
            className={`indicator${line.visible ? " ready" : ""}`}
            style={{ width: line.w, transform: `translateX(${line.x}px)` }}
            aria-hidden="true"
          />
        </ul>

        <NavLink to="/profile" className={({ isActive }) => `avatar${isActive ? " active" : ""}`} aria-label="Profile">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="8" r="4.2" fill="currentColor" />
            <path d="M3.5 22c0-5 3.8-8 8.5-8s8.5 3 8.5 8z" fill="currentColor" />
          </svg>
        </NavLink>
      </nav>
    </header>
  );
}

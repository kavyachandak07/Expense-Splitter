import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { getBalances, getSettlePlan, listExpenses, listSettlements } from "../api/expenses";
import { listGroups } from "../api/groups";
import { formatMoney } from "../api/money";
import { timeAgo } from "../api/time";
import useLoad from "../hooks/useLoad";
import useLive from "../hooks/useLive";
import { LoadError } from "../components/Bits";
import { Splash } from "../auth/RouteGuards";

const IMG = { friends: "friends.webp", wallet: "/side%20logo.png" };

const reduced = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function useCountUp(target, ms = 900) {
  const [value, setValue] = useState(reduced() ? target : 0);
  const from = useRef(0);
  useEffect(() => {
    if (reduced()) return setValue(target);
    const start = performance.now();
    const begin = from.current;
    let raf;
    const tick = (now) => {
      const t = Math.min(1, (now - start) / ms);
      const v = Math.round(begin + (target - begin) * (1 - Math.pow(1 - t, 4)));
      setValue(v);
      from.current = v;
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return value;
}

const store = {
  get: (k, d) => {
    try {
      return localStorage.getItem(k) || d;
    } catch {
      return d;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch {

    }
  },
};

const TILES = ["t0", "t1", "t2", "t3", "t4", "t5"];
const hashOf = (id) => [...String(id)].reduce((a, c) => a + c.charCodeAt(0), 0);
const initials = (name = "") =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "?";
const cap = (s = "") => s.charAt(0).toUpperCase() + s.slice(1);

function Img({ src, className, alt = "" }) {
  const [ok, setOk] = useState(true);
  if (!ok) return null;
  return <img src={src} alt={alt} className={className} onError={() => setOk(false)} draggable="false" />;
}

const Icon = {
  plus: <path d="M12 5v14M5 12h14" />,
  calc: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01" /></>,
  refresh: <><path d="M20 12a8 8 0 1 1-2.3-5.7" /><path d="M20 4v5h-5" /></>,
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  groups: <><circle cx="9" cy="8" r="3.2" /><path d="M3 19c.6-3.2 3-5 6-5s5.4 1.8 6 5" /><circle cx="17" cy="9" r="2.4" /><path d="M16.5 14.2c2.4.1 4 1.5 4.5 4.3" /></>,
  receipt: <><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path d="M9 8h6M9 12h6" /></>,
  hand: <><path d="M3 12l5-3 4 2 4-2 5 3" /><path d="M8 9l-3 6 4 3 3-2 3 2 4-3-3-6" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  grid: <><rect x="4" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" /><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" /></>,
  list: <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />,
  pulse: <path d="M3 12h4l2-6 4 12 2-6h6" />,
  star: <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" />,
  up: <path d="M12 19V6M6 12l6-6 6 6" />,
  down: <path d="M12 5v13M6 12l6 6 6-6" />,
  check: <path d="m5 12 5 5 9-10" />,
};
const Svg = ({ d, className }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    {Icon[d]}
  </svg>
);

function Banner({ user, onRefresh, spinning }) {
  const first = cap(user?.name?.split(" ")[0] || "there");
  return (
    <section className="dx-banner" aria-label="Welcome">
      <div className="dx-banner-copy">
        <span className="dx-pill">
          <i className="dx-dot" aria-hidden="true" /> Welcome back!
        </span>
        <h1>
          Hey <span className="dx-name">{first}!</span> <span className="dx-wave" aria-hidden="true">👋</span>
        </h1>
        <p className="dx-tag">
          Keep the accounts balanced!
          <svg viewBox="0 0 160 12" className="dx-stroke" aria-hidden="true">
            <path d="M3 8 C 40 1, 90 1, 157 6" />
          </svg>
        </p>
        <div className="dx-actions">
          <Link to="/groups/new" className="dx-btn gold">
            <Svg d="plus" /> New group
          </Link>
          <Link to="/calculator" className="dx-btn soft">
            <Svg d="calc" /> Split a bill
          </Link>
          <button className={`dx-btn icon ${spinning ? "spin" : ""}`} onClick={onRefresh} aria-label="Refresh" title="Refresh">
            <Svg d="refresh" />
          </button>
        </div>
      </div>
      <Img src={IMG.friends} className="dx-friends" />
    </section>
  );
}

function Stat({ icon, label, value, to, tone = "violet", onClick }) {
  const body = (
    <>
      <span className={`dx-ico ${tone}`}>
        <Svg d={icon} />
      </span>
      <span className="dx-stat-label">{label}</span>
      <span className="dx-stat-row">
        <strong className="dx-stat-value">{value}</strong>
        <span className="dx-go" aria-hidden="true">
          <Svg d="arrow" />
        </span>
      </span>
    </>
  );
  return to ? (
    <Link to={to} className="dx-stat">
      {body}
    </Link>
  ) : (
    <button className="dx-stat" onClick={onClick}>
      {body}
    </button>
  );
}

function BalanceCard({ loaded, net, pay, get }) {
  const shown = useCountUp(Math.abs(net));
  const state = !loaded ? "load" : net > 0 ? "get" : net < 0 ? "pay" : "even";
  return (
    <section className="dx-balance" aria-label="Your balance">
      <span className="dx-wallet" aria-hidden="true">
        <Img src={IMG.wallet} className="dx-wallet-img" />
        <svg viewBox="0 0 48 48" className="dx-wallet-fallback">
          <rect x="6" y="12" width="36" height="26" rx="7" />
          <path d="M6 20h36" />
          <circle cx="33" cy="29" r="2.6" />
        </svg>
      </span>
      <span className="dx-bal-main">
        <span className="dx-stat-label">Your balance</span>
        <strong className="dx-bal-value" aria-live="polite">
          {loaded ? `${net < 0 ? "-" : ""}${formatMoney(shown)}` : "₹ — — —"}
        </strong>
        <span className="dx-bal-sub">
          {loaded && `To receive ${formatMoney(get)} · To pay ${formatMoney(pay)}`}
        </span>
      </span>
      <span className={`dx-credit ${state}`}>
        <span className="dx-credit-ico" aria-hidden="true">
          <Svg d={state === "pay" ? "down" : state === "get" ? "up" : "check"} />
        </span>
        <span>{state === "get" ? "You’re in credit!" : state === "pay" ? "You need to pay" : state === "even" ? "All settled" : "Adding up…"}</span>
      </span>
    </section>
  );
}

function GroupCard({ group, info, view }) {
  const net = info?.net;
  const ask = info?.ask || 0;
  const tile = TILES[hashOf(group.id) % TILES.length];
  return (
    <li className={`dx-gc ${view}`}>
      <Link to={`/groups/${group.id}`} className={`dx-gc-link ${net > 0 ? "get" : net < 0 ? "pay" : ""}`}>
        <span className={`dx-tile ${tile}`} aria-hidden="true">
          {initials(group.name)}
        </span>
        <span className="dx-gc-main">
          <span className="dx-gc-name">
            {group.name}
            {group.isOwner && <span className="dx-chip gold">Owner</span>}
          </span>
          <span className="dx-gc-sub">
            {group.memberCount === 1 ? "1 member" : `${group.memberCount} members`}
            {group.description ? ` · ${group.description}` : ""}
          </span>
          {ask > 0 && <span className="dx-chip amber">{ask === 1 ? "1 payment to confirm" : `${ask} payments to confirm`}</span>}
        </span>
        <span className="dx-gc-end">
          {net === undefined ? (
            <span className="dx-shim w60" />
          ) : net > 0 ? (
            <span className="dx-chip green big">You get {formatMoney(net)}</span>
          ) : net < 0 ? (
            <span className="dx-chip red big">You pay {formatMoney(-net)}</span>
          ) : (
            <span className="dx-chip violet big">Settled up</span>
          )}
          <span className="dx-go" aria-hidden="true">
            <Svg d="arrow" />
          </span>
        </span>
      </Link>
    </li>
  );
}

function Activity({ items, loading }) {
  return (
    <aside className="dx-panel dx-activity" aria-labelledby="dx-act-h">
      <h2 id="dx-act-h">
        <Svg d="pulse" className="dx-h-ico" /> Recent activity
      </h2>
      {loading && !items ? (
        <ul className="dx-feed">
          {[0, 1, 2].map((i) => (
            <li key={i} className="dx-feed-item">
              <span className="dx-shim round" />
              <span className="dx-feed-main">
                <span className="dx-shim w70" />
                <span className="dx-shim w40" />
              </span>
            </li>
          ))}
        </ul>
      ) : !items || items.length === 0 ? (
        <p className="dx-muted">Nothing yet. New expenses and payments will show up here.</p>
      ) : (
        <ul className="dx-feed">
          {items.map((a) => (
            <li key={a.key} className="dx-feed-item">
              <span className={`dx-av ${TILES[hashOf(a.who) % TILES.length]}`} aria-hidden="true">
                {initials(a.who)}
              </span>
              <span className="dx-feed-main">
                <span className="dx-feed-title">{a.title}</span>
                <span className="dx-feed-sub">
                  {a.group} · {timeAgo(a.at)}
                </span>
              </span>
              <strong className={`dx-feed-amt ${a.tone}`}>{a.amount}</strong>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}

function Empty() {
  return (
    <div className="dx-empty">
      <svg viewBox="0 0 160 120" aria-hidden="true" className="dx-empty-art">
        <rect x="18" y="62" width="124" height="14" rx="7" className="e-beam" />
        <circle cx="80" cy="69" r="9" className="e-pivot" />
        <g className="e-left"><circle cx="42" cy="44" r="16" className="e-coin pay" /><text x="42" y="50" textAnchor="middle">₹</text></g>
        <g className="e-right"><circle cx="118" cy="44" r="16" className="e-coin get" /><text x="118" y="50" textAnchor="middle">₹</text></g>
      </svg>
      <h3>Start your first group</h3>
      <p>Add friends for a trip, a flat or a night out. Everyone sees who paid and who needs to pay, live.</p>
      <Link to="/groups/new" className="dx-btn gold">
        <Svg d="plus" /> Create a group
      </Link>
    </div>
  );
}

const FILTERS = [
  ["all", "All"],
  ["get", "To receive"],
  ["pay", "To pay"],
  ["even", "Settled"],
  ["owner", "Owner"],
];

export default function GroupsList() {
  const { user } = useAuth();
  const { data: groups, error, loading, reload } = useLoad(() => listGroups(user.id), [user.id]);
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState(() => store.get("dx-sort", "balance"));
  const [view, setView] = useState(() => store.get("dx-view", "grid"));
  const [search, setSearch] = useState("");
  const [spinning, setSpinning] = useState(false);
  const [initialReady, setInitialReady] = useState(false);
  const searchRef = useRef(null);

  const ids = groups ? groups.map((g) => g.id).join(",") : "";

  const { data: info, loading: infoLoading, reload: reloadInfo } = useLoad(async () => {
    if (!groups) return null;
    const out = {};
    if (groups.length === 0) return out;
    const results = await Promise.allSettled(groups.map((g) => Promise.all([getBalances(g.id), getSettlePlan(g.id).catch(() => null)])));
    results.forEach((r, i) => {
      if (r.status !== "fulfilled") return;
      const [bal, plan] = r.value;
      const mine = (plan?.pending || []).filter((p) => p.canConfirm || p.canCancel);
      out[groups[i].id] = {
        net: bal.me?.net ?? 0,
        spent: bal.totalSpent || 0,
        ask: (plan?.pending || []).filter((p) => p.canConfirm).length,
        waiting: mine.reduce((a, p) => a + p.amount, 0),
        meId: bal.me?.memberId,
      };
    });
    return out;
  }, [ids]);

  useEffect(() => {
    if (initialReady) return;
    if (error) {
      setInitialReady(true);
      return;
    }
    if (!loading && groups !== null) {
      if (groups.length === 0 || (info !== null && !infoLoading)) {
        setInitialReady(true);
      }
    }
  }, [initialReady, error, loading, groups, info, infoLoading]);

  const { data: feed, reload: reloadFeed } = useLoad(async () => {
    if (!groups || groups.length === 0) return [];
    const parts = await Promise.allSettled(
      groups.slice(0, 8).map(async (g) => {
        const [ex, st] = await Promise.all([listExpenses(g.id, { limit: 5 }), listSettlements(g.id, { limit: 5, status: "CONFIRMED" })]);
        return { g, ex: ex.expenses, st: st.settlements };
      })
    );
    const items = [];
    parts.forEach((p) => {
      if (p.status !== "fulfilled") return;
      const { g, ex, st } = p.value;
      ex.forEach((e) =>
        items.push({ key: `e-${e.id}`, at: e.createdAt, who: e.paidBy.name, group: g.name, title: `${e.paidBy.name} paid for ${e.description}`, amount: formatMoney(e.amount), tone: "" })
      );
      st.forEach((s) =>
        items.push({ key: `s-${s.id}`, at: s.createdAt || s.settledAt, who: s.from.name, group: g.name, title: `${s.from.name} paid ${s.to.name}`, amount: formatMoney(s.amount), tone: "green" })
      );
    });
    return items.sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 7);
  }, [ids]);

  const refreshAll = () => {
    setSpinning(true);
    reload();
    reloadInfo();
    reloadFeed();
    setTimeout(() => setSpinning(false), 900);
  };
  useLive(
    () => {
      reload();
      reloadInfo();
      reloadFeed();
    },
    { types: ["group", "invites"] }
  );

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "")) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const loaded = Boolean(groups && info);
  const values = info ? Object.values(info) : [];
  const get = values.filter((v) => v.net > 0).reduce((a, v) => a + v.net, 0);
  const pay = values.filter((v) => v.net < 0).reduce((a, v) => a - v.net, 0);
  const spent = values.reduce((a, v) => a + v.spent, 0);
  const waiting = values.reduce((a, v) => a + v.waiting, 0);
  const net = get - pay;

  const kindOf = (g) => {
    const n = info?.[g.id]?.net;
    return n === undefined ? "all" : n > 0 ? "get" : n < 0 ? "pay" : "even";
  };
  const counts = useMemo(() => {
    const c = { all: 0, get: 0, pay: 0, even: 0, owner: 0 };
    (groups || []).forEach((g) => {
      c.all++;
      const k = kindOf(g);
      if (c[k] !== undefined && k !== "all") c[k]++;
      if (g.isOwner) c.owner++;
    });
    return c;

  }, [groups, info]);

  const shown = useMemo(() => {
    if (!groups) return [];
    const q = search.trim().toLowerCase();
    const list = groups.filter((g) => {
      const okFilter = filter === "all" || (filter === "owner" ? g.isOwner : kindOf(g) === filter);
      return okFilter && (!q || g.name.toLowerCase().includes(q));
    });
    const by = {
      balance: (a, b) => Math.abs(info?.[b.id]?.net || 0) - Math.abs(info?.[a.id]?.net || 0),
      name: (a, b) => a.name.localeCompare(b.name),
      members: (a, b) => b.memberCount - a.memberCount,
    }[sort];
    return list.sort((a, b) => (info?.[b.id]?.ask || 0) - (info?.[a.id]?.ask || 0) || by(a, b));

  }, [groups, info, filter, search, sort]);

  if (!initialReady) {
    return <Splash overlay tagline="Setting up your balances…" />;
  }

  return (
    <div className="dx">
      <Banner user={user} onRefresh={refreshAll} spinning={spinning} />

      <div className="dx-stats">
        <BalanceCard loaded={loaded} net={net} pay={pay} get={get} />
        <Stat icon="groups" label="My groups" value={groups ? groups.length : "—"} onClick={() => document.getElementById("dx-groups")?.scrollIntoView({ behavior: "smooth" })} />
        <Stat icon="receipt" label="Total expenses" value={loaded ? formatMoney(spent) : "—"} onClick={() => document.getElementById("dx-groups")?.scrollIntoView({ behavior: "smooth" })} />
        <Stat icon="hand" label="Pending to settle" value={loaded ? formatMoney(waiting) : "—"} tone="gold" onClick={() => { setFilter("all"); document.getElementById("dx-groups")?.scrollIntoView({ behavior: "smooth" }); }} />
      </div>

      {error && <LoadError error={error} onRetry={reload} />}

      <div className="dx-cols">
        <section className="dx-panel" id="dx-groups" aria-labelledby="dx-g-h">
          <div className="dx-panel-head">
            <h2 id="dx-g-h">
              <Svg d="star" className="dx-h-ico gold" /> Your groups
            </h2>
            <div className="dx-viewtoggle" role="group" aria-label="Layout">
              <button className={view === "grid" ? "on" : ""} aria-pressed={view === "grid"} onClick={() => { setView("grid"); store.set("dx-view", "grid"); }} aria-label="Grid view">
                <Svg d="grid" />
              </button>
              <button className={view === "list" ? "on" : ""} aria-pressed={view === "list"} onClick={() => { setView("list"); store.set("dx-view", "list"); }} aria-label="List view">
                <Svg d="list" />
              </button>
            </div>
          </div>

          {loading && !groups && (
            <ul className="dx-glist grid" aria-label="Loading groups">
              {[0, 1, 2].map((i) => (
                <li key={i} className="dx-gc grid"><span className="dx-gc-link"><span className="dx-shim sq" /><span className="dx-gc-main"><span className="dx-shim w70" /><span className="dx-shim w40" /></span></span></li>
              ))}
            </ul>
          )}
          {groups && groups.length === 0 && <Empty />}

          {groups && groups.length > 0 && (
            <>
              <div className="dx-tools">
                <label className="dx-find">
                  <span className="sr-only">Search groups</span>
                  <Svg d="search" />
                  <input ref={searchRef} type="search" placeholder="Search groups… (press /)" value={search} onChange={(e) => setSearch(e.target.value)} />
                </label>
                <label className="dx-sort">
                  <span className="sr-only">Sort groups</span>
                  <select value={sort} onChange={(e) => { setSort(e.target.value); store.set("dx-sort", e.target.value); }}>
                    <option value="balance">Sort: Balance</option>
                    <option value="name">Sort: Name</option>
                    <option value="members">Sort: Members</option>
                  </select>
                </label>
              </div>
              <div className="dx-chips" role="tablist" aria-label="Filter groups">
                {FILTERS.map(([k, label]) => (
                  <button key={k} role="tab" aria-selected={filter === k} className={`dx-fchip ${filter === k ? "on" : ""}`} onClick={() => setFilter(k)}>
                    {label} <span className="dx-count">{counts[k]}</span>
                  </button>
                ))}
              </div>

              {shown.length === 0 ? (
                <p className="dx-muted dx-none">No group matches. {search ? "Try a different name." : "Nothing in this list right now."}</p>
              ) : (
                <ul className={`dx-glist ${view}`} key={`${filter}-${view}-${search ? "s" : ""}`}>
                  {shown.map((g) => (
                    <GroupCard key={g.id} group={g} info={info?.[g.id]} view={view} />
                  ))}
                </ul>
              )}
            </>
          )}
        </section>

        <Activity items={feed} loading={!feed} />
      </div>
    </div>
  );
}

import { useState, useEffect } from "react";
import { getMemberColor, getSmartInitials } from "../utils/memberStyle";

const API_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

function formatRupees(paise) {
  const absVal = Math.abs(paise) / 100;
  return `₹${absVal.toFixed(2)}`;
}

export default function BalancesAndGraph({ groupId, refreshKey, onSettled }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [graphMode, setGraphMode] = useState("OPTIMAL"); // "RAW" | "OPTIMAL"
  const [hoveredUserId, setHoveredUserId] = useState(null);
  const [settlingKey, setSettlingKey] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchBalances();
  }, [groupId, refreshKey]);

  async function fetchBalances() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API_URL}/groups/${groupId}/balances`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.detail || "Failed to load balances");
      setData(json);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleSettle(transfer) {
    const key = `${transfer.from_user_id}-${transfer.to_user_id}`;
    setSettlingKey(key);
    setError("");

    try {
      const res = await fetch(`${API_URL}/groups/${groupId}/settle`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          from_user_id: transfer.from_user_id,
          to_user_id: transfer.to_user_id,
          amount_paise: transfer.amount_paise,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.detail || "Settlement failed");

      await fetchBalances();
      if (onSettled) onSettled();
    } catch (err) {
      setError(err.message);
    } finally {
      setSettlingKey(null);
    }
  }

  if (loading && !data) {
    return (
      <div className="bg-[#1C1815] border border-[#2E2721] rounded-2xl p-6 text-sm text-[#9E9386]">
        Computing optimal settlements...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="bg-[#1C1815] border border-[#2E2721] rounded-2xl p-6 text-sm text-[#E59898]">
        {error || "Could not load balances."}
      </div>
    );
  }

  const {
    members = [],
    ledger_verified,
    ledger_drift_paise,
    algorithm_used,
    raw_edges = [],
    optimal_transfers = [],
    stats = { raw_count: 0, optimal_count: 0, saved_count: 0, reduction_pct: 0 },
  } = data;

  const activeEdges = graphMode === "RAW" ? raw_edges : optimal_transfers;

  // Circular SVG layout
  const width = 460;
  const height = 330;
  const cx = width / 2;
  const cy = height / 2;
  const radius = 100;
  const nodeRadius = 25;

  const nodePositions = {};
  members.forEach((m, idx) => {
    const angle =
      members.length === 1
        ? 0
        : -Math.PI / 2 + (2 * Math.PI * idx) / members.length;
    nodePositions[m.user_id] = {
      x: cx + (members.length === 1 ? 0 : radius * Math.cos(angle)),
      y: cy + (members.length === 1 ? 0 : radius * Math.sin(angle)),
      member: m,
    };
  });

  const isOptimal = graphMode === "OPTIMAL";
  const edgeColor = isOptimal ? "#76B59C" : "#D4A359"; // muted sage vs antique gold

  return (
    <div className="bg-[#1C1815] border border-[#2E2721] rounded-2xl p-6 space-y-6">
      {/* Header + Subtle Engine Pills */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-serif text-[#F7F1E8]">
            Balances & Settlement Graph
          </h2>
          <p className="text-xs text-[#9E9386] mt-0.5">
            {stats.optimal_count === 0 && ledger_verified
              ? "All group balances are settled."
              : stats.saved_count > 0
              ? `${stats.raw_count} raw IOUs simplified to ${stats.optimal_count} transfers (${stats.reduction_pct}% fewer)`
              : `${stats.optimal_count} active ${stats.optimal_count === 1 ? "transfer" : "transfers"} required`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="px-2.5 py-0.5 rounded-md text-[10px] font-mono bg-[#C9A96E]/10 text-[#DEC087] border border-[#C9A96E]/30">
            C++20 · {algorithm_used}
          </span>
          <span
            className={`px-2.5 py-0.5 rounded-md text-[10px] font-mono border ${
              ledger_verified
                ? "bg-[#76B59C]/10 text-[#96CFB8] border-[#76B59C]/30"
                : "bg-[#D47A7A]/10 text-[#E59898] border-[#D47A7A]/30"
            }`}
          >
            {ledger_verified
              ? "✓ ₹0.00 Drift"
              : `⚠ Drift: ${formatRupees(ledger_drift_paise)}`}
          </span>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-[#D47A7A]/10 border border-[#D47A7A]/30 text-[#E59898] text-xs">
          {error}
        </div>
      )}

      {/* Member Net Balance Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        {members.map((m) => {
          const bal = m.net_balance_paise;
          const isPos = bal > 0;
          const isNeg = bal < 0;
          const color = getMemberColor(m.user_id);

          return (
            <div
              key={m.user_id}
              onMouseEnter={() => setHoveredUserId(m.user_id)}
              onMouseLeave={() => setHoveredUserId(null)}
              className={`p-3 rounded-xl bg-[#151210] border transition cursor-default ${
                hoveredUserId === m.user_id
                  ? "border-[#C9A96E]/60"
                  : "border-[#2A241E]"
              }`}
            >
              <div className="flex items-center gap-1.5 mb-1">
                <span className={`w-2 h-2 rounded-full shrink-0 ${color.dot}`} />
                <p className="text-xs font-medium text-[#D4C9BC] truncate">{m.name}</p>
              </div>
              <p
                className={`text-sm font-semibold font-mono tabular-nums ${
                  isPos
                    ? "text-[#8DC4AC]"
                    : isNeg
                    ? "text-[#DF8989]"
                    : "text-[#7A7065]"
                }`}
              >
                {isPos ? "+" : isNeg ? "-" : ""}
                {formatRupees(bal)}
              </p>
              <p className="text-[10px] text-[#7A7065] mt-0.5">
                {isPos ? "gets back" : isNeg ? "owes" : "settled"}
              </p>
            </div>
          );
        })}
      </div>

      {/* Interactive Before vs. After SVG Graph */}
      <div className="rounded-xl bg-[#14110F] border border-[#2A241E] p-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-2">
          <span className="text-xs font-medium text-[#B5A99B]">
            Debt Flow{" "}
            <span className="text-[#6E645A] font-normal">(hover node to focus)</span>
          </span>

          <div className="inline-flex rounded-lg bg-[#1F1A17] p-0.5 border border-[#2E2721] self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setGraphMode("RAW")}
              className={`px-3 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                graphMode === "RAW"
                  ? "bg-[#C9A96E] text-[#14110F]"
                  : "text-[#9E9386] hover:text-[#F3ECE1]"
              }`}
            >
              Before ({stats.raw_count})
            </button>
            <button
              type="button"
              onClick={() => setGraphMode("OPTIMAL")}
              className={`px-3 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                graphMode === "OPTIMAL"
                  ? "bg-[#C9A96E] text-[#14110F]"
                  : "text-[#9E9386] hover:text-[#F3ECE1]"
              }`}
            >
              Optimized ({stats.optimal_count})
            </button>
          </div>
        </div>

        {activeEdges.length === 0 ? (
          <div className="h-44 flex flex-col items-center justify-center text-[#7A7065] text-sm">
            <span className="text-[#C9A96E] text-lg mb-1">✓</span>
            All balances are settled — zero transfers needed.
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="w-full max-w-lg mx-auto h-auto select-none"
            >
              <defs>
                <marker
                  id="arrow-optimal"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#76B59C" />
                </marker>
                <marker
                  id="arrow-raw"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#D4A359" />
                </marker>
              </defs>

              {/* Directed Edges */}
              {activeEdges.map((edge, i) => {
                const from = nodePositions[edge.from_user_id];
                const to = nodePositions[edge.to_user_id];
                if (!from || !to) return null;

                const dx = to.x - from.x;
                const dy = to.y - from.y;
                const dist = Math.hypot(dx, dy) || 1;
                const ux = dx / dist;
                const uy = dy / dist;

                const x1 = from.x + ux * (nodeRadius + 4);
                const y1 = from.y + uy * (nodeRadius + 4);
                const x2 = to.x - ux * (nodeRadius + 8);
                const y2 = to.y - uy * (nodeRadius + 8);

                const lx = x1 + (x2 - x1) * 0.42;
                const ly = y1 + (y2 - y1) * 0.42;

                const isHighlighted =
                  !hoveredUserId ||
                  hoveredUserId === edge.from_user_id ||
                  hoveredUserId === edge.to_user_id;

                const label = formatRupees(edge.amount_paise);
                const pillWidth = Math.max(54, label.length * 7 + 14);

                return (
                  <g
                    key={`${edge.from_user_id}-${edge.to_user_id}-${i}`}
                    style={{ opacity: isHighlighted ? 1 : 0.16, transition: "opacity 150ms" }}
                  >
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={edgeColor}
                      strokeWidth={isHighlighted && hoveredUserId ? 2.4 : 1.75}
                      strokeDasharray={isOptimal ? undefined : "4 4"}
                      markerEnd={isOptimal ? "url(#arrow-optimal)" : "url(#arrow-raw)"}
                    />
                    <rect
                      x={lx - pillWidth / 2}
                      y={ly - 10}
                      width={pillWidth}
                      height={20}
                      rx={10}
                      fill="#1C1815"
                      stroke={edgeColor}
                      strokeOpacity="0.55"
                      strokeWidth="1"
                    />
                    <text
                      x={lx}
                      y={ly + 3.5}
                      textAnchor="middle"
                      fill={edgeColor}
                      fontSize="10"
                      fontFamily="monospace"
                      fontWeight="600"
                    >
                      {label}
                    </text>
                  </g>
                );
              })}

              {/* Member Nodes */}
              {members.map((m) => {
                const pos = nodePositions[m.user_id];
                const color = getMemberColor(m.user_id);
                const initials = getSmartInitials(m.name);
                const isHovered = hoveredUserId === m.user_id;
                const labelY = pos.y < cy ? pos.y - nodeRadius - 10 : pos.y + nodeRadius + 16;

                return (
                  <g
                    key={m.user_id}
                    onMouseEnter={() => setHoveredUserId(m.user_id)}
                    onMouseLeave={() => setHoveredUserId(null)}
                    className="cursor-pointer"
                  >
                    <circle
                      cx={pos.x}
                      cy={pos.y}
                      r={isHovered ? nodeRadius + 2 : nodeRadius}
                      fill="#1C1815"
                      stroke={color.hex}
                      strokeWidth={isHovered ? 2.8 : 2}
                    />
                    <text
                      x={pos.x}
                      y={pos.y + 4}
                      textAnchor="middle"
                      fill="#F7F1E8"
                      fontSize="11"
                      fontWeight="600"
                    >
                      {initials}
                    </text>
                    <text
                      x={pos.x}
                      y={labelY}
                      textAnchor="middle"
                      fill="#B5A99B"
                      fontSize="10.5"
                      fontWeight="500"
                    >
                      {m.name.length > 12 ? m.name.slice(0, 12) + "…" : m.name}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </div>

      {/* Recommended Optimal Settlements */}
      {optimal_transfers.length > 0 && (
        <div>
          <h3 className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#8A7F73] mb-2.5">
            Recommended Settlements
          </h3>
          <div className="space-y-2">
            {optimal_transfers.map((t, idx) => {
              const key = `${t.from_user_id}-${t.to_user_id}`;
              const isSettling = settlingKey === key;
              const fromColor = getMemberColor(t.from_user_id);
              const toColor = getMemberColor(t.to_user_id);

              return (
                <div
                  key={`${key}-${idx}`}
                  className="px-3.5 py-3 rounded-xl bg-[#151210] border border-[#2A241E] flex items-center justify-between gap-3"
                >
                  <div className="text-sm flex items-center flex-wrap gap-1.5">
                    <span className={`w-2 h-2 rounded-full ${fromColor.dot}`} />
                    <span className="font-medium text-[#F3ECE1]">{t.from_name}</span>
                    <span className="text-[#7A7065] text-xs mx-0.5">→</span>
                    <span className={`w-2 h-2 rounded-full ${toColor.dot}`} />
                    <span className="font-medium text-[#F3ECE1]">{t.to_name}</span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono font-semibold text-sm text-[#DEC087] tabular-nums">
                      {formatRupees(t.amount_paise)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleSettle(t)}
                      disabled={isSettling}
                      className="px-3 py-1.5 rounded-lg bg-[#C9A96E] hover:bg-[#D7BA82] disabled:opacity-50 text-[#14110F] text-xs font-semibold transition cursor-pointer"
                    >
                      {isSettling ? "Settling..." : "Mark Settled"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
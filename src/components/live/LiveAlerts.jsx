import { useState } from "react";
import { api } from "../../api/client";
import { fmtDateTime } from "../../api/format";
import { usePolling } from "../../hooks/usePolling";
import { Pager } from "../ui";

const SIZE = 25;
// [kind, label, tone]: tone picks the pill; the label always names it, so colour is never the only cue
const KINDS = [
  ["STREAM_DOWN", "Stream down", "bad"], ["STREAM_UP", "Stream back", "good"], ["BEHIND", "Behind", "warn"],
  ["GAP", "Gap", "warn"], ["RESET", "Reset", "warn"], ["STALE", "IB quiet", "warn"], ["STORE_FAILED", "Store failed", "warn"],
  ["SLOW_SIGNALS", "Slow signals", "warn"], ["COMMANDS_FAILING", "Commands failing", "bad"],
  ["REPAIR", "Repair", "neutral"], ["PAUSE", "Pause", "neutral"],
];
const BY_KIND = Object.fromEntries(KINDS.map(([k, label, tone]) => [k, { label, tone }]));

/** What happened to live data and commands, newest first (kept 30 days); filter by kind. */
export default function LiveAlerts() {
  const [page, setPage] = useState(0);
  const [kinds, setKinds] = useState([]);
  const { data, error, loading } = usePolling(() => api.liveEvents({ kinds, page, size: SIZE }), 15000, [page, kinds.join(",")]);

  const toggle = (k) => { setPage(0); setKinds((ks) => (ks.includes(k) ? ks.filter((x) => x !== k) : [...ks, k])); };

  return (
    <div className="panel">
      <h3 style={{ marginTop: 0 }}>Alert history {data && <span className="count">· {data.total.toLocaleString("en-US")}{kinds.length ? " matching" : ""}</span>}</h3>
      <div className="chip-row" style={{ marginBottom: 10 }}>
        {KINDS.map(([k, label]) => (
          <button key={k} className={`xs ${kinds.includes(k) ? "" : "secondary"}`} aria-pressed={kinds.includes(k)} onClick={() => toggle(k)}>{label}</button>
        ))}
        {kinds.length > 0 && <button className="secondary xs" onClick={() => { setKinds([]); setPage(0); }}>All kinds</button>}
      </div>
      {error && <div className="neg" style={{ marginBottom: 8 }}>Could not load: {error}</div>}
      <div className="table-scroll" style={{ maxHeight: 420 }}>
        <table>
          <thead><tr><th>Time</th><th>Kind</th><th>Symbol</th><th style={{ textAlign: "left" }}>What happened</th></tr></thead>
          <tbody>
            {(data?.items || []).map((e) => (
              <tr key={e.id}>
                <td className="muted" style={{ whiteSpace: "nowrap" }}>{fmtDateTime(e.at)}</td>
                <td><span className={`pill ${BY_KIND[e.kind]?.tone || "neutral"}`}>{BY_KIND[e.kind]?.label || e.kind}</span></td>
                <td style={{ fontWeight: 600 }}>{e.symbol || <span className="muted">—</span>}</td>
                <td style={{ textAlign: "left", fontSize: 12.5 }}>{e.detail}</td>
              </tr>
            ))}
            {data && data.items.length === 0 && <tr><td colSpan={4} className="empty">Nothing recorded{kinds.length ? " of these kinds" : ""}.</td></tr>}
            {!data && <tr><td colSpan={4} className="empty">{loading ? "Loading…" : "—"}</td></tr>}
          </tbody>
        </table>
      </div>
      {data && <Pager page={page} size={SIZE} total={data.total} onPage={setPage} />}
    </div>
  );
}

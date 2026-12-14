import { useEffect, useState } from "react";
import { api } from "../../api/client";
import { fmtDateTime } from "../../api/format";
import { usePolling } from "../../hooks/usePolling";

/** Strategies and symbols auto-trading skips while it stays on; pause one more or resume. */
export default function LivePauses({ changed }) {
  const pauses = usePolling(() => api.autoTradePauses(), 15000, [changed]);
  const [kind, setKind] = useState("STRATEGY");
  const [name, setName] = useState("");
  const [strategies, setStrategies] = useState([]);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    api.strategies().then((rows) => setStrategies((rows || []).map((r) => r.name))).catch(() => {});
  }, []);

  const run = async (action, okText) => {
    setMsg(null);
    try {
      await action();
      setMsg({ type: "ok", text: okText });
      setName("");
    } catch (e) {
      setMsg({ type: "error", text: e.message });
    } finally {
      pauses.reload();
    }
  };

  const list = pauses.data || [];
  return (
    <div className="panel">
      <h3 style={{ marginTop: 0 }}>Paused <span className="count">· auto-trading skips these until resumed; the switch stays on</span></h3>
      <form style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}
        onSubmit={(e) => { e.preventDefault(); if (name.trim()) run(() => api.pauseAutoTrade(kind, name.trim()), `Paused ${name.trim()}.`); }}>
        <select value={kind} onChange={(e) => { setKind(e.target.value); setName(""); }} aria-label="What to pause">
          <option value="STRATEGY">Strategy</option>
          <option value="SYMBOL">Symbol</option>
        </select>
        {kind === "STRATEGY" ? (
          <select value={name} onChange={(e) => setName(e.target.value)} aria-label="Strategy">
            <option value="">Pick a strategy…</option>
            {strategies.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        ) : (
          <input value={name} onChange={(e) => setName(e.target.value.toUpperCase())} placeholder="Symbol, e.g. AAPL" style={{ width: 160 }} />
        )}
        <button type="submit" disabled={!name.trim()}>Pause</button>
      </form>
      {msg && <div className={msg.type === "error" ? "neg" : "muted"} style={{ fontSize: 13, marginBottom: 8 }}>{msg.text}</div>}
      {pauses.error && <div className="neg">Could not load: {pauses.error}</div>}
      {list.length === 0 ? <div className="muted" style={{ fontSize: 13 }}>Nothing is paused.</div> : (
        <table>
          <thead><tr><th>Kind</th><th>Name</th><th>Paused by</th><th>Since</th><th></th></tr></thead>
          <tbody>
            {list.map((p) => (
              <tr key={p.kind + p.name}>
                <td className="muted">{p.kind.toLowerCase()}</td>
                <td style={{ fontWeight: 600 }}>{p.name}</td>
                <td className="muted">{p.pausedBy || "—"}</td>
                <td className="muted">{fmtDateTime(p.pausedAt)}</td>
                <td style={{ textAlign: "right" }}>
                  <button className="secondary xs" onClick={() => run(() => api.resumeAutoTrade(p.kind, p.name), `Resumed ${p.name}.`)}>Resume</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

import { useEffect, useState } from "react";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";

const LABELS = { ALPACA: "Alpaca", IBKR: "IBKR" };

const HINTS = {
  backtest: "Backtests, the scanner and charts. Each channel's bars are cached apart, so switching back is instant.",
  live: "Auto-trading's signals and prices. IBKR data comes through ExecutionEngine's IB gateway connection.",
};

function fmt(ts) {
  return ts ? new Date(ts).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "—";
}

function Dot({ ok }) {
  return <span className={`status-dot ${ok ? "on" : ""}`} style={ok ? undefined : { background: "var(--red)" }} />;
}

/** One channel choice: a pair of buttons, the picked one highlighted. */
function ChannelPicker({ title, hint, value, channels, onChange, disabled }) {
  return (
    <div style={{ marginBottom: 18 }}>
      <label>{title}</label>
      <div style={{ display: "flex", gap: 8, margin: "6px 0" }}>
        {channels.map((c) => (
          <button key={c} type="button" className={value === c ? "" : "secondary"} disabled={disabled}
                  aria-pressed={value === c} onClick={() => onChange(c)}>
            {LABELS[c] || c}
          </button>
        ))}
      </div>
      <div className="muted" style={{ fontSize: 12 }}>{hint}</div>
    </div>
  );
}

/**
 * Which market-data channel backtests and live trading read: Alpaca or IBKR (through ExecutionEngine). Admins change
 * it; everyone sees it and whether IBKR is reachable.
 */
export default function MarketDataSettings({ onSaved }) {
  const { isAdmin } = useAuth();
  const [settings, setSettings] = useState(null);
  const [backtest, setBacktest] = useState(null);
  const [live, setLive] = useState(null);
  const [err, setErr] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const apply = (s) => {
    setSettings(s);
    setBacktest(s.backtestChannel);
    setLive(s.liveChannel);
  };

  const load = () => {
    setErr(null);
    return api.marketDataSettings().then(apply).catch((ex) => setErr(ex.message));
  };

  useEffect(() => { load(); }, []);

  if (!settings) {
    return <div className="panel">{err ? <div className="neg">{err}</div> : <span className="muted">Loading…</span>}</div>;
  }

  const ibkr = settings.ibkr || {};
  const ibkrReady = ibkr.executionEngineReachable && ibkr.gatewayConnected;
  const changed = backtest !== settings.backtestChannel || live !== settings.liveChannel;

  const save = async () => {
    setErr(null); setMsg(null);
    const usesIbkr = backtest === "IBKR" || live === "IBKR";
    if (usesIbkr && !ibkrReady && !window.confirm(
      `IBKR is not available right now (${ibkr.message || "gateway not connected"}). `
      + "Reads from it will fail until ExecutionEngine is connected to the IB gateway. Save anyway?")) return;
    if (live !== settings.liveChannel && !window.confirm(
      `Switch live trading to ${LABELS[live]}? Auto-trading's next signals will be computed from ${LABELS[live]} data.`)) return;
    setBusy(true);
    try {
      apply(await api.updateMarketDataSettings({ backtestChannel: backtest, liveChannel: live }));
      setMsg("Saved. Applies from the next read.");
      onSaved?.();
    } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  };

  return (
    <>
      <div className="panel">
        <h2 style={{ marginTop: 0 }}>Market data channels</h2>
        <ChannelPicker title="Backtests & charts" hint={HINTS.backtest} value={backtest}
                       channels={settings.channels} onChange={setBacktest} disabled={!isAdmin || busy} />
        <ChannelPicker title="Live trading" hint={HINTS.live} value={live}
                       channels={settings.channels} onChange={setLive} disabled={!isAdmin || busy} />
        {isAdmin ? (
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <button type="button" onClick={save} disabled={busy || !changed}>Save</button>
            {changed && (
              <button type="button" className="secondary" disabled={busy} onClick={() => apply(settings)}>Undo</button>
            )}
          </div>
        ) : (
          <div className="muted" style={{ fontSize: 13 }}>Only an administrator can change the channels.</div>
        )}
        {err && <div className="neg" style={{ marginTop: 10 }}>{err}</div>}
        {msg && <div className="pos" style={{ marginTop: 10 }}>{msg}</div>}
        <div className="muted" style={{ fontSize: 12, marginTop: 14 }}>
          Last changed {fmt(settings.updatedAt)}{settings.updatedBy ? ` by ${settings.updatedBy}` : ""}
        </div>
      </div>

      <div className="panel">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2 style={{ margin: 0 }}>IBKR status</h2>
          <button type="button" className="secondary xs" onClick={load}>Refresh</button>
        </div>
        <div style={{ display: "grid", gap: 8, marginTop: 12, fontSize: 13 }}>
          <div><Dot ok={ibkr.executionEngineReachable} /> &nbsp;ExecutionEngine reachable</div>
          <div><Dot ok={ibkr.gatewayConnected} /> &nbsp;Connected to the IB gateway</div>
        </div>
        {ibkr.message && <div className="neg" style={{ marginTop: 10, fontSize: 13 }}>{ibkr.message}</div>}
      </div>
    </>
  );
}

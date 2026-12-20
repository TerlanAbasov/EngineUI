import { useEffect, useState } from "react";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";

const LABELS = { ALPACA: "Alpaca", IBKR: "IBKR", YAHOO: "Yahoo" };

const HINTS = {
  backtest: "Backtests, the scanner and charts. Each channel's bars are cached apart, so switching back is instant.",
  live: "Auto-trading's signals and prices. IBKR data comes through ExecutionEngine's IB gateway connection; Yahoo is polled at each check.",
};

/** What Yahoo keeps, per bar size: intraday history is short. */
const YAHOO_NOTE = "Yahoo is free and needs no key, but it is not an official API: it can rate-limit or change without notice, "
  + "and its terms allow personal use. It keeps about 30 days of 1-minute bars, 60 days of 5–30 minute bars, about 2 years "
  + "of hourly bars and all daily bars. Regular trading hours only.";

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
 * Which market-data channel backtests and live trading read: Alpaca, IBKR (through ExecutionEngine) or Yahoo. Admins
 * change it; everyone sees it and whether IBKR and Yahoo are reachable.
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
  const yahoo = settings.yahoo || {};
  const ibkrReady = ibkr.executionEngineReachable && ibkr.gatewayConnected;
  const changed = backtest !== settings.backtestChannel || live !== settings.liveChannel;

  const save = async () => {
    setErr(null); setMsg(null);
    const usesIbkr = backtest === "IBKR" || live === "IBKR";
    if (usesIbkr && !ibkrReady && !window.confirm(
      `IBKR is not available right now (${ibkr.message || "gateway not connected"}). `
      + "Reads from it will fail until ExecutionEngine is connected to the IB gateway. Save anyway?")) return;
    const usesYahoo = backtest === "YAHOO" || live === "YAHOO";
    if (usesYahoo && !yahoo.available && !window.confirm(
      `Yahoo is not answering right now (${yahoo.message || "no answer"}). Reads from it will fail until it does. Save anyway?`)) return;
    if (backtest === "YAHOO" && settings.backtestChannel !== "YAHOO" && !window.confirm(
      "Backtest on Yahoo? With 1-minute bars Yahoo has only about the last 30 days, so intraday backtests get short. "
      + "Daily bars go back years. Save?")) return;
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

      {settings.channels.includes("YAHOO") && (
        <div className="panel">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h2 style={{ margin: 0 }}>Yahoo status</h2>
            <button type="button" className="secondary xs" onClick={load}>Refresh</button>
          </div>
          <div style={{ display: "grid", gap: 8, marginTop: 12, fontSize: 13 }}>
            <div>
              <Dot ok={yahoo.available} /> &nbsp;Yahoo answers
              {yahoo.checkedAt && <span className="muted"> · checked {fmt(yahoo.checkedAt)} (at most once a minute)</span>}
            </div>
          </div>
          {yahoo.message && <div className="neg" style={{ marginTop: 10, fontSize: 13 }}>{yahoo.message}</div>}
          <div className="muted" style={{ fontSize: 12, marginTop: 10 }}>{YAHOO_NOTE}</div>
        </div>
      )}
    </>
  );
}

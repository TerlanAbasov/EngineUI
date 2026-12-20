import { useMemo, useState } from "react";
import { api } from "../../api/client";
import { execApi } from "../../api/executionClient";
import { fmtAgo, fmtDateTime } from "../../api/format";
import { useAuth } from "../../context/AuthContext";
import { usePolling } from "../../hooks/usePolling";
import { useNow } from "../../hooks/useNow";

const CHANNEL_LABELS = { ALPACA: "Alpaca", IBKR: "IBKR", YAHOO: "Yahoo" };

const FRAME = { MIN1: "1Min", DAY1: "1Day" };
const QUIET_MS = 2 * 60 * 1000;

/** One row per symbol and frame: DecisionEngine's window joined with ExecutionEngine's IB stream. */
function rowsOf(feed, subscriptions) {
  const rows = new Map();
  (feed?.feed?.windows || []).forEach((w) => {
    const frame = FRAME[w.base] || w.base;
    rows.set(`${w.symbol}@${frame}`, { symbol: w.symbol, frame, window: w, stream: null });
  });
  (subscriptions?.streams || []).forEach((s) => {
    const key = `${s.symbol}@${s.timeframe}`;
    const row = rows.get(key) || { symbol: s.symbol, frame: s.timeframe, window: null, stream: null };
    row.stream = s;
    rows.set(key, row);
  });
  return [...rows.values()];
}

/** "bad" | "warn" | "good": what needs a look first. */
function health(row, now) {
  const s = row.stream;
  if (s && s.state !== "STREAMING") return "bad";
  if (row.window?.behind) return "bad";
  if (row.window?.gap) return "warn";
  if (s?.lastUpdateAt && now - new Date(s.lastUpdateAt).getTime() > QUIET_MS) return "warn";
  return "good";
}

const RANK = { bad: 0, warn: 1, good: 2 };

/**
 * Live data health: the channel auto-trading reads, whether ExecutionEngine's stream is delivering, and every
 * symbol's window and IB stream, problems first. Row actions: chart, pause, and (ADMIN) refill or restart.
 */
export default function LiveHealth({ onChart, onPaused }) {
  const { isAdmin } = useAuth();
  const now = useNow(5000);
  const feed = usePolling(() => api.liveFeed(), 5000, []);
  const subs = usePolling(() => execApi.marketSubscriptions(), 10000, []);
  const status = usePolling(() => execApi.status(), 15000, []);
  const settings = usePolling(() => api.marketDataSettings(), 30000, []);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(null);

  const rows = useMemo(
    () => rowsOf(feed.data, subs.data).sort((a, b) =>
      RANK[health(a, now)] - RANK[health(b, now)] || a.symbol.localeCompare(b.symbol)),
    [feed.data, subs.data, now]);

  const act = async (key, action, okText) => {
    setBusy(key); setMsg(null);
    try {
      const r = await action();
      setMsg({ type: "ok", text: (r && r.message) || okText });
    } catch (e) {
      setMsg({ type: "error", text: e.message });
    } finally {
      setBusy(null);
      feed.reload(); subs.reload();
    }
  };

  const channel = feed.data?.liveChannel;
  const f = feed.data?.feed;
  const streams = subs.data?.streams || [];
  const streaming = streams.filter((s) => s.state === "STREAMING").length;
  const behind = rows.filter((r) => r.window?.behind).length;
  const problems = rows.filter((r) => health(r, now) === "bad").length;

  const switchChannel = (next) => {
    if (!next || next === channel) return;
    if (!window.confirm(`Switch auto-trading's live data from ${channel} to ${next}?\n\nThe next checks compute signals from ${next}.`)) return;
    act("channel", () => api.updateMarketDataSettings({ backtestChannel: settings.data?.backtestChannel || "ALPACA", liveChannel: next }),
      `Live trading now reads ${next}.`).then(settings.reload);
  };

  let streamState = { v: "—", tone: "", sub: "" };
  if (channel && channel !== "IBKR") streamState = { v: "not used", tone: "", sub: `live data comes from ${CHANNEL_LABELS[channel] || channel}` };
  else if (f && !f.configured) streamState = { v: "off", tone: "", sub: "every check reads /bars" };
  else if (f?.streaming) streamState = { v: "delivering", tone: "pos", sub: `last heard ${fmtAgo(f.lastActivity, now)}` };
  else if (f) streamState = { v: "down", tone: "neg", sub: f.downSince ? `since ${fmtDateTime(f.downSince)} · checks read /bars` : "checks read /bars" };

  return (
    <div className="panel">
      <div className="paper-head">
        <div>
          <h2 style={{ margin: 0 }}>Live data health</h2>
          <div className="muted" style={{ fontSize: 12.5, marginTop: 2, maxWidth: 760 }}>
            The bars auto-trading decides on. With IBKR, ExecutionEngine streams closed bars to DecisionEngine; a window that
            falls behind or has a gap is refilled from /bars before it is used.
          </div>
        </div>
        <div className="paper-actions">
          {channel && <span className="pill neutral big" title="The live data channel auto-trading reads">Live data: {channel}</span>}
          {isAdmin && channel && (settings.data?.channels || ["ALPACA", "IBKR"]).filter((c) => c !== channel).map((c) => (
            <button key={c} className="secondary" disabled={busy === "channel"} onClick={() => switchChannel(c)}>
              Switch to {CHANNEL_LABELS[c] || c}</button>
          ))}
        </div>
      </div>

      {msg && <div className={msg.type === "error" ? "neg" : "muted"} style={{ marginTop: 8, fontSize: 13 }}>{msg.text}</div>}
      {feed.error && <div className="job-warn">DecisionEngine not answering: {feed.error}</div>}
      {subs.error && <div className="job-warn">ExecutionEngine streams unavailable: {subs.error}</div>}

      <div className="stat-grid">
        <div className="stat"><div className="k">Stream to DecisionEngine</div>
          <div className={`v ${streamState.tone}`}>{streamState.v}</div><div className="sub">{streamState.sub}</div></div>
        <div className="stat"><div className="k">IB streams</div>
          <div className={`v ${streams.length && streaming < streams.length ? "neg" : ""}`}>{subs.data ? `${streaming} / ${streams.length}` : "—"}</div>
          <div className="sub">{subs.data ? `max ${subs.data.maxStreams} · ${subs.data.clients} client(s)` : ""}</div></div>
        <div className="stat"><div className="k">IB gateway</div>
          <div className={`v ${status.data ? (status.data.connected ? "pos" : "neg") : ""}`}>
            {status.data ? (status.data.connected ? "connected" : "disconnected") : "—"}</div>
          <div className="sub">{status.data?.liveStreams != null ? `${status.data.liveStreams} live stream(s) open` : ""}</div></div>
        <div className="stat"><div className="k">Windows</div><div className="v">{f ? f.windows.length : "—"}</div>
          <div className="sub">symbols × frames read lately</div></div>
        <div className="stat"><div className="k">Need attention</div>
          <div className={`v ${problems ? "neg" : ""}`}>{rows.length ? problems : "—"}</div>
          <div className="sub">{behind ? `${behind} behind` : "none behind"}</div></div>
      </div>

      <div className="table-scroll" style={{ maxHeight: 460 }}>
        <table>
          <thead>
            <tr>
              <th></th><th>Symbol</th><th>Frame</th>
              <th title="DecisionEngine's window: newest bar held">Newest bar</th>
              <th title="Newest bar written to price_bar">Stored</th>
              <th>Window</th>
              <th title="ExecutionEngine's IB stream">IB stream</th><th>IB update</th>
              <th style={{ textAlign: "left" }}>Problem</th><th style={{ textAlign: "right" }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const h = health(r, now);
              const key = `${r.symbol}@${r.frame}`;
              const problem = r.stream?.error
                || (r.window?.behind ? "No new 1-minute bar for over 2 min in regular hours" : "")
                || (r.window?.gap ? "Gap: filled from /bars on the next check" : "")
                || (h === "warn" ? "IB quiet for over 2 min" : "");
              return (
                <tr key={key}>
                  <td><span className={`pill ${h}`} aria-label={h}>{h === "good" ? "OK" : h === "warn" ? "CHECK" : "PROBLEM"}</span></td>
                  <td style={{ fontWeight: 600 }}>{r.symbol}</td>
                  <td className="muted">{r.frame}</td>
                  <td className="muted" style={{ whiteSpace: "nowrap" }}>{r.window?.newestBar ? fmtDateTime(r.window.newestBar) : "—"}</td>
                  <td className="muted" style={{ whiteSpace: "nowrap" }}>{r.window?.storedThrough ? fmtDateTime(r.window.storedThrough) : "—"}</td>
                  <td className="muted">{r.window ? `${r.window.bars} bars` : "not read"}</td>
                  <td>{r.stream ? r.stream.state : <span className="muted">—</span>}</td>
                  <td className="muted" style={{ whiteSpace: "nowrap" }}>{r.stream?.lastUpdateAt ? fmtAgo(r.stream.lastUpdateAt, now) : "—"}</td>
                  <td className={h === "good" ? "muted" : "neg"} style={{ fontSize: 12, textAlign: "left", maxWidth: 320 }}>{problem}</td>
                  <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                    <button className="secondary xs" onClick={() => onChart(r.symbol)}>Chart</button>{" "}
                    <button className="secondary xs" disabled={busy === key + "p"} title="Auto-trading skips this symbol until resumed"
                      onClick={() => window.confirm(`Pause auto-trading on ${r.symbol}?`)
                        && act(key + "p", () => api.pauseAutoTrade("SYMBOL", r.symbol), `Paused ${r.symbol}.`).then(onPaused)}>Pause</button>
                    {isAdmin && r.window && <>{" "}
                      <button className="secondary xs" disabled={busy === key + "t"} title="Refill this symbol's bars from /bars on its next check"
                        onClick={() => act(key + "t", () => api.liveTopUp(r.symbol))}>Refill</button></>}
                    {isAdmin && r.stream && <>{" "}
                      <button className="secondary xs" disabled={busy === key + "r"} title="Cancel the IB stream and open it again"
                        onClick={() => window.confirm(`Restart the IB stream of ${r.symbol} ${r.frame}?`)
                          && act(key + "r", () => execApi.restartStream(r.frame, r.symbol))}>Restart</button></>}
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr><td colSpan={10} className="empty">
                {channel === "IBKR" ? "No symbol is read yet: windows appear when auto-trading or a watch checks a symbol." : "Live data comes from Alpaca: there are no IB streams to watch."}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

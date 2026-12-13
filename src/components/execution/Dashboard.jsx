import { useEffect, useState } from "react";
import { execApi } from "../../api/executionClient";
import { StatusPill } from "../ui";
import { useAuth } from "../../context/AuthContext";
import { num, pnlCls, report, useEngineStream } from "./common";

const fmtUptime = (s) => {
  if (s == null) return "–";
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
};

const SUMMARY_TAGS = ["NetLiquidation", "TotalCashValue", "AvailableFunds", "BuyingPower"];

export default function Dashboard({ onResult }) {
  const { isAdmin } = useAuth();
  const { snapshot, live, error, orderEvents } = useEngineStream();
  const [account, setAccount] = useState(null);
  const [busy, setBusy] = useState(null);

  const loadAccount = () => execApi.account().then(setAccount).catch(() => {});
  useEffect(() => { loadAccount(); const t = setInterval(loadAccount, 30000); return () => clearInterval(t); }, []);

  const status = snapshot?.status;
  const positions = snapshot?.positions || [];
  const totals = positions.reduce((t, p) => ({
    daily: t.daily + (p.dailyPnL || 0), unrealized: t.unrealized + (p.unrealizedPnl || 0),
    value: t.value + (p.marketValue || 0),
  }), { daily: 0, unrealized: 0, value: 0 });

  const run = async (key, label, action, confirmText) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(key);
    await report(onResult, label, action);
    setBusy(null);
  };

  const stopAll = async () => {
    const detail = window.prompt("STOP ALL TRADING — new orders will be refused until the global kill switch is "
      + "deactivated. Optional note:", "");
    if (detail === null) return;
    const cancel = window.confirm("Also cancel all working orders? (OK = cancel them, Cancel = only block new orders)");
    setBusy("stop");
    await report(onResult, "Stop all trading", () => execApi.stopAllTrading(detail, cancel ? "CANCEL_OPEN_ORDERS" : "BLOCK_NEW_ORDERS"));
    setBusy(null);
  };

  return (
    <div style={{ display: "grid", gap: 14, gridTemplateColumns: "minmax(0, 1fr)" }}>
      {status?.tradingBlocked && (
        <div className="banner danger">
          <b>Trading is blocked.</b> {status.blockingKillSwitches.join(" · ")} — see the Risk tab.
        </div>
      )}
      {error && !snapshot && <div className="banner warn">Could not load engine status: {error}</div>}

      <div className="panel">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <h3 style={{ margin: 0 }}>Engine</h3>
          <span className="muted" style={{ fontSize: 12 }}>
            <span className={`status-dot ${live ? "on" : ""}`} /> {live ? "live" : "polling"}
          </span>
        </div>
        <div className="kpis" style={{ marginTop: 10 }}>
          <div className="kpi">
            <div className={`v ${status?.connected ? "pos" : "neg"}`}>{status ? (status.connected ? "Connected" : "Down") : "…"}</div>
            <div className="l">TWS {status ? `${status.gatewayHost}:${status.gatewayPort}` : ""}</div>
          </div>
          <div className="kpi"><div className="v">{status?.accountId || "–"}</div><div className="l">Account</div></div>
          <div className="kpi"><div className="v">{fmtUptime(status?.uptimeSeconds)}</div><div className="l">Uptime</div></div>
          <div className="kpi"><div className="v">{positions.length}</div><div className="l">Open positions</div></div>
          <div className="kpi"><div className={`v ${pnlCls(totals.daily)}`}>{num(totals.daily)}</div><div className="l">Daily PnL</div></div>
          <div className="kpi"><div className={`v ${pnlCls(totals.unrealized)}`}>{num(totals.unrealized)}</div><div className="l">Unrealized</div></div>
          <div className="kpi"><div className="v">{num(totals.value)}</div><div className="l">Market value</div></div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
          <button className="secondary xs" disabled={busy === "sync"} onClick={() => run("sync", "Sync positions", execApi.syncPositions)}>Sync positions</button>
          <button className="secondary xs" disabled={busy === "acct"} onClick={() => run("acct", "Refresh account", async () => { const r = await execApi.refreshAccount(); setTimeout(loadAccount, 2500); return r; })}>Refresh account</button>
          {isAdmin && (
            <>
              <button className="secondary xs danger" disabled={busy === "cancel"} onClick={() => run("cancel", "Cancel all working orders", execApi.cancelOpenOrders, "Cancel ALL working orders?")}>Cancel all orders</button>
              <button className="secondary xs danger" disabled={busy === "close"} onClick={() => run("close", "Close all positions", execApi.closeAll, "Close ALL stock positions at market (working orders on those symbols are cancelled first)?")}>Close all positions</button>
              <button disabled={busy === "stop"} onClick={stopAll} style={{ background: "var(--red)", color: "#fff", marginLeft: "auto" }}>Stop all trading</button>
            </>
          )}
        </div>
      </div>

      <div className="panel">
        <h3 style={{ marginTop: 0 }}>Account</h3>
        {account && Object.keys(account.summary || {}).length > 0 ? (
          <div className="kpis">
            {SUMMARY_TAGS.filter((t) => account.summary[t]).map((t) => (
              <div className="kpi" key={t}>
                <div className="v">{num(account.summary[t].value)}</div>
                <div className="l">{t} {account.summary[t].currency}</div>
              </div>
            ))}
          </div>
        ) : (
          <div className="empty">No account summary yet — press <b>Refresh account</b> (IB then keeps it updated every few minutes).</div>
        )}
      </div>

      <div className="panel">
        <h3 style={{ marginTop: 0 }}>Positions</h3>
        {positions.length === 0 ? <div className="empty">No open positions.</div> : (
          <div className="table-scroll">
            <table>
              <thead><tr><th>Symbol</th><th>Type</th><th>Qty</th><th>Avg cost</th><th>Value</th><th>Daily</th><th>Unrealized</th><th>Realized</th><th /></tr></thead>
              <tbody>
                {positions.map((p) => (
                  <tr key={p.symbol}>
                    <td><b>{p.symbol}</b></td>
                    <td>{p.securityType}</td>
                    <td className={pnlCls(p.quantity)}>{p.quantity}</td>
                    <td>{num(p.averageCost)}</td>
                    <td>{num(p.marketValue)}</td>
                    <td className={pnlCls(p.dailyPnL)}>{num(p.dailyPnL)}</td>
                    <td className={pnlCls(p.unrealizedPnl)}>{num(p.unrealizedPnl)}</td>
                    <td className={pnlCls(p.realizedPnl)}>{num(p.realizedPnl)}</td>
                    <td>
                      {p.securityType === "STK" && (
                        <button className="secondary xs danger" disabled={busy === `close-${p.symbol}`}
                                onClick={() => run(`close-${p.symbol}`, `Close ${p.symbol}`, () => execApi.closePosition(p.symbol),
                                  `Close the ${p.symbol} position (${p.quantity}) at market? Its working orders are cancelled first.`)}>
                          Close
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="panel">
        <h3 style={{ marginTop: 0 }}>Order updates <span className="count">(live)</span></h3>
        {orderEvents.length === 0 ? <div className="empty">Order status changes from IB appear here as they happen.</div> : (
          <div className="log-list" style={{ maxHeight: 260 }}>
            {orderEvents.map((e, i) => (
              <div key={i} className="log-entry">
                <div className="log-head"><span>{e.symbol} · order {e.brokerOrderId}</span><span>{e.at.toLocaleTimeString("en-GB", { hour12: false })}</span></div>
                <div className="log-msg"><StatusPill value={e.status} /></div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

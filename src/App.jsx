import { useEffect, useState } from "react";
import { api } from "./api/client";
import { useBacktestJob } from "./context/BacktestJobContext";
import StrategyTable from "./components/StrategyTable";
import UniverseEditor from "./components/UniverseEditor";
import BacktestPanel from "./components/BacktestPanel";
import Scanner from "./components/Scanner";
import ChartView from "./components/ChartView";
import ExecutionConsole from "./components/execution/ExecutionConsole";
import AutoTrading from "./components/AutoTrading";
import LiveMonitor from "./components/live/LiveMonitor";
import AccountPanel from "./components/AccountPanel";
import MarketDataSettings from "./components/MarketDataSettings";
import ParametersPage from "./components/ParametersPage";
import { LOGO } from "./components/brand";
import { useAuth } from "./context/AuthContext";

const ICON_PROPS = { width: 16, height: 16, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round" };

const ICONS = {
  backtest: (
    <svg {...ICON_PROPS}><rect x="4" y="12" width="3.6" height="8" rx="1" /><rect x="10.2" y="7" width="3.6" height="13" rx="1" /><rect x="16.4" y="3" width="3.6" height="17" rx="1" /></svg>
  ),
  chart: (
    <svg {...ICON_PROPS}><path d="M3 16.5l5-5.2 4 3.6L20.5 6" /><circle cx="20.5" cy="6" r="1.3" fill="currentColor" stroke="none" /></svg>
  ),
  strategies: (
    <svg {...ICON_PROPS}><path d="M12 3.2l8.5 4.6-8.5 4.6-8.5-4.6L12 3.2z" /><path d="M3.5 12.6l8.5 4.6 8.5-4.6" /><path d="M3.5 17l8.5 4.6L20.5 17" /></svg>
  ),
  universe: (
    <svg {...ICON_PROPS}><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17" /><path d="M12 3.5c2.8 2.4 4.3 5.3 4.3 8.5s-1.5 6.1-4.3 8.5c-2.8-2.4-4.3-5.3-4.3-8.5S9.2 5.9 12 3.5z" /></svg>
  ),
  scanner: (
    <svg {...ICON_PROPS}><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" /><path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3" /></svg>
  ),
  live: (
    <svg {...ICON_PROPS}><path d="M3 12h4l2.5-6 4 12 2.5-6H21" /></svg>
  ),
  execution: (
    <svg {...ICON_PROPS}><path d="M12.6 3L5.3 13.6h5.4L11 21l7.7-10.6h-5.4l-.7-7.4z" /></svg>
  ),
  autotrade: (
    <svg {...ICON_PROPS}><path d="M4 12l16-8-6 16-3-7-7-1z" /><path d="M11 13l9-9" /></svg>
  ),
  marketdata: (
    <svg {...ICON_PROPS}><ellipse cx="12" cy="5.5" rx="7.5" ry="2.8" /><path d="M4.5 5.5v6.5c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8V5.5" /><path d="M4.5 12v6.5c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8V12" /></svg>
  ),
  parameters: (
    <svg {...ICON_PROPS}><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></svg>
  ),
  account: (
    <svg {...ICON_PROPS}><circle cx="12" cy="8.5" r="4" /><path d="M4.5 20.5c1.2-3.8 4-5.6 7.5-5.6s6.3 1.8 7.5 5.6" /></svg>
  ),
};

// [id, label, group] — group renders as a small heading above the first tab in it.
const TABS = [
  ["autotrade", "Auto Trading", "Live trading"],
  ["live", "Live Monitor", "Live trading"],
  ["execution", "Execution", "Live trading"],
  ["backtest", "Backtest", "Research"],
  ["chart", "Chart", "Research"],
  ["strategies", "Strategies", "Research"],
  ["universe", "Universe", "Research"],
  ["scanner", "Scanner", "Research"],
  ["account", "Account", "Settings"],
  ["marketdata", "Market Data", "Settings"],
  ["parameters", "Parameters", "Settings"],
];

// Phones: these sit in the bottom bar; everything else (and log out) is under "More".
const MOBILE_BAR = ["autotrade", "execution", "scanner", "chart"];
const MORE_ICON = (
  <svg {...ICON_PROPS}><circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" /><circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none" /></svg>
);

export default function App() {
  const [tab, setTab] = useState("autotrade");
  const [source, setSource] = useState(null);
  const { job, running, pendingOutcome } = useBacktestJob();
  const { user, isAdmin, logout } = useAuth();
  const [moreOpen, setMoreOpen] = useState(false);
  const labelOf = (id) => TABS.find(([t]) => t === id)?.[1] || id;
  const go = (id) => { setTab(id); setMoreOpen(false); window.scrollTo(0, 0); };

  const loadSource = () => api.source().then((s) => setSource(s.source)).catch(() => {});
  useEffect(() => { loadSource(); }, []);

  let lastGroup = null;

  return (
    <div className="app">
      <div className="header">
        <div className="brand">
          <div className="brand-mark">{LOGO}</div>
          <div className="brand-text">
            <h1>QuantEngine</h1>
            <div className="tagline">Research &amp; execution platform</div>
          </div>
        </div>
        <div className="header-right">
          <div className="status-pill" title="Market data source of backtests and charts (Settings → Market Data)">
            <span className={`status-dot ${source ? "on" : ""}`} />
            {source || "connecting…"}
          </div>
          <div className="status-pill user-pill hide-mobile" title={isAdmin ? "Administrator" : "User"}>
            {ICONS.account}
            {user.username}
            {isAdmin && <span className="muted">· admin</span>}
          </div>
          <button className="secondary xs hide-mobile" onClick={logout}>Log out</button>
        </div>
      </div>

      <div className="layout">
        <nav className="sidebar">
          <div className="tabs">
            {TABS.map(([id, label, group]) => {
              const showLabel = group !== lastGroup;
              lastGroup = group;
              return (
                <div key={id}>
                  {showLabel && <div className="tab-group-label">{group}</div>}
                  <div className={`tab ${tab === id ? "active" : ""}`} onClick={() => setTab(id)} tabIndex={0}
                       onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setTab(id)}>
                    <span className="tab-icon">{ICONS[id]}</span>
                    <span>{label}</span>
                    {id === "backtest" && running && (
                      <span className="tab-badge" title={`Backtest running · ${job.percent}%`}>{job.percent}%</span>
                    )}
                    {id === "backtest" && !running && pendingOutcome && tab !== "backtest" && (
                      <span className="tab-badge done" title="A backtest finished — open the tab to see it">
                        {pendingOutcome.status === "COMPLETED" ? "✓" : "!"}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </nav>

        <div className="content">
          {tab === "backtest" && <BacktestPanel />}
          {tab === "chart" && <ChartView />}
          {tab === "strategies" && <StrategyTable />}
          {tab === "universe" && <UniverseEditor />}
          {tab === "scanner" && <Scanner />}
          {tab === "autotrade" && <AutoTrading onOpenTab={go} />}
          {tab === "live" && <LiveMonitor />}
          {tab === "execution" && <ExecutionConsole />}
          {tab === "account" && <AccountPanel />}
          {tab === "marketdata" && <MarketDataSettings onSaved={loadSource} />}
          {tab === "parameters" && <ParametersPage />}
        </div>
      </div>

      {/* Phones only (CSS): bottom tab bar + "More" sheet */}
      <nav className="mobile-nav" aria-label="Sections">
        {MOBILE_BAR.map((id) => (
          <button key={id} className={`mobile-nav-item ${tab === id && !moreOpen ? "active" : ""}`} onClick={() => go(id)}>
            {ICONS[id]}
            <span>{labelOf(id)}</span>
          </button>
        ))}
        <button className={`mobile-nav-item ${moreOpen || !MOBILE_BAR.includes(tab) ? "active" : ""}`}
                onClick={() => setMoreOpen((o) => !o)}>
          {MORE_ICON}
          <span>{!moreOpen && !MOBILE_BAR.includes(tab) ? labelOf(tab) : "More"}</span>
          {running && <span className="mobile-nav-badge">{job.percent}%</span>}
        </button>
      </nav>

      {moreOpen && (
        <div className="mobile-sheet-backdrop" onClick={() => setMoreOpen(false)}>
          <div className="mobile-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="All sections">
            <div className="mobile-sheet-user">
              {ICONS.account}
              <span><b>{user.username}</b>{isAdmin && <span className="muted"> · admin</span>}</span>
              <button className="secondary xs" style={{ marginLeft: "auto" }} onClick={logout}>Log out</button>
            </div>
            {TABS.filter(([id]) => !MOBILE_BAR.includes(id)).map(([id, label]) => (
              <button key={id} className={`mobile-sheet-item ${tab === id ? "active" : ""}`} onClick={() => go(id)}>
                {ICONS[id]}
                <span>{label}</span>
                {id === "backtest" && running && <span className="tab-badge">{job.percent}%</span>}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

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
import AccountPanel from "./components/AccountPanel";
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
  execution: (
    <svg {...ICON_PROPS}><path d="M12.6 3L5.3 13.6h5.4L11 21l7.7-10.6h-5.4l-.7-7.4z" /></svg>
  ),
  autotrade: (
    <svg {...ICON_PROPS}><path d="M4 12l16-8-6 16-3-7-7-1z" /><path d="M11 13l9-9" /></svg>
  ),
  account: (
    <svg {...ICON_PROPS}><circle cx="12" cy="8.5" r="4" /><path d="M4.5 20.5c1.2-3.8 4-5.6 7.5-5.6s6.3 1.8 7.5 5.6" /></svg>
  ),
};

// [id, label, group] — group renders as a small heading above the first tab in it.
const TABS = [
  ["autotrade", "Auto Trading", "Live trading"],
  ["execution", "Execution", "Live trading"],
  ["backtest", "Backtest", "Research"],
  ["chart", "Chart", "Research"],
  ["strategies", "Strategies", "Research"],
  ["universe", "Universe", "Research"],
  ["scanner", "Scanner", "Research"],
  ["account", "Account", "Settings"],
];

export default function App() {
  const [tab, setTab] = useState("autotrade");
  const [source, setSource] = useState(null);
  const { job, running, pendingOutcome } = useBacktestJob();
  const { user, isAdmin, logout } = useAuth();

  useEffect(() => { api.source().then((s) => setSource(s.source)).catch(() => {}); }, []);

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
          <div className="status-pill" title="Active market data source">
            <span className={`status-dot ${source ? "on" : ""}`} />
            {source || "connecting…"}
          </div>
          <div className="status-pill user-pill" title={isAdmin ? "Administrator" : "User"}>
            {ICONS.account}
            {user.username}
            {isAdmin && <span className="muted">· admin</span>}
          </div>
          <button className="secondary xs" onClick={logout}>Log out</button>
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
          {tab === "autotrade" && <AutoTrading />}
          {tab === "execution" && <ExecutionConsole />}
          {tab === "account" && <AccountPanel />}
        </div>
      </div>
    </div>
  );
}

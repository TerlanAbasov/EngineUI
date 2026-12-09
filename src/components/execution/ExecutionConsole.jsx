import { useState } from "react";
import Dashboard from "./Dashboard";
import OrdersPanel from "./OrdersPanel";
import AlertsPanel from "./AlertsPanel";
import StrategiesPanel from "./StrategiesPanel";
import RiskPanel from "./RiskPanel";
import TradeConsole from "./TradeConsole";
import AccountConsole from "./AccountConsole";
import AlertSender from "./AlertSender";
import EngineControl from "./EngineControl";
import ActivityLog from "./ActivityLog";

const SECTIONS = [
  ["dashboard", "Dashboard"],
  ["orders", "Orders"],
  ["alerts", "Alerts"],
  ["strategies", "Strategies"],
  ["risk", "Risk"],
  ["trade", "Trade"],
  ["account", "Telegram reports"],
  ["alert", "Test alert"],
  ["engine", "Engine"],
];

// ExecutionEngine: the IB order-execution service. Everything here uses the logged-in user's token; ExecutionEngine
// checks it against the same user table and logs who did what. Admin-only actions are hidden for other users.
export default function ExecutionConsole() {
  const [section, setSection] = useState("dashboard");
  const [log, setLog] = useState([]);

  const pushLog = (entry) => setLog((l) => [{ id: Date.now() + Math.random(), time: new Date(), ...entry }, ...l].slice(0, 100));

  return (
    <div>
      <div className="subnav">
        {SECTIONS.map(([id, label]) => (
          <div key={id} className={`subtab ${section === id ? "active" : ""}`} onClick={() => setSection(id)}
               tabIndex={0} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setSection(id)}>
            {label}
          </div>
        ))}
      </div>

      <div style={{ display: "flex", gap: 16, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 640px", minWidth: 0 }}>
          {section === "dashboard" && <Dashboard onResult={pushLog} />}
          {section === "orders" && <OrdersPanel onResult={pushLog} />}
          {section === "alerts" && <AlertsPanel onResult={pushLog} />}
          {section === "strategies" && <StrategiesPanel onResult={pushLog} />}
          {section === "risk" && <RiskPanel onResult={pushLog} />}
          {section === "trade" && <TradeConsole onResult={pushLog} />}
          {section === "account" && <AccountConsole onResult={pushLog} />}
          {section === "alert" && <AlertSender onResult={pushLog} />}
          {section === "engine" && <EngineControl onResult={pushLog} />}
        </div>
        <div style={{ flex: "0 0 300px", minWidth: 260 }}>
          <ActivityLog entries={log} onClear={() => setLog([])} />
        </div>
      </div>
    </div>
  );
}

import { useState } from "react";
import { api } from "../../api/client";
import { execApi } from "../../api/executionClient";
import { useAuth } from "../../context/AuthContext";
import { report } from "./common";

// These run `sudo systemctl {start,restart,stop} <unit>` on the server (unit from each app's
// application.engine.service-name). Stop / restart end the live process, so they need a typed confirmation.
// [key, label, confirmation phrase, guarded, action]
const EXECUTION_ACTIONS = [
  ["start", "Start engine", "start engine", false, execApi.startEngine],
  ["restart", "Restart engine", "restart engine", true, execApi.restartEngine],
  ["stop", "Stop engine", "stop engine", true, execApi.stopEngine],
  ["deploy", "Deploy latest main", "deploy engine", true, execApi.deployEngine],
];

// DecisionEngine has no start: once stopped it cannot answer, so it is started again on the server.
const DECISION_ACTIONS = [
  ["restart", "Restart DecisionEngine", "restart decision engine", true, api.restartDecisionEngine],
  ["stop", "Stop DecisionEngine", "stop decision engine", true, api.stopDecisionEngine],
  ["deploy", "Deploy latest main", "deploy decision engine", true, api.deployDecisionEngine],
];

export default function EngineControl({ onResult }) {
  const { isAdmin } = useAuth();

  if (!isAdmin) {
    return <div className="panel"><h3 style={{ marginTop: 0 }}>Engine Control</h3><div className="empty">Starting, restarting and stopping the engines needs the ADMIN role.</div></div>;
  }

  return (
    <>
      <ControlPanel title="Execution Engine" actions={EXECUTION_ACTIONS} onResult={onResult}>
        These run real <code>systemctl</code> commands on the ExecutionEngine host.
        <b> Stop / Restart interrupt live order management</b> until the engine is back.
        Deploy pulls <code>main</code>, builds, and restarts the engine only if anything changed.
      </ControlPanel>
      <ControlPanel title="Decision Engine" actions={DECISION_ACTIONS} onResult={onResult}>
        These run real <code>systemctl</code> commands on the DecisionEngine host.
        <b> Stop / Restart pause auto-trading, scans, backtests and the DecisionEngine bot</b>; after a stop,
        DecisionEngine must be started again on the server (<code>systemctl start decision-engine</code>).
        Deploy pulls <code>main</code>, builds, and restarts DecisionEngine only if anything changed.
      </ControlPanel>
    </>
  );
}

function ControlPanel({ title, actions, onResult, children }) {
  const [confirmText, setConfirmText] = useState({});
  const [busy, setBusy] = useState(null);

  const run = async (key, label, action) => {
    setBusy(key);
    await report(onResult, label, action);
    setBusy(null);
    setConfirmText((c) => ({ ...c, [key]: "" }));
  };

  return (
    <div className="panel">
      <h3 style={{ marginTop: 0 }}>{title}</h3>
      <div className="banner danger">{children}</div>
      <div className="danger-zone" style={{ display: "grid", gap: 14, gridTemplateColumns: "minmax(0, 1fr)" }}>
        {actions.map(([key, label, phrase, guarded, action]) => {
          const typed = confirmText[key] || "";
          const ready = !guarded || typed.trim().toLowerCase() === phrase;
          return (
            <div key={key} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <div style={{ minWidth: 130, fontWeight: 600 }}>{label}</div>
              {guarded && (
                <input placeholder={`type "${phrase}" to confirm`} style={{ width: 220 }} value={typed}
                       onChange={(e) => setConfirmText((c) => ({ ...c, [key]: e.target.value }))} />
              )}
              <button disabled={busy === key || !ready} onClick={() => run(key, label, action)}
                      style={guarded ? { background: "var(--red)", color: "#fff" } : undefined}>
                {busy === key ? "Sending…" : label}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

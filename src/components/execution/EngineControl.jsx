import { useState } from "react";
import { execApi } from "../../api/executionClient";
import { useAuth } from "../../context/AuthContext";
import { report } from "./common";

// These run `sudo systemctl {start,restart,stop} <unit>` on the ExecutionEngine host (unit from
// application.engine.service-name). Stop / restart end the live process, so they need a typed confirmation.
const ACTIONS = [
  ["start", "Start engine", "start engine", false, execApi.startEngine],
  ["restart", "Restart engine", "restart engine", true, execApi.restartEngine],
  ["stop", "Stop engine", "stop engine", true, execApi.stopEngine],
];

export default function EngineControl({ onResult }) {
  const { isAdmin } = useAuth();
  const [confirmText, setConfirmText] = useState({});
  const [busy, setBusy] = useState(null);

  if (!isAdmin) {
    return <div className="panel"><h3 style={{ marginTop: 0 }}>Engine Control</h3><div className="empty">Starting, restarting and stopping the engine needs the ADMIN role.</div></div>;
  }

  const run = async (key, label, action) => {
    setBusy(key);
    await report(onResult, label, action);
    setBusy(null);
    setConfirmText((c) => ({ ...c, [key]: "" }));
  };

  return (
    <div className="panel">
      <h3 style={{ marginTop: 0 }}>Engine Control</h3>
      <div className="banner danger">
        These run real <code>systemctl</code> commands on the ExecutionEngine host.
        <b> Stop / Restart interrupt live order management</b> until the engine is back.
      </div>
      <div className="danger-zone" style={{ display: "grid", gap: 14, gridTemplateColumns: "minmax(0, 1fr)" }}>
        {ACTIONS.map(([key, label, phrase, guarded, action]) => {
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

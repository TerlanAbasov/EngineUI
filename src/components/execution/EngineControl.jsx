import { useCallback, useEffect, useState } from "react";
import { api } from "../../api/client";
import { execApi } from "../../api/executionClient";
import { useAuth } from "../../context/AuthContext";
import { report } from "./common";

// Pick an engine, click an action, click Confirm. Each action runs `sudo systemctl ...` on the server
// (see EngineService / EngineControlService); deploy starts the engine's deploy unit (pull main, build, restart).
const APPS = {
  execution: {
    name: "Execution Engine",
    status: async () => {
      const s = await execApi.status();
      return { online: true, uptimeSeconds: s?.uptimeSeconds, detail: s?.connected ? "IB gateway connected" : "IB gateway disconnected" };
    },
    actions: [
      { key: "deploy", label: "Deploy latest main", icon: "🚀", tone: "accent", run: execApi.deployEngine,
        hint: "Pull main, build, restart only if anything changed.",
        warn: "If main has new commits, the engine restarts and order management pauses for about a minute. A failed build keeps the running version and is reported in Telegram." },
      { key: "restart", label: "Restart", icon: "🔄", tone: "amber", run: execApi.restartEngine,
        hint: "Stop and start the running version.",
        warn: "Live order management pauses until the engine is back, usually under a minute." },
      { key: "stop", label: "Stop", icon: "⏹", tone: "red", run: execApi.stopEngine,
        hint: "Shut the engine down.",
        warn: "No orders are managed until someone starts it again." },
      { key: "start", label: "Start", icon: "▶", tone: "green", run: execApi.startEngine,
        hint: "Start the engine if it is stopped.",
        warn: "Starts the engine service. Nothing happens if it is already running." },
    ],
  },
  decision: {
    name: "Decision Engine",
    status: async () => {
      await api.me();
      return { online: true, detail: "API reachable" };
    },
    actions: [
      { key: "deploy", label: "Deploy latest main", icon: "🚀", tone: "accent", run: api.deployDecisionEngine,
        hint: "Pull main, build, restart only if anything changed.",
        warn: "If main has new commits, DecisionEngine restarts: auto-trading, scans and its bot pause for about a minute. A failed build keeps the running version and is reported in Telegram." },
      { key: "restart", label: "Restart", icon: "🔄", tone: "amber", run: api.restartDecisionEngine,
        hint: "Stop and start the running version.",
        warn: "Auto-trading, scans, backtests and the DecisionEngine bot pause until it is back." },
      { key: "stop", label: "Stop", icon: "⏹", tone: "red", run: api.stopDecisionEngine,
        hint: "Shut DecisionEngine down.",
        warn: "It cannot be started from here afterwards: a stopped DecisionEngine must be started on the server (systemctl start decision-engine)." },
    ],
  },
  // EngineUI is static files with no backend: DecisionEngine starts its deploy unit (deploy-engineui) for it.
  ui: {
    name: "EngineUI",
    status: async () => ({ online: true, detail: "This page · deployed through DecisionEngine" }),
    actions: [
      { key: "deploy", label: "Deploy latest main", icon: "🚀", tone: "accent", run: api.deployEngineUi,
        hint: "Pull main, build and publish the UI.",
        warn: "Pages already open keep the old version until reloaded. Telegram says when the deploy finishes or fails; a failed build keeps the running version. Needs DecisionEngine to be running." },
    ],
  },
};

const POLL_MS = 10_000;

function uptime(seconds) {
  if (seconds == null) return null;
  const d = Math.floor(seconds / 86400), h = Math.floor((seconds % 86400) / 3600), m = Math.floor((seconds % 3600) / 60);
  return d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}m` : `${m}m`;
}

/** Online / offline of each app, polled while this page is open. */
function useEngineStatus() {
  const [status, setStatus] = useState({});
  const refresh = useCallback(async () => {
    const entries = await Promise.all(Object.entries(APPS).map(async ([id, app]) => {
      try {
        return [id, await app.status()];
      } catch {
        return [id, { online: false, detail: "Not reachable" }];
      }
    }));
    setStatus(Object.fromEntries(entries));
  }, []);
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, POLL_MS);
    return () => clearInterval(timer);
  }, [refresh]);
  return [status, refresh];
}

export default function EngineControl({ onResult }) {
  const { isAdmin } = useAuth();
  const [selected, setSelected] = useState("execution");
  const [pending, setPending] = useState(null); // the action waiting for Confirm
  const [busy, setBusy] = useState(null);
  const [status, refresh] = useEngineStatus();

  useEffect(() => {
    if (!pending) return undefined;
    const onKey = (e) => e.key === "Escape" && setPending(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pending]);

  if (!isAdmin) {
    return <div className="panel"><h3 style={{ marginTop: 0 }}>Engine Control</h3><div className="empty">Deploying, restarting and stopping the engines needs the ADMIN role.</div></div>;
  }

  const app = APPS[selected];

  const choose = (id) => {
    setSelected(id);
    setPending(null);
  };

  const confirm = async () => {
    const action = pending;
    setPending(null);
    setBusy(action.key);
    await report(onResult, `${app.name}: ${action.label}`, action.run);
    setBusy(null);
    setTimeout(refresh, 3000);
  };

  return (
    <div className="panel">
      <h3 style={{ marginTop: 0 }}>Engine Control</h3>

      <div className="ec-apps" role="radiogroup" aria-label="Engine">
        {Object.entries(APPS).map(([id, a]) => {
          const s = status[id];
          const up = uptime(s?.uptimeSeconds);
          return (
            <button key={id} type="button" role="radio" aria-checked={selected === id}
                    className={`ec-app ${selected === id ? "selected" : ""}`} onClick={() => choose(id)}>
              <span className="ec-app-name">{a.name}</span>
              <span className="ec-app-status">
                <span className={`status-dot ${s?.online ? "on" : ""}`} />
                {s == null ? "Checking…" : s.online ? `Online${up ? ` · up ${up}` : ""}` : "Offline"}
              </span>
              {s?.detail && <span className="ec-app-detail">{s.detail}</span>}
            </button>
          );
        })}
      </div>

      <div className="ec-actions">
        {app.actions.map((action) => (
          <button key={action.key} type="button"
                  className={`ec-action ${action.tone} ${pending?.key === action.key ? "armed" : ""}`}
                  disabled={busy != null} onClick={() => setPending(action)}>
            <span className="ec-action-icon" aria-hidden="true">{action.icon}</span>
            <span className="ec-action-label">{busy === action.key ? "Sending…" : action.label}</span>
            <span className="ec-action-hint">{action.hint}</span>
          </button>
        ))}
      </div>

      {pending && (
        <div className={`ec-confirm ${pending.tone}`} role="alertdialog" aria-label={`Confirm ${pending.label}`}>
          <div>
            <div className="ec-confirm-title">{pending.label} · {app.name}?</div>
            <div className="ec-confirm-text">{pending.warn}</div>
          </div>
          <div className="ec-confirm-buttons">
            <button type="button" className="secondary" onClick={() => setPending(null)}>Cancel</button>
            <button type="button" className={`ec-confirm-go ${pending.tone}`} onClick={confirm} autoFocus>
              {pending.icon} {pending.label}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

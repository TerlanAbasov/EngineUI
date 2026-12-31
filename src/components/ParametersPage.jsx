import { useCallback, useEffect, useState } from "react";
import { api } from "../api/client";
import { execApi } from "../api/executionClient";
import { useAuth } from "../context/AuthContext";

/**
 * The engines' runtime parameters (table app_param): for each key the value in use, its default and whether a row
 * overrides it. Every change applies without a restart. Admins edit; everyone else sees the values.
 */
const ENGINES = [
  {
    id: "execution",
    title: "ExecutionEngine",
    hint: "Order handling, IB connection, job intervals and Telegram notices.",
    list: () => execApi.params(),
    set: (key, value) => execApi.setParam(key, value),
    reset: (key) => execApi.resetParam(key),
  },
  {
    id: "decision",
    title: "DecisionEngine",
    hint: "Backtests, market data, the auto-trading tick and its Telegram bot.",
    list: () => api.params(),
    set: (key, value) => api.setParam(key, value),
    reset: (key) => api.resetParam(key),
  },
];

const KIND_HINT = {
  DURATION: "a duration: 500ms, 15s, 10m, 1h",
  BOOL: "true or false",
  INT: "a whole number",
  DECIMAL: "a number",
  CHOICE: "iex, sip or delayed_sip",
  CHAT_ID: "a chat id (negative for a group) or @channel",
  USERNAME: "the bot's username, without @",
  CRON: "second minute hour day month weekday, e.g. 0 30 16 * * MON-FRI",
  ZONE: "a time zone, e.g. America/New_York",
};

const range = (p) => (p.min != null && p.max != null ? `${p.min} – ${p.max}` : null);
const when = (v) => (v ? String(v).replace("T", " ").slice(0, 16) : "");

function ParamRow({ param, isAdmin, onSave, onReset }) {
  const [draft, setDraft] = useState(param.value ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => setDraft(param.value ?? ""), [param.value]);

  const dirty = draft.trim() !== (param.value ?? "");
  const run = async (action) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const save = () => run(() => onSave(param.key, draft.trim()));
  const reset = () => {
    if (window.confirm(`Reset ${param.key} to its default (${param.defaultValue || "empty"})?`)) run(() => onReset(param.key));
  };

  const isBool = param.kind === "BOOL";
  return (
    <tr>
      <td style={{ textAlign: "left", verticalAlign: "top" }}>
        <div style={{ fontFamily: "var(--mono, monospace)", fontWeight: 600 }}>{param.key}</div>
        <div className="muted" style={{ fontSize: 12, marginTop: 3, whiteSpace: "normal", maxWidth: 420 }}>{param.description}</div>
      </td>
      <td style={{ textAlign: "left", verticalAlign: "top", minWidth: 230 }}>
        {isAdmin ? (
          <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            {isBool ? (
              <select value={draft} disabled={busy} onChange={(e) => setDraft(e.target.value)}>
                <option value="true">true</option>
                <option value="false">false</option>
              </select>
            ) : (
              <input value={draft} disabled={busy} style={{ width: param.kind === "CRON" ? 190 : 150 }}
                     placeholder={param.kind ? KIND_HINT[param.kind] : ""} title={KIND_HINT[param.kind] || ""}
                     onChange={(e) => setDraft(e.target.value)}
                     onKeyDown={(e) => e.key === "Enter" && dirty && save()} />
            )}
            {dirty && <button className="xs" disabled={busy} onClick={save}>{busy ? "…" : "Save"}</button>}
            {!dirty && !param.overridden && draft.trim() !== "" && (
              <button className="secondary xs" disabled={busy} onClick={save}
                      title="Write this value into app_param, so it no longer depends on the server's configuration">
                {busy ? "…" : "Save to table"}
              </button>
            )}
            {dirty && <button className="secondary xs" disabled={busy} onClick={() => { setDraft(param.value ?? ""); setError(null); }}>Undo</button>}
          </div>
        ) : (
          <b>{param.value || <span className="muted">(empty)</span>}</b>
        )}
        {error && <div className="neg" style={{ fontSize: 12, marginTop: 4, whiteSpace: "normal", maxWidth: 320 }}>{error}</div>}
      </td>
      <td style={{ textAlign: "left", verticalAlign: "top" }}>
        <span className="muted">{param.defaultValue || "(empty)"}</span>
        {range(param) && <div className="muted" style={{ fontSize: 11 }}>range {range(param)}</div>}
      </td>
      <td style={{ textAlign: "left", verticalAlign: "top" }}>
        {param.overridden ? (
          <>
            <span className="pill warn" title="A row in app_param sets it">overridden</span>
            <div className="muted" style={{ fontSize: 11, marginTop: 3 }}>{param.updatedBy}{param.updatedAt ? ` · ${when(param.updatedAt)}` : ""}</div>
          </>
        ) : (
          <span className="pill neutral">default</span>
        )}
      </td>
      {isAdmin && (
        <td style={{ verticalAlign: "top" }}>
          {param.overridden && <button className="secondary xs" disabled={busy} onClick={reset}>Reset</button>}
        </td>
      )}
    </tr>
  );
}

function EngineParams({ engine, isAdmin, filter }) {
  const [params, setParams] = useState(null);
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);

  const load = useCallback(async () => {
    try {
      setParams(await engine.list());
      setError(null);
    } catch (e) {
      setError(e.message);
    }
  }, [engine]);
  useEffect(() => { load(); }, [load]);

  const replace = (updated) => setParams((list) => list.map((p) => (p.key === updated.key ? updated : p)));
  const onSave = async (key, value) => {
    const updated = await engine.set(key, value);
    replace(updated);
    setNote(`${key} set to ${updated.value}`);
  };
  const onReset = async (key) => {
    const updated = await engine.reset(key);
    replace(updated);
    setNote(`${key} back to its default (${updated.value || "empty"})`);
  };

  const q = filter.trim().toLowerCase();
  const shown = (params || []).filter((p) => !q || p.key.toLowerCase().includes(q) || (p.description || "").toLowerCase().includes(q));
  const overridden = (params || []).filter((p) => p.overridden).length;
  // Defaults with a value that have no row yet (an empty default needs no row: empty is what the code has too)
  const unstored = (params || []).filter((p) => !p.overridden && (p.value ?? "") !== "");
  const [storing, setStoring] = useState(false);
  const [failures, setFailures] = useState([]);
  const storeAll = async () => {
    const list = unstored.map((p) => `${p.key} = ${p.value}`).join("\n");
    if (!window.confirm(`Write these ${unstored.length} values into the table? Nothing changes in use; afterwards they no longer depend on the configuration files.\n\n${list}`)) return;
    setStoring(true);
    setNote(null);
    const failed = [];
    for (const p of unstored) {
      try {
        replace(await engine.set(p.key, p.value));
      } catch (e) {
        failed.push(`${p.key}: ${e.message}`);
      }
    }
    setStoring(false);
    setFailures(failed);
    if (failed.length) setNote(`${unstored.length - failed.length} of ${unstored.length} values stored in the table`);
    else setNote(`${unstored.length} values stored in the table`);
  };

  return (
    <div className="panel">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <h2 style={{ margin: 0 }}>{engine.title}</h2>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {params && <span className="muted" style={{ fontSize: 12 }}>{params.length} parameters · {overridden} overridden</span>}
          {isAdmin && unstored.length > 0 && (
            <button className="secondary xs" disabled={storing} onClick={storeAll}
                    title="Write every value still coming from code or configuration into app_param">
              {storing ? "Storing…" : `Save all ${unstored.length} defaults to table`}
            </button>
          )}
          <button className="secondary xs" onClick={load}>Refresh</button>
        </div>
      </div>
      <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>{engine.hint}</div>
      {error && <div className="banner warn" style={{ marginTop: 10 }}>{engine.title} is not answering: {error}</div>}
      {note && <div className="banner" style={{ marginTop: 10 }}>✓ {note}. It applies without a restart.</div>}
      {failures.length > 0 && <div className="banner warn" style={{ marginTop: 10 }}>Not stored: {failures.join("; ")}</div>}
      {!params && !error && <div className="muted" style={{ marginTop: 10 }}>Loading…</div>}
      {params && (
        <div className="table-scroll" style={{ marginTop: 10 }}>
          <table>
            <thead>
              <tr><th style={{ textAlign: "left" }}>Parameter</th><th style={{ textAlign: "left" }}>Value in use</th>
                <th style={{ textAlign: "left" }}>Default</th><th style={{ textAlign: "left" }}>Source</th>{isAdmin && <th />}</tr>
            </thead>
            <tbody>
              {shown.map((p) => <ParamRow key={p.key} param={p} isAdmin={isAdmin} onSave={onSave} onReset={onReset} />)}
              {shown.length === 0 && <tr><td colSpan={isAdmin ? 5 : 4} className="muted">No parameter matches “{filter}”.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function ParametersPage() {
  const { isAdmin } = useAuth();
  const [filter, setFilter] = useState("");
  return (
    <div style={{ display: "grid", gap: 14, gridTemplateColumns: "minmax(0, 1fr)" }}>
      <div className="panel">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <h2 style={{ margin: 0 }}>Parameters</h2>
          <input placeholder="Filter, e.g. telegram or interval" value={filter} onChange={(e) => setFilter(e.target.value)} style={{ width: 260 }} />
        </div>
        <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
          Settings the engines read from the database. A saved value overrides the default and applies within a second, no
          restart; Reset goes back to the default. Each change is logged with your name and announced in Telegram.
          Secrets, connection settings and the account stay in the servers' configuration.
          {!isAdmin && " Changing parameters needs the ADMIN role."}
        </div>
      </div>
      {ENGINES.map((engine) => <EngineParams key={engine.id} engine={engine} isAdmin={isAdmin} filter={filter} />)}
    </div>
  );
}

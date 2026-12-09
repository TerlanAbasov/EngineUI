import { useState } from "react";
import { execApi, KILL_ACTIONS, KILL_SCOPES } from "../../api/executionClient";
import { usePolling } from "../../hooks/usePolling";
import { useAuth } from "../../context/AuthContext";
import { StatusPill } from "../ui";
import { Field, fmtTs, num, report } from "./common";

const EMPTY = { scope: "SYMBOL", scopeValue: "", triggerAction: "BLOCK_NEW_ORDERS", maxDailyLoss: "", maxOrderCount: "",
  maxErrorCount: "", orderWindowMinutes: "", scheduledStart: "", scheduledEnd: "" };

const ACTION_HELP = {
  BLOCK_NEW_ORDERS: "only refuse new orders",
  CANCEL_OPEN_ORDERS: "also cancel working orders in scope",
  CLOSE_POSITIONS: "also close positions in scope at market",
  ALL: "block, cancel working orders and close positions",
};

const orNull = (v) => (v === "" || v == null ? null : v);

function KillSwitchForm({ initial, onSave, onCancel }) {
  const [form, setForm] = useState(initial);
  const [error, setError] = useState(null);
  const upd = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const save = async () => {
    setError(null);
    try {
      await onSave({
        scope: form.scope, scopeValue: form.scope === "GLOBAL" ? null : form.scopeValue, triggerAction: form.triggerAction,
        maxDailyLoss: orNull(form.maxDailyLoss), maxOrderCount: orNull(form.maxOrderCount),
        maxErrorCount: orNull(form.maxErrorCount), orderWindowMinutes: orNull(form.orderWindowMinutes),
        scheduledStart: orNull(form.scheduledStart), scheduledEnd: orNull(form.scheduledEnd),
      });
    } catch (e) {
      setError(e.message);
    }
  };
  return (
    <div className="panel" style={{ background: "var(--panel2)" }}>
      <h3 style={{ marginTop: 0 }}>{initial.id ? "Edit kill switch" : "New kill switch"}</h3>
      {error && <div className="banner danger">{error}</div>}
      <div className="form-grid">
        <Field label="Scope">
          <select value={form.scope} onChange={(e) => upd("scope", e.target.value)} style={{ width: "100%" }}>
            {KILL_SCOPES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </Field>
        {form.scope !== "GLOBAL" && (
          <Field label={form.scope === "SYMBOL" ? "Symbol" : "Strategy name"}>
            <input value={form.scopeValue || ""} onChange={(e) => upd("scopeValue", e.target.value)} style={{ width: "100%" }} />
          </Field>
        )}
        <Field label="When activated">
          <select value={form.triggerAction} onChange={(e) => upd("triggerAction", e.target.value)} style={{ width: "100%" }}>
            {KILL_ACTIONS.map((a) => <option key={a} value={a}>{a} — {ACTION_HELP[a]}</option>)}
          </select>
        </Field>
      </div>
      <div className="muted" style={{ fontSize: 12, margin: "12px 0 6px" }}>
        Automatic limits (optional) — the engine checks them every 30 s and activates the switch when one is reached.
      </div>
      <div className="form-grid">
        <Field label="Max daily loss"><input type="number" step="any" value={form.maxDailyLoss ?? ""} onChange={(e) => upd("maxDailyLoss", e.target.value)} style={{ width: "100%" }} /></Field>
        <Field label="Max entry orders"><input type="number" value={form.maxOrderCount ?? ""} onChange={(e) => upd("maxOrderCount", e.target.value)} style={{ width: "100%" }} /></Field>
        <Field label="Max broker errors"><input type="number" value={form.maxErrorCount ?? ""} onChange={(e) => upd("maxErrorCount", e.target.value)} style={{ width: "100%" }} /></Field>
        <Field label="Window (min)" hint="default 60"><input type="number" value={form.orderWindowMinutes ?? ""} onChange={(e) => upd("orderWindowMinutes", e.target.value)} style={{ width: "100%" }} /></Field>
        <Field label="Blocks from" hint="engine time"><input type="time" value={form.scheduledStart || ""} onChange={(e) => upd("scheduledStart", e.target.value)} style={{ width: "100%" }} /></Field>
        <Field label="Blocks until"><input type="time" value={form.scheduledEnd || ""} onChange={(e) => upd("scheduledEnd", e.target.value)} style={{ width: "100%" }} /></Field>
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <button disabled={form.scope !== "GLOBAL" && !String(form.scopeValue || "").trim()} onClick={save}>Save</button>
        <button className="secondary" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

export default function RiskPanel({ onResult }) {
  const { isAdmin } = useAuth();
  const [editing, setEditing] = useState(null);
  const { data, error, reload } = usePolling(execApi.killSwitches, 10000);

  const save = async (body) => {
    if (editing.id) await execApi.updateKillSwitch(editing.id, body);
    else await execApi.createKillSwitch(body);
    onResult({ label: "Kill switch saved", message: `${body.scope} ${body.scopeValue || ""}`.trim(), ok: true });
    setEditing(null);
    reload();
  };

  const activate = async (k) => {
    const detail = window.prompt(`Activate the ${k.scope} ${k.scopeValue || ""} kill switch (${ACTION_HELP[k.triggerAction]}). Note:`, "");
    if (detail === null) return;
    await report(onResult, `Activate kill switch ${k.scope} ${k.scopeValue || ""}`, () => execApi.activateKillSwitch(k.id, detail));
    reload();
  };
  const deactivate = async (k) => {
    if (!window.confirm(`Deactivate the ${k.scope} ${k.scopeValue || ""} kill switch? Orders in its scope are allowed again.`)) return;
    await report(onResult, `Deactivate kill switch ${k.scope} ${k.scopeValue || ""}`, async () => { await execApi.deactivateKillSwitch(k.id); return "Deactivated"; });
    reload();
  };
  const remove = async (k) => {
    if (!window.confirm(`Delete the ${k.scope} ${k.scopeValue || ""} kill switch?`)) return;
    await report(onResult, "Delete kill switch", async () => { await execApi.deleteKillSwitch(k.id); return "Deleted"; });
    reload();
  };

  const toForm = (k) => ({ ...EMPTY, ...Object.fromEntries(Object.entries(k).map(([key, v]) => [key, v ?? ""])),
    scheduledStart: k.scheduledStart ? k.scheduledStart.slice(0, 5) : "", scheduledEnd: k.scheduledEnd ? k.scheduledEnd.slice(0, 5) : "" });

  return (
    <div style={{ display: "grid", gap: 14, gridTemplateColumns: "minmax(0, 1fr)" }}>
      {editing && <KillSwitchForm initial={editing} onSave={save} onCancel={() => setEditing(null)} />}
      <div className="panel">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <h3 style={{ margin: 0 }}>Kill switches</h3>
          {isAdmin && <button className="xs" onClick={() => setEditing({ ...EMPTY })}>New kill switch</button>}
        </div>
        <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
          An active switch refuses every new order (alerts, DecisionEngine, manual trades) for its scope.
          {!isAdmin && " Changing switches needs the ADMIN role."}
        </div>
        {error && <div className="banner warn">{error}</div>}
        <div className="table-scroll" style={{ marginTop: 10 }}>
          <table>
            <thead><tr><th>Scope</th><th>State</th><th>On activation</th><th>Limits</th><th>Schedule</th><th>Last activated</th><th>Last deactivated</th>{isAdmin && <th />}</tr></thead>
            <tbody>
              {(data || []).map((k) => (
                <tr key={k.id}>
                  <td style={{ textAlign: "left" }}><b>{k.scope}</b> {k.scopeValue}</td>
                  <td>{k.active ? <StatusPill value={k.blockingNow ? "BLOCKING" : "ACTIVE (outside window)"} /> : <span className="muted">off</span>}</td>
                  <td>{k.triggerAction}</td>
                  <td style={{ fontSize: 12 }}>
                    {[k.maxDailyLoss != null && `loss ≥ ${num(k.maxDailyLoss)}`, k.maxOrderCount != null && `${k.maxOrderCount} orders`,
                      k.maxErrorCount != null && `${k.maxErrorCount} errors`].filter(Boolean).join(" · ") || "–"}
                    {(k.maxOrderCount != null || k.maxErrorCount != null) && <span className="muted"> / {k.orderWindowMinutes || 60} min</span>}
                  </td>
                  <td>{k.scheduledStart ? `${k.scheduledStart.slice(0, 5)}–${k.scheduledEnd.slice(0, 5)}` : "always"}</td>
                  <td style={{ fontSize: 12 }}>{k.activatedAt ? <>{fmtTs(k.activatedAt)} by {k.activatedBy}<div className="muted">{k.reason}{k.reasonDetail ? `: ${k.reasonDetail}` : ""}</div></> : "–"}</td>
                  <td style={{ fontSize: 12 }}>{k.deactivatedAt ? `${fmtTs(k.deactivatedAt)} by ${k.deactivatedBy}` : "–"}</td>
                  {isAdmin && (
                    <td style={{ whiteSpace: "nowrap" }}>
                      {k.active
                        ? <button className="secondary xs" onClick={() => deactivate(k)}>Deactivate</button>
                        : <button className="xs" style={{ background: "var(--red)", color: "#fff" }} onClick={() => activate(k)}>Activate</button>}{" "}
                      <button className="secondary xs" onClick={() => setEditing(toForm(k))}>Edit</button>{" "}
                      {!k.active && <button className="secondary xs danger" onClick={() => remove(k)}>Delete</button>}
                    </td>
                  )}
                </tr>
              ))}
              {data && data.length === 0 && <tr><td colSpan={8} className="muted" style={{ textAlign: "center" }}>No kill switches yet. The dashboard's “Stop all trading” creates the global one when needed.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

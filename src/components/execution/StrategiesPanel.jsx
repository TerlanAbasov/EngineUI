import { useEffect, useMemo, useRef, useState } from "react";
import { execApi, IB_ORDER_TYPES, POSITION_TYPES, STRATEGY_TYPES } from "../../api/executionClient";
import { usePolling } from "../../hooks/usePolling";
import { useAuth } from "../../context/AuthContext";
import { StatusPill } from "../ui";
import { Field, num, pnlCls, report } from "./common";

const EMPTY = {
  name: "", type: "ALERT", positionType: "LONG", buyOrderType: "LMT", buyLimitCeiling: "1.005",
  sellOrderType: "LMT", sellLimitFloor: "0.995", maxPositionAmount: "", takeProfitPercentage: "5",
  stopLossPercentage: "2", description: "",
  stopMode: "FIXED", trailingStopPercentage: "", trailActivationPercentage: "",
  takeProfitMode: "FIXED", lockInTrailingPercentage: "",
};

const STOP_MODES = [
  ["FIXED", "Fixed"],
  ["TRAILING", "Trailing from entry"],
  ["FIXED_THEN_TRAIL", "Fixed, then trailing"],
];
const TAKE_PROFIT_MODES = [
  ["FIXED", "Fixed target"],
  ["NONE", "None (stop or signal exits)"],
  ["TRAIL_AFTER_TARGET", "Trail after target"],
];

/** A blank optional percentage is sent as null (the server then uses its default), never as 0. */
const optional = (v) => (v === "" || v == null ? null : Number(v));
const fmt2 = (v) => (Math.round(v * 100) / 100).toFixed(2);

/** The same rules ExecutionEngine checks (ProtectiveOrders.problem), so the form can say why before saving. */
function protectionProblem(f) {
  const sl = Number(f.stopLossPercentage);
  const tp = Number(f.takeProfitPercentage);
  const trail = f.trailingStopPercentage === "" ? sl : Number(f.trailingStopPercentage);
  if (!(sl > 0 && sl < 100)) return "Stop loss % must be above 0 and below 100.";
  if (!(tp > 0)) return "Take profit % must be above 0.";
  if (f.stopMode !== "FIXED" && !(trail > 0 && trail <= 50)) return "Trailing stop % must be above 0 and at most 50.";
  if (f.stopMode === "FIXED_THEN_TRAIL" && !(Number(f.trailActivationPercentage) > 0)) {
    return "Set the activation %: the profit at which the stop starts trailing.";
  }
  if (f.takeProfitMode === "TRAIL_AFTER_TARGET") {
    if (f.stopMode !== "FIXED") return "Trail after target works with a Fixed stop only: a trailing stop already locks in profit.";
    const lock = Number(f.lockInTrailingPercentage);
    if (!(lock > 0 && lock <= 50)) return "Lock-in trailing % must be above 0 and at most 50.";
    if (lock >= tp) return "Lock-in trailing % must be below the take profit %, or reaching the target locks in no profit.";
  }
  return null;
}

/** A worked example for a long filled at 100 (a short mirrors it). */
function protectionExample(f) {
  if (protectionProblem(f)) return null;
  const sl = Number(f.stopLossPercentage);
  const tp = Number(f.takeProfitPercentage);
  const trail = f.trailingStopPercentage === "" ? sl : Number(f.trailingStopPercentage);
  const parts = [];
  if (f.stopMode === "FIXED") parts.push(`stop ${fmt2(100 - sl)}`);
  if (f.stopMode === "TRAILING") {
    parts.push(`stop starts at ${fmt2(100 - trail)} and trails ${trail}% below the highest price; at 105 it is ${fmt2(105 * (1 - trail / 100))}`);
  }
  if (f.stopMode === "FIXED_THEN_TRAIL") {
    const act = Number(f.trailActivationPercentage);
    const at = 100 + act;
    const after = Math.max(100 - sl, at * (1 - trail / 100));
    parts.push(`stop ${fmt2(100 - sl)} until ${fmt2(at)}, then trails ${trail}% (at ${fmt2(at)} it is ${fmt2(after)})`);
  }
  if (f.takeProfitMode === "FIXED") parts.push(`take profit ${fmt2(100 + tp)}`);
  if (f.takeProfitMode === "NONE") parts.push("no take profit");
  if (f.takeProfitMode === "TRAIL_AFTER_TARGET") {
    const lock = Number(f.lockInTrailingPercentage);
    parts.push(`no sell at ${fmt2(100 + tp)}: there the stop becomes a ${lock}% trail (${fmt2((100 + tp) * (1 - lock / 100))})`);
  }
  return `Long filled at 100: ${parts.join("; ")}.`;
}

/** Short text for the strategies table. */
export function protectionSummary(s) {
  const trail = s.trailingStopPercentage ?? s.stopLossPercentage;
  const stop = s.stopMode === "TRAILING" ? `trail ${trail}%`
    : s.stopMode === "FIXED_THEN_TRAIL" ? `SL ${s.stopLossPercentage}% → trail ${trail}% after +${s.trailActivationPercentage}%`
    : `SL ${s.stopLossPercentage}%`;
  const takeProfit = s.takeProfitMode === "NONE" ? "no TP"
    : s.takeProfitMode === "TRAIL_AFTER_TARGET" ? `at +${s.takeProfitPercentage}% trail ${s.lockInTrailingPercentage}%`
    : `TP ${s.takeProfitPercentage}%`;
  return `${takeProfit} / ${stop}`;
}

function StrategyForm({ initial, onSave, onCancel }) {
  // older strategies have no modes yet: they are FIXED / FIXED, as the server treats them
  const [form, setForm] = useState({
    ...initial,
    stopMode: initial.stopMode || "FIXED",
    takeProfitMode: initial.takeProfitMode || "FIXED",
    trailingStopPercentage: initial.trailingStopPercentage ?? "",
    trailActivationPercentage: initial.trailActivationPercentage ?? "",
    lockInTrailingPercentage: initial.lockInTrailingPercentage ?? "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const upd = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const editing = !!initial.id;
  const panelRef = useRef(null);
  // the form opens above the table: bring it into view, and put the cursor in its first field
  useEffect(() => {
    panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    panelRef.current?.querySelector("input:not([disabled]), select")?.focus({ preventScroll: true });
  }, [initial]);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await onSave({
        ...form,
        buyLimitCeiling: Number(form.buyLimitCeiling), sellLimitFloor: Number(form.sellLimitFloor),
        maxPositionAmount: Number(form.maxPositionAmount), takeProfitPercentage: Number(form.takeProfitPercentage),
        stopLossPercentage: Number(form.stopLossPercentage), description: form.description || null,
        stopMode: form.stopMode, takeProfitMode: form.takeProfitMode,
        // a percentage the chosen modes don't use is cleared, so nothing stale is stored
        trailingStopPercentage: form.stopMode === "FIXED" ? null : optional(form.trailingStopPercentage),
        trailActivationPercentage: form.stopMode === "FIXED_THEN_TRAIL" ? optional(form.trailActivationPercentage) : null,
        lockInTrailingPercentage: form.takeProfitMode === "TRAIL_AFTER_TARGET" ? optional(form.lockInTrailingPercentage) : null,
      });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const problem = protectionProblem(form);
  const example = protectionExample(form);
  const pct = (k, extra = {}) => (
    <input type="number" step="0.01" min="0.01" value={form[k]} onChange={(e) => upd(k, e.target.value)} style={{ width: "100%" }} {...extra} />
  );
  const labelled = (k, options) => (
    <select value={form[k]} onChange={(e) => upd(k, e.target.value)} style={{ width: "100%" }}>
      {options.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
    </select>
  );

  const select = (k, values) => (
    <select value={form[k]} onChange={(e) => upd(k, e.target.value)} style={{ width: "100%" }}>
      {values.map((v) => <option key={v}>{v}</option>)}
    </select>
  );

  return (
    <div className="panel" ref={panelRef} style={{ background: "var(--panel2)", scrollMarginTop: 16 }}
         onKeyDown={(e) => e.key === "Escape" && onCancel()}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <h3 style={{ margin: 0 }}>{editing ? `Edit ${initial.name}` : "New strategy"}</h3>
        <button className="secondary xs" onClick={onCancel} title="Close (Esc)">✕</button>
      </div>
      <div className="banner">
        Alerts and DecisionEngine find a strategy by its <b>exact name</b>, so the name can't change later.
        Quantity = max position amount ÷ bar high. A limit BUY is placed at close × buy ceiling, a limit SELL at
        open × sell floor; take-profit and stop-loss are percentages of the bar.
      </div>
      {error && <div className="banner danger">{error}</div>}
      <div className="form-grid">
        <Field label="Name"><input disabled={editing} value={form.name} onChange={(e) => upd("name", e.target.value)} style={{ width: "100%" }} /></Field>
        <Field label="Source">{select("type", STRATEGY_TYPES)}</Field>
        <Field label="Position type">{select("positionType", POSITION_TYPES)}</Field>
        <Field label="Max position amount"><input type="number" step="any" value={form.maxPositionAmount} onChange={(e) => upd("maxPositionAmount", e.target.value)} style={{ width: "100%" }} /></Field>
        <Field label="Buy order type">{select("buyOrderType", IB_ORDER_TYPES)}</Field>
        <Field label="Buy limit ceiling"><input type="number" step="0.001" value={form.buyLimitCeiling} onChange={(e) => upd("buyLimitCeiling", e.target.value)} style={{ width: "100%" }} /></Field>
        <Field label="Sell order type">{select("sellOrderType", IB_ORDER_TYPES)}</Field>
        <Field label="Sell limit floor"><input type="number" step="0.001" value={form.sellLimitFloor} onChange={(e) => upd("sellLimitFloor", e.target.value)} style={{ width: "100%" }} /></Field>
      </div>
      <h4 style={{ margin: "14px 0 6px" }}>Protective orders</h4>
      <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>
        Sent to IB with every entry as GTC orders, so they stay in place overnight and while this app is down.
        A strategy's own exit signal cancels them first. Changes apply to new entries only; open positions keep the
        orders they were placed with.
      </div>
      <div className="form-grid">
        <Field label="Stop">{labelled("stopMode", STOP_MODES)}</Field>
        <Field label="Stop loss %">{pct("stopLossPercentage")}</Field>
        {form.stopMode !== "FIXED" && (
          <Field label="Trailing %">{pct("trailingStopPercentage", { placeholder: `blank = stop loss % (${form.stopLossPercentage || "–"})` })}</Field>
        )}
        {form.stopMode === "FIXED_THEN_TRAIL" && (
          <Field label="Start trailing at profit %">{pct("trailActivationPercentage")}</Field>
        )}
        <Field label="Take profit">{labelled("takeProfitMode", TAKE_PROFIT_MODES)}</Field>
        <Field label={form.takeProfitMode === "NONE" ? "Take profit % (not used)" : form.takeProfitMode === "TRAIL_AFTER_TARGET" ? "Target %" : "Take profit %"}>
          {pct("takeProfitPercentage")}
        </Field>
        {form.takeProfitMode === "TRAIL_AFTER_TARGET" && (
          <Field label="Lock-in trailing %">{pct("lockInTrailingPercentage")}</Field>
        )}
      </div>
      {form.takeProfitMode === "TRAIL_AFTER_TARGET" && form.stopMode !== "FIXED" && (
        <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>Trail after target needs a Fixed stop.</div>
      )}
      {problem ? <div className="banner warn" style={{ marginTop: 10 }}>{problem}</div>
        : example && <div className="banner" style={{ marginTop: 10 }}>{example}<div className="muted" style={{ fontSize: 11, marginTop: 4 }}>The fixed stop and target are measured from the signal bar's low and high, so the real prices differ a little. A short mirrors all of it.</div></div>}
      <Field label="Description" style={{ marginTop: 12 }}>
        <input value={form.description || ""} onChange={(e) => upd("description", e.target.value)} style={{ width: "100%" }} />
      </Field>
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <button disabled={busy || !form.name.trim() || !form.maxPositionAmount || !!problem} onClick={save}>{busy ? "Saving…" : "Save"}</button>
        <button className="secondary" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

export default function StrategiesPanel({ onResult }) {
  const { isAdmin } = useAuth();
  const [showDeleted, setShowDeleted] = useState(false);
  const [editing, setEditing] = useState(null);
  const { data, error, reload } = usePolling(() => execApi.strategies(showDeleted), 0, [showDeleted]);
  const { data: stats, reload: reloadStats } = usePolling(execApi.strategyStats, 30000);
  const statsById = useMemo(() => new Map((stats || []).map((s) => [s.strategyId, s])), [stats]);

  const refresh = () => { reload(); reloadStats(); };

  const save = async (body) => {
    const saved = editing.id ? await execApi.updateStrategy(editing.id, body) : await execApi.createStrategy(body);
    onResult({ label: `${editing.id ? "Update" : "Create"} strategy ${saved.name}`, message: `Saved (${saved.status})`, ok: true });
    setEditing(null);
    refresh();
  };

  const setStatus = async (s, status) => {
    const verb = status === "DELETED" ? "Delete" : status === "STOPPED" ? "Stop" : "Activate";
    const note = status === "STOPPED" ? " It will refuse new entries but may still close positions."
      : status === "DELETED" ? " Alerts and commands for it will be refused; its history stays." : "";
    if (!window.confirm(`${verb} strategy ${s.name}?${note}`)) return;
    await report(onResult, `${verb} strategy ${s.name}`, async () => {
      const r = status === "DELETED" ? await execApi.deleteStrategy(s.id) : await execApi.setStrategyStatus(s.id, status);
      return `${r.name} is now ${r.status}`;
    });
    refresh();
  };

  return (
    <div style={{ display: "grid", gap: 14, gridTemplateColumns: "minmax(0, 1fr)" }}>
      {editing && <StrategyForm initial={editing} onSave={save} onCancel={() => setEditing(null)} />}
      <div className="panel">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <h3 style={{ margin: 0 }}>Execution strategies</h3>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <label style={{ display: "flex", gap: 6, alignItems: "center", textTransform: "none" }}>
              <input type="checkbox" checked={showDeleted} onChange={(e) => setShowDeleted(e.target.checked)} /> show deleted
            </label>
            {isAdmin && <button className="xs" onClick={() => setEditing({ ...EMPTY })}>New strategy</button>}
          </div>
        </div>
        {!isAdmin && <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>Changing strategies needs the ADMIN role.</div>}
        {error && <div className="banner warn">{error}</div>}
        <div className="table-scroll" style={{ marginTop: 10 }}>
          <table>
            <thead><tr><th className="sticky-left">Name</th><th>Status</th><th>Source</th><th>Position</th><th>Max amount</th><th>Buy / Sell</th><th>TP / SL</th><th>Entries</th><th>Fills</th><th>Realized</th><th>Commission</th>{isAdmin && <th className="sticky-right">Actions</th>}</tr></thead>
            <tbody>
              {(data || []).map((s) => {
                const st = statsById.get(s.id);
                return (
                  <tr key={s.id} className={editing?.id === s.id ? "row-editing" : undefined}>
                    <td className="sticky-left strategy-name">
                      {isAdmin && s.status !== "DELETED"
                        ? <button className="link" onClick={() => setEditing({ ...s })} title="Edit">{s.name}</button>
                        : <b>{s.name}</b>}
                      {s.description && <div className="muted ellipsis" title={s.description}>{s.description}</div>}
                    </td>
                    <td><StatusPill value={s.status} /></td>
                    <td>{s.type}</td><td>{s.positionType}</td><td>{num(s.maxPositionAmount)}</td>
                    <td>{s.buyOrderType} ×{s.buyLimitCeiling} / {s.sellOrderType} ×{s.sellLimitFloor}</td>
                    <td style={{ whiteSpace: "nowrap" }}>{protectionSummary(s)}</td>
                    <td>{st ? `${st.filledEntries}/${st.entryOrders}` : "–"}</td>
                    <td>{st?.fills ?? "–"}</td>
                    <td className={pnlCls(st?.realizedPnl)}>{st ? num(st.realizedPnl) : "–"}</td>
                    <td>{st ? num(st.commission) : "–"}</td>
                    {isAdmin && (
                      <td className="sticky-right">
                        <div className="row-actions">
                          {s.status !== "DELETED" && (
                            <button className="secondary xs icon" onClick={() => setEditing({ ...s })}
                                    title={`Edit ${s.name}`} aria-label={`Edit ${s.name}`}>✎ Edit</button>
                          )}
                          {s.status === "ACTIVE"
                            ? <button className="secondary xs icon" onClick={() => setStatus(s, "STOPPED")}
                                      title="Stop: refuse new entries" aria-label={`Stop ${s.name}`}>⏸</button>
                            : <button className="secondary xs icon" onClick={() => setStatus(s, "ACTIVE")}
                                      title="Activate" aria-label={`Activate ${s.name}`}>▶</button>}
                          {s.status !== "DELETED" && (
                            <button className="secondary xs icon danger" onClick={() => setStatus(s, "DELETED")}
                                    title="Delete" aria-label={`Delete ${s.name}`}>🗑</button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
              {data && data.length === 0 && <tr><td colSpan={12} className="muted" style={{ textAlign: "center" }}>No strategies yet. Every strategy name that alerts or DecisionEngine send must exist here, or its orders are refused.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

import { useMemo, useState } from "react";
import { execApi, IB_ORDER_TYPES, POSITION_TYPES, STRATEGY_TYPES } from "../../api/executionClient";
import { usePolling } from "../../hooks/usePolling";
import { useAuth } from "../../context/AuthContext";
import { StatusPill } from "../ui";
import { Field, num, pnlCls, report } from "./common";

const EMPTY = {
  name: "", type: "ALERT", positionType: "LONG", buyOrderType: "LMT", buyLimitCeiling: "1.005",
  sellOrderType: "LMT", sellLimitFloor: "0.995", maxPositionAmount: "", takeProfitPercentage: "5",
  stopLossPercentage: "2", description: "",
};

function StrategyForm({ initial, onSave, onCancel }) {
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const upd = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const editing = !!initial.id;

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await onSave({
        ...form,
        buyLimitCeiling: Number(form.buyLimitCeiling), sellLimitFloor: Number(form.sellLimitFloor),
        maxPositionAmount: Number(form.maxPositionAmount), takeProfitPercentage: Number(form.takeProfitPercentage),
        stopLossPercentage: Number(form.stopLossPercentage), description: form.description || null,
      });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const select = (k, values) => (
    <select value={form[k]} onChange={(e) => upd(k, e.target.value)} style={{ width: "100%" }}>
      {values.map((v) => <option key={v}>{v}</option>)}
    </select>
  );

  return (
    <div className="panel" style={{ background: "var(--panel2)" }}>
      <h3 style={{ marginTop: 0 }}>{editing ? `Edit ${initial.name}` : "New strategy"}</h3>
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
        <Field label="Take profit %"><input type="number" value={form.takeProfitPercentage} onChange={(e) => upd("takeProfitPercentage", e.target.value)} style={{ width: "100%" }} /></Field>
        <Field label="Stop loss %"><input type="number" value={form.stopLossPercentage} onChange={(e) => upd("stopLossPercentage", e.target.value)} style={{ width: "100%" }} /></Field>
      </div>
      <Field label="Description" style={{ marginTop: 12 }}>
        <input value={form.description || ""} onChange={(e) => upd("description", e.target.value)} style={{ width: "100%" }} />
      </Field>
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <button disabled={busy || !form.name.trim() || !form.maxPositionAmount} onClick={save}>{busy ? "Saving…" : "Save"}</button>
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
            <thead><tr><th>Name</th><th>Status</th><th>Source</th><th>Position</th><th>Max amount</th><th>Buy / Sell</th><th>TP / SL</th><th>Entries</th><th>Fills</th><th>Realized</th><th>Commission</th>{isAdmin && <th />}</tr></thead>
            <tbody>
              {(data || []).map((s) => {
                const st = statsById.get(s.id);
                return (
                  <tr key={s.id}>
                    <td style={{ textAlign: "left" }}><b>{s.name}</b>{s.description && <div className="muted" style={{ fontSize: 11 }}>{s.description}</div>}</td>
                    <td><StatusPill value={s.status} /></td>
                    <td>{s.type}</td><td>{s.positionType}</td><td>{num(s.maxPositionAmount)}</td>
                    <td>{s.buyOrderType} ×{s.buyLimitCeiling} / {s.sellOrderType} ×{s.sellLimitFloor}</td>
                    <td>{s.takeProfitPercentage}% / {s.stopLossPercentage}%</td>
                    <td>{st ? `${st.filledEntries}/${st.entryOrders}` : "–"}</td>
                    <td>{st?.fills ?? "–"}</td>
                    <td className={pnlCls(st?.realizedPnl)}>{st ? num(st.realizedPnl) : "–"}</td>
                    <td>{st ? num(st.commission) : "–"}</td>
                    {isAdmin && (
                      <td style={{ whiteSpace: "nowrap" }}>
                        {s.status !== "DELETED" && <button className="secondary xs" onClick={() => setEditing({ ...s })}>Edit</button>}{" "}
                        {s.status === "ACTIVE" && <button className="secondary xs" onClick={() => setStatus(s, "STOPPED")}>Stop</button>}
                        {s.status !== "ACTIVE" && <button className="secondary xs" onClick={() => setStatus(s, "ACTIVE")}>Activate</button>}{" "}
                        {s.status !== "DELETED" && <button className="secondary xs danger" onClick={() => setStatus(s, "DELETED")}>Delete</button>}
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

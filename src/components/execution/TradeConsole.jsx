import { useState } from "react";
import { execApi } from "../../api/executionClient";
import { usePolling } from "../../hooks/usePolling";
import { report } from "./common";

// A manual BUY/SELL goes through a strategy exactly like an alert: the strategy decides order type, size
// (max position amount ÷ price), limit price and the take-profit / stop-loss bracket, and its position rules,
// status and the kill switches can refuse it. The reference price stands in for the bar's open/high/low/close.
export default function TradeConsole({ onResult }) {
  const { data: strategies } = usePolling(() => execApi.strategies(false), 0);
  const [form, setForm] = useState({ strategy: "", symbol: "", side: "BUY", price: "" });
  const [cancelId, setCancelId] = useState("");
  const [busy, setBusy] = useState(false);
  const upd = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const active = (strategies || []).filter((s) => s.status !== "DELETED");
  const ready = form.strategy && form.symbol.trim() && Number(form.price) > 0;

  const send = async () => {
    const strategy = active.find((s) => s.name === form.strategy);
    const qty = strategy ? Math.floor(Number(strategy.maxPositionAmount) / Number(form.price)) : "?";
    if (!window.confirm(`${form.side} ${form.symbol} via strategy "${form.strategy}" at reference price ${form.price} `
      + `(about ${qty} shares when opening) on the live paper account?`)) return;
    setBusy(true);
    const price = Number(form.price);
    await report(onResult, `${form.side} ${form.symbol.trim()} (${form.strategy})`, () => execApi.sendCommand({
      command: form.side, action: form.side, identifier: form.symbol.trim(), strategy: form.strategy,
      open: price, high: price, low: price, close: price,
    }));
    setBusy(false);
  };

  const cancel = async () => {
    const id = cancelId.trim();
    if (!id || !window.confirm(`Cancel working order(s) for "${id}"?`)) return;
    await report(onResult, `Cancel ${id}`, () => execApi.sendCommand({ command: "CANCEL_ORDER", identifier: id }));
    setCancelId("");
  };

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div className="panel">
        <h3 style={{ marginTop: 0 }}>Manual trade</h3>
        <div className="muted" style={{ fontSize: 12, marginBottom: 10 }}>
          Sent through a strategy, like an alert: it sizes the order, picks the order type and adds the take-profit /
          stop-loss bracket. Opening needs a flat position; closing sells/buys back the whole position.
        </div>
        <div className="form-grid">
          <div>
            <label>Strategy</label>
            <select value={form.strategy} onChange={(e) => upd("strategy", e.target.value)} style={{ width: "100%" }}>
              <option value="">choose…</option>
              {active.map((s) => <option key={s.id} value={s.name} disabled={s.status !== "ACTIVE"}>{s.name}{s.status !== "ACTIVE" ? ` (${s.status.toLowerCase()})` : ""}</option>)}
            </select>
          </div>
          <div>
            <label>Symbol</label>
            <input style={{ width: "100%" }} placeholder="e.g. AAPL" value={form.symbol} onChange={(e) => upd("symbol", e.target.value.toUpperCase())} />
          </div>
          <div>
            <label>Side</label>
            <select value={form.side} onChange={(e) => upd("side", e.target.value)} style={{ width: "100%" }}>
              <option>BUY</option><option>SELL</option>
            </select>
          </div>
          <div>
            <label>Reference price</label>
            <input type="number" step="any" style={{ width: "100%" }} value={form.price} onChange={(e) => upd("price", e.target.value)} />
          </div>
          <div>
            <button disabled={busy || !ready} onClick={send} style={{ width: "100%" }}>{busy ? "Sending…" : `${form.side} ${form.symbol || ""}`}</button>
          </div>
        </div>
      </div>
      <div className="panel">
        <h3 style={{ marginTop: 0 }}>Cancel orders</h3>
        <div className="form-grid">
          <div>
            <label>Order id or symbol</label>
            <input style={{ width: "100%" }} placeholder="e.g. 1007 or AAPL" value={cancelId} onChange={(e) => setCancelId(e.target.value.toUpperCase())} />
          </div>
          <div><button className="secondary danger" disabled={!cancelId.trim()} onClick={cancel} style={{ width: "100%" }}>Cancel</button></div>
        </div>
      </div>
    </div>
  );
}

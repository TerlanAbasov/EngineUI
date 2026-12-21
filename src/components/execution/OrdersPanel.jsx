import { Fragment, useState } from "react";
import { execApi, ORDER_STATUSES } from "../../api/executionClient";
import { usePolling } from "../../hooks/usePolling";
import { Pager, StatusPill } from "../ui";
import { Field, fmtTs, num, pnlCls, report, WORKING } from "./common";

const SIZE = 50;

function Orders({ strategies, onResult }) {
  const [filters, setFilters] = useState({ status: "", symbol: "", strategyId: "", createdBy: "", entriesOnly: false });
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState(null);
  const upd = (k, v) => { setFilters((f) => ({ ...f, [k]: v })); setPage(0); };
  const { data, error, loading, reload } = usePolling(
    () => execApi.orders({ ...filters, page, size: SIZE }), 10000, [JSON.stringify(filters), page]);

  const cancel = async (o) => {
    if (!window.confirm(`Cancel order ${o.brokerOrderId} (${o.action} ${o.quantity} ${o.symbol})?`)) return;
    await report(onResult, `Cancel order ${o.brokerOrderId}`, () => execApi.cancelOrder(o.brokerOrderId));
    reload();
  };

  return (
    <>
      <div className="filters">
        <Field label="Status">
          <select value={filters.status} onChange={(e) => upd("status", e.target.value)}>
            <option value="">any</option>
            {ORDER_STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </Field>
        <Field label="Symbol"><input value={filters.symbol} onChange={(e) => upd("symbol", e.target.value.toUpperCase())} style={{ width: 90 }} /></Field>
        <Field label="Strategy">
          <select value={filters.strategyId} onChange={(e) => upd("strategyId", e.target.value)}>
            <option value="">any</option>
            {strategies.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <Field label="Placed by"><input value={filters.createdBy} onChange={(e) => upd("createdBy", e.target.value)} placeholder="user / tradingview" style={{ width: 140 }} /></Field>
        <label style={{ display: "flex", gap: 6, alignItems: "center", textTransform: "none" }}>
          <input type="checkbox" checked={filters.entriesOnly} onChange={(e) => upd("entriesOnly", e.target.checked)} /> entries only
        </label>
        {loading && <span className="spinner" />}
      </div>
      {error && <div className="banner warn">{error}</div>}
      <div className="table-scroll">
        <table>
          <thead><tr><th>Created</th><th>Order</th><th>Symbol</th><th>Side</th><th>Type</th><th>Qty</th><th>Filled</th><th>Avg</th><th>Limit / TP / SL</th><th>Status</th><th>Strategy</th><th>By</th><th /></tr></thead>
          <tbody>
            {(data?.content || []).map((o) => (
              <Fragment key={o.id}>
                <tr className="row-click" onClick={() => setOpen(open === o.id ? null : o.id)}>
                  <td>{fmtTs(o.createdAt)}</td>
                  <td>{o.brokerOrderId}{o.parentOrderId ? <span className="muted"> ← {o.parentOrderId}</span> : ""}</td>
                  <td><b>{o.symbol}</b></td>
                  <td className={o.action === "BUY" ? "pos" : "neg"}>{o.action}</td>
                  <td>
                    {o.orderType}{o.trailingPercent != null && <span className="muted"> {o.trailingPercent}%</span>}
                    {o.reportedStopPrice != null && <div className="muted" style={{ fontSize: 11 }}>stop now {num(o.reportedStopPrice)}</div>}
                  </td>
                  <td>{o.quantity}</td>
                  <td>{o.filledQuantity || ""}</td>
                  <td>{o.avgFillPrice != null ? num(o.avgFillPrice) : ""}</td>
                  <td>{[o.limitPrice, o.takeProfitPrice, o.stopLossPrice].map((v) => (v == null ? "–" : num(v))).join(" / ")}</td>
                  <td><StatusPill value={o.status} /></td>
                  <td>{o.strategyName || <span className="muted">manual</span>}</td>
                  <td>{o.createdBy || ""}</td>
                  <td>{WORKING.has(o.status) && <button className="secondary xs danger" onClick={(e) => { e.stopPropagation(); cancel(o); }}>Cancel</button>}</td>
                </tr>
                {open === o.id && (
                  <tr><td colSpan={13} style={{ textAlign: "left", background: "var(--panel2)" }}>
                    <div style={{ fontSize: 12, display: "grid", gap: 4 }}>
                      <div>Submitted {fmtTs(o.submittedAt)} · filled {fmtTs(o.filledAt)} · alert {o.alertId ?? "–"} · trace <code>{o.traceId || "–"}</code></div>
                      {o.stopMode && (
                        <div>Protection placed with this entry: stop {o.stopMode}, take profit {o.takeProfitMode || "FIXED"}</div>
                      )}
                      {o.trailingPercent != null && <div>Trailing stop: {o.trailingPercent}% from the best price since the fill</div>}
                      {o.triggerPrice != null && (
                        <div>
                          At {num(o.triggerPrice)} this stop becomes a {o.adjustedTrailingPercent}% trailing stop
                          {o.adjustedStopPrice != null && <> starting at {num(o.adjustedStopPrice)}</>}
                        </div>
                      )}
                      {o.reportedStopPrice != null && <div>IB reports the stop at {num(o.reportedStopPrice)}</div>}
                      {o.errorMessage && <div className="neg">{o.errorMessage}</div>}
                      {o.executions.length === 0 ? <div className="muted">No fills.</div> : o.executions.map((e) => (
                        <div key={e.id}>Fill {fmtTs(e.createdAt)}: {e.filledQuantity} @ {num(e.price)} · commission {num(e.commission)} · realized <span className={pnlCls(e.realizedPnl)}>{num(e.realizedPnl)}</span></div>
                      ))}
                    </div>
                  </td></tr>
                )}
              </Fragment>
            ))}
            {data && data.content.length === 0 && <tr><td colSpan={13} className="muted" style={{ textAlign: "center" }}>No orders.</td></tr>}
          </tbody>
        </table>
      </div>
      {data && <Pager page={page} size={SIZE} total={data.totalElements} onPage={setPage} />}
    </>
  );
}

function Executions({ strategies }) {
  const [filters, setFilters] = useState({ symbol: "", strategyId: "" });
  const [page, setPage] = useState(0);
  const upd = (k, v) => { setFilters((f) => ({ ...f, [k]: v })); setPage(0); };
  const { data, error } = usePolling(() => execApi.executions({ ...filters, page, size: SIZE }), 15000,
    [JSON.stringify(filters), page]);
  const rows = data?.content || [];
  const realized = rows.reduce((s, e) => s + (e.realizedPnl || 0), 0);
  const commission = rows.reduce((s, e) => s + (e.commission || 0), 0);

  const csv = () => {
    const head = ["time", "execId", "order", "symbol", "side", "strategy", "qty", "price", "commission", "realizedPnl", "currency"];
    const lines = rows.map((e) => [e.createdAt, e.execId, e.brokerOrderId, e.symbol, e.action, e.strategyName, e.filledQuantity,
      e.price, e.commission, e.realizedPnl, e.currency].map((v) => `"${v ?? ""}"`).join(","));
    const url = URL.createObjectURL(new Blob([[head.join(","), ...lines].join("\n")], { type: "text/csv" }));
    const a = document.createElement("a"); a.href = url; a.download = `executions-page${page + 1}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <div className="filters">
        <Field label="Symbol"><input value={filters.symbol} onChange={(e) => upd("symbol", e.target.value.toUpperCase())} style={{ width: 90 }} /></Field>
        <Field label="Strategy">
          <select value={filters.strategyId} onChange={(e) => upd("strategyId", e.target.value)}>
            <option value="">any</option>
            {strategies.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <span className="muted" style={{ fontSize: 13 }}>This page: realized <b className={pnlCls(realized)}>{num(realized)}</b> · commission {num(commission)}</span>
        <button className="secondary xs" disabled={!rows.length} onClick={csv}>Export page CSV</button>
      </div>
      {error && <div className="banner warn">{error}</div>}
      <div className="table-scroll">
        <table>
          <thead><tr><th>Time</th><th>Symbol</th><th>Side</th><th>Qty</th><th>Price</th><th>Commission</th><th>Realized</th><th>Strategy</th><th>Order</th></tr></thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.id}>
                <td>{fmtTs(e.createdAt)}</td><td><b>{e.symbol}</b></td>
                <td className={e.action === "BUY" ? "pos" : "neg"}>{e.action}</td>
                <td>{e.filledQuantity}</td><td>{num(e.price)}</td><td>{num(e.commission)}</td>
                <td className={pnlCls(e.realizedPnl)}>{num(e.realizedPnl)}</td>
                <td>{e.strategyName || <span className="muted">manual</span>}</td><td>{e.brokerOrderId}</td>
              </tr>
            ))}
            {data && rows.length === 0 && <tr><td colSpan={9} className="muted" style={{ textAlign: "center" }}>No executions.</td></tr>}
          </tbody>
        </table>
      </div>
      {data && <Pager page={page} size={SIZE} total={data.totalElements} onPage={setPage} />}
    </>
  );
}

export default function OrdersPanel({ onResult }) {
  const [view, setView] = useState("orders");
  const { data: strategies } = usePolling(() => execApi.strategies(true), 0);
  return (
    <div className="panel">
      <div className="subnav" style={{ marginTop: 0 }}>
        <div className={`subtab ${view === "orders" ? "active" : ""}`} onClick={() => setView("orders")}>Orders</div>
        <div className={`subtab ${view === "fills" ? "active" : ""}`} onClick={() => setView("fills")}>Executions</div>
      </div>
      {view === "orders" ? <Orders strategies={strategies || []} onResult={onResult} /> : <Executions strategies={strategies || []} />}
    </div>
  );
}

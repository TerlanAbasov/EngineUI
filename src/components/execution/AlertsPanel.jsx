import { Fragment, useState } from "react";
import { ALERT_STATES, execApi } from "../../api/executionClient";
import { usePolling } from "../../hooks/usePolling";
import { Pager, StatusPill } from "../ui";
import { Field, fmtTs, num, report } from "./common";

const SIZE = 50;

const pretty = (json) => {
  try { return JSON.stringify(JSON.parse(json), null, 2); } catch (_) { return json; }
};

export default function AlertsPanel({ onResult }) {
  const [filters, setFilters] = useState({ state: "", symbol: "", strategy: "" });
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState(null);
  const upd = (k, v) => { setFilters((f) => ({ ...f, [k]: v })); setPage(0); };
  const { data, error, loading, reload } = usePolling(
    () => execApi.alerts({ ...filters, page, size: SIZE }), 10000, [JSON.stringify(filters), page]);

  const retry = async (a) => {
    if (!window.confirm(`Process alert ${a.id} (${a.action} ${a.symbol}, ${a.strategy}) again now? It is checked against today's `
      + "strategies, positions and kill switches, and may place an order.")) return;
    await report(onResult, `Retry alert ${a.id}`, async () => { await execApi.retryAlert(a.id); return `Alert ${a.id} queued again`; });
    reload();
  };

  return (
    <div className="panel">
      <h3 style={{ marginTop: 0 }}>TradingView alerts</h3>
      <div className="filters">
        <Field label="State">
          <select value={filters.state} onChange={(e) => upd("state", e.target.value)}>
            <option value="">any</option>
            {ALERT_STATES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </Field>
        <Field label="Symbol"><input value={filters.symbol} onChange={(e) => upd("symbol", e.target.value.toUpperCase())} style={{ width: 90 }} /></Field>
        <Field label="Strategy"><input value={filters.strategy} onChange={(e) => upd("strategy", e.target.value)} style={{ width: 160 }} /></Field>
        {loading && <span className="spinner" />}
      </div>
      {error && <div className="banner warn">{error}</div>}
      <div className="table-scroll">
        <table>
          <thead><tr><th>Received</th><th>Id</th><th>Symbol</th><th>Side</th><th>Strategy</th><th>Close</th><th>Bar time</th><th>State</th><th>Note</th><th /></tr></thead>
          <tbody>
            {(data?.content || []).map((a) => (
              <Fragment key={a.id}>
                <tr className="row-click" onClick={() => setOpen(open === a.id ? null : a.id)}>
                  <td>{fmtTs(a.createdAt)}</td><td>{a.id}</td><td><b>{a.symbol}</b></td>
                  <td className={a.action === "BUY" ? "pos" : "neg"}>{a.action}</td>
                  <td>{a.strategy}</td><td>{num(a.close)}</td><td>{fmtTs(a.barTime)}</td>
                  <td><StatusPill value={a.state} /></td>
                  <td style={{ maxWidth: 320, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", textAlign: "left" }} title={a.description || ""}>{a.description || ""}</td>
                  <td>{(a.state === "FAILED" || a.state === "PROCESSED") && (
                    <button className="secondary xs" onClick={(e) => { e.stopPropagation(); retry(a); }}>Retry</button>
                  )}</td>
                </tr>
                {open === a.id && (
                  <tr><td colSpan={10} style={{ textAlign: "left", background: "var(--panel2)" }}>
                    {a.description && <div style={{ fontSize: 12, marginBottom: 6 }}>{a.description}</div>}
                    <pre style={{ margin: 0, fontSize: 12, whiteSpace: "pre-wrap" }}>{pretty(a.json)}</pre>
                  </td></tr>
                )}
              </Fragment>
            ))}
            {data && data.content.length === 0 && <tr><td colSpan={10} className="muted" style={{ textAlign: "center" }}>No alerts.</td></tr>}
          </tbody>
        </table>
      </div>
      {data && <Pager page={page} size={SIZE} total={data.totalElements} onPage={setPage} />}
    </div>
  );
}

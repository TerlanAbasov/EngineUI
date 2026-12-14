import { useEffect, useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../../api/client";
import { fmtDateTime, fmtPx } from "../../api/format";

const BARS = 240;
const AXIS = { stroke: "var(--muted)", fontSize: 11, tickLine: false };
const MARK = { BUY: "var(--green)", SELL: "var(--red)", EXIT: "var(--muted)" };

/**
 * One symbol's recent bars with a strategy's position changes, to answer "why did it (not) trade?". Bars come from
 * the research cache in the strategy's own timeframe (15 Min without a strategy).
 */
export default function SymbolDrilldown({ symbol, onClose }) {
  const [strategies, setStrategies] = useState([]);
  const [strategy, setStrategy] = useState("");
  const [bars, setBars] = useState(null);
  const [signals, setSignals] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api.strategies().then((rows) => setStrategies((rows || []).filter((r) => r.enabled !== false).map((r) => r.name))).catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    (async () => {
      try {
        let frame = "M15";
        let sig = null;
        if (strategy) {
          sig = await api.chartSignals({ symbol, strategies: strategy, timeframe: "AUTO", limit: BARS });
          frame = sig?.strategies?.[0]?.timeframe || frame;
        }
        const r = await api.priceBars({ symbol, timeframe: frame, limit: BARS });
        if (!cancelled) { setBars(r); setSignals(sig); }
      } catch (e) {
        if (!cancelled) setError(e.message);
      }
    })();
    return () => { cancelled = true; };
  }, [symbol, strategy]);

  const { data, markers } = useMemo(() => {
    const rows = (bars?.data || []).map((b) => ({ iso: b.date, label: fmtDateTime(b.date), close: b.close }));
    const byTime = new Map(rows.map((r) => [new Date(r.iso).getTime(), r]));
    const marks = (signals?.strategies?.[0]?.markers || [])
      .map((m) => ({ ...m, row: byTime.get(new Date(m.date).getTime()) }))
      .filter((m) => m.row);
    return { data: rows, markers: marks };
  }, [bars, signals]);

  const last = markers[markers.length - 1];

  return (
    <div className="panel">
      <div className="paper-head">
        <div>
          <h3 style={{ margin: 0 }}>{symbol} <span className="count">· {bars?.timeframe || "…"} · last {data.length} bars</span></h3>
          <div className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>
            {strategy
              ? last ? `${strategy}: last change ${last.type} at ${fmtDateTime(last.date)} (${fmtPx(last.price)})` : `${strategy}: no position change in view`
              : "Pick a strategy to see where it turned long, short or flat."}
          </div>
        </div>
        <div className="paper-actions">
          <select value={strategy} onChange={(e) => setStrategy(e.target.value)} aria-label="Strategy">
            <option value="">No strategy</option>
            {strategies.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <button className="secondary" onClick={onClose}>Close</button>
        </div>
      </div>
      {error && <div className="neg">Could not load: {error}</div>}
      {data.length > 1 && (
        <ResponsiveContainer width="100%" height={280}>
          <LineChart data={data} margin={{ top: 12, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--grid)" vertical={false} />
            <XAxis dataKey="label" {...AXIS} minTickGap={60} />
            <YAxis {...AXIS} domain={["auto", "auto"]} width={60} tickFormatter={(v) => fmtPx(v)} />
            <Tooltip contentStyle={{ background: "var(--panel2)", border: "1px solid var(--border-strong)", borderRadius: 6, fontSize: 12 }}
              formatter={(v) => [fmtPx(v), "close"]} />
            <Line dataKey="close" stroke="var(--accent)" strokeWidth={2} dot={false} isAnimationActive={false} />
            {markers.map((m) => (
              <ReferenceDot key={m.date + m.type} x={m.row.label} y={m.row.close} r={6}
                fill={MARK[m.type] || "var(--muted)"} stroke="var(--panel)" strokeWidth={2}
                label={{ value: m.type, position: m.type === "SELL" ? "top" : "bottom", fontSize: 10, fill: "var(--muted)" }} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      )}
      {bars && data.length <= 1 && <div className="empty">No cached bars for {symbol}.</div>}
    </div>
  );
}

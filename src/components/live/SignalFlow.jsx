import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../../api/client";
import { fmt, fmtDateTime } from "../../api/format";
import { usePolling } from "../../hooks/usePolling";

const AXIS = { stroke: "var(--muted)", fontSize: 11, tickLine: false };
const GRID = { stroke: "var(--grid)", vertical: false };
const TIP = { contentStyle: { background: "var(--panel2)", border: "1px solid var(--border-strong)", borderRadius: 6, fontSize: 12 } };
const time = (iso) => new Date(iso).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false });

const median = (values) => {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * Signal flow: what each run of the auto-trading job found and sent (kept in memory: empty after a restart), and how
 * long each command took after its bar closed. Two charts, each with one axis.
 */
export default function SignalFlow() {
  const runs = usePolling(() => api.autoTradeRuns(), 15000, []);
  const commands = usePolling(() => api.autoTradeCommands(0, 100), 15000, []);

  const runData = useMemo(() => (runs.data || []).slice(-60).map((r) => ({
    at: time(r.at), full: fmtDateTime(r.at), checked: r.checked,
    sent: r.sent, refused: r.rejected + r.failed, flips: r.flips,
  })), [runs.data]);

  const delays = useMemo(() => (commands.data?.items || [])
    .filter((c) => c.delaySeconds != null && c.status === "SENT")
    .reverse()
    .map((c) => ({ at: time(c.createdAt), full: `${fmtDateTime(c.createdAt)} · ${c.symbol} · ${c.strategy}`, delay: c.delaySeconds })),
  [commands.data]);
  const typical = median(delays.map((d) => d.delay));

  return (
    <div className="panel">
      <h3 style={{ marginTop: 0 }}>Signal flow</h3>
      {(runs.error || commands.error) && <div className="neg" style={{ marginBottom: 8 }}>Could not load: {runs.error || commands.error}</div>}
      <div className="stat-grid">
        <div className="stat"><div className="k">Runs kept</div><div className="v">{runs.data ? runs.data.length : "—"}</div>
          <div className="sub">runs that had something due</div></div>
        <div className="stat"><div className="k">Sent (shown runs)</div><div className="v pos">{runData.reduce((n, r) => n + r.sent, 0)}</div></div>
        <div className="stat"><div className="k">Refused / no answer</div>
          <div className={`v ${runData.some((r) => r.refused) ? "neg" : ""}`}>{runData.reduce((n, r) => n + r.refused, 0)}</div></div>
        <div className="stat"><div className="k">Median delay</div>
          <div className={`v ${typical > 10 ? "neg" : ""}`}>{typical != null ? `${fmt(typical, 1)} s` : "—"}</div>
          <div className="sub">bar close → command, last {delays.length} sent</div></div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: 16 }}>
        <div>
          <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>Commands per run</div>
          {runData.length === 0 ? <div className="empty">No runs since DecisionEngine started.</div> : (
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={runData} barGap={2}>
                <CartesianGrid {...GRID} />
                <XAxis dataKey="at" {...AXIS} minTickGap={24} />
                <YAxis {...AXIS} allowDecimals={false} width={28} />
                <Tooltip {...TIP} labelFormatter={(_, p) => p?.[0]?.payload?.full}
                  formatter={(v, name, p) => [v, name === "sent" ? `sent (of ${p.payload.flips} flips, ${p.payload.checked} checked)` : "refused / no answer"]} />
                <Legend iconType="square" wrapperStyle={{ fontSize: 12 }} formatter={(v) => (v === "sent" ? "Sent" : "Refused / no answer")} />
                <Bar dataKey="sent" fill="var(--accent)" radius={[4, 4, 0, 0]} maxBarSize={14} />
                <Bar dataKey="refused" fill="var(--red)" radius={[4, 4, 0, 0]} maxBarSize={14} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
        <div>
          <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>Delay from bar close to command (s)</div>
          {delays.length === 0 ? <div className="empty">No intraday commands sent yet.</div> : (
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={delays}>
                <CartesianGrid {...GRID} />
                <XAxis dataKey="at" {...AXIS} minTickGap={24} />
                <YAxis {...AXIS} width={36} />
                <Tooltip {...TIP} labelFormatter={(_, p) => p?.[0]?.payload?.full} formatter={(v) => [`${fmt(v, 1)} s`, "delay"]} />
                <Line dataKey="delay" stroke="var(--accent)" strokeWidth={2} dot={{ r: 4 }} activeDot={{ r: 6 }} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>
  );
}

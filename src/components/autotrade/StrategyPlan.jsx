import { useEffect, useMemo, useState } from "react";
import { api } from "../../api/client";
import { ComboPicker } from "../ui";

/** Tells the Backtest tab to open with the strategy plan picked (read once there). */
export const BACKTEST_PLAN_PRESET = "engineui.backtest.preset";

const rowsOf = (plan) => (plan?.assignments || []).map((a) => ({ strategy: a.strategy, symbols: a.symbols || [], enabled: a.enabled !== false }));
const activeOf = (rows) => rows.filter((r) => r.enabled && r.strategy && r.symbols.length);
const summaryOf = (rows) => {
  const active = activeOf(rows);
  const tickers = new Set(active.flatMap((r) => r.symbols));
  const pairs = active.reduce((n, r) => n + r.symbols.length, 0);
  return { active: active.length, tickers: tickers.size, pairs };
};
const parseTickers = (text) => text.split(/[,\s]+/).map((t) => t.trim().toUpperCase()).filter(Boolean);

/**
 * The strategy plan: which strategy runs on which tickers. While it has an active row, auto-trading scans exactly these strategy–ticker pairs
 * (the Settings' strategy and symbol lists are then ignored), and the Backtest tab can run the same pairs in parallel.
 */
export default function StrategyPlan({ plan, onSaved, onOpenTab, autoTradingOn }) {
  const [rows, setRows] = useState(null);
  const [strategies, setStrategies] = useState([]);
  const [universe, setUniverse] = useState([]);
  const [extra, setExtra] = useState({});            // per-row text box for tickers outside the Universe
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState(null);
  const [savedAt, setSavedAt] = useState(null);
  const [open, setOpen] = useState(true);

  useEffect(() => {
    api.strategies().then((r) => setStrategies(r || [])).catch(() => {});
    api.universe().then((r) => setUniverse(r || [])).catch(() => {});
  }, []);

  const savedJson = useMemo(() => (plan ? JSON.stringify(rowsOf(plan)) : null), [plan]);
  useEffect(() => { if (plan && rows == null) setRows(rowsOf(plan)); }, [plan]);   // eslint-disable-line react-hooks/exhaustive-deps

  if (!plan || rows == null) return null;
  const dirty = JSON.stringify(rows) !== savedJson;
  const saved = summaryOf(rowsOf(plan));
  const draft = summaryOf(rows);
  const used = new Set(rows.map((r) => r.strategy).filter(Boolean));

  const update = (i, patch) => { setRows((rs) => rs.map((r, k) => (k === i ? { ...r, ...patch } : r))); setSavedAt(null); };
  const remove = (i) => { setRows((rs) => rs.filter((_, k) => k !== i)); setSavedAt(null); };
  const add = () => { setRows((rs) => [...rs, { strategy: "", symbols: [], enabled: true }]); setSavedAt(null); setOpen(true); };
  const addTyped = (i) => {
    const typed = parseTickers(extra[i] || "");
    if (!typed.length) return;
    update(i, { symbols: Array.from(new Set([...rows[i].symbols, ...typed])) });
    setExtra((x) => ({ ...x, [i]: "" }));
  };

  const save = async () => {
    const missing = rows.findIndex((r) => !r.strategy);
    if (missing >= 0) { setErr(`Row ${missing + 1}: pick a strategy`); return; }
    const empty = rows.find((r) => r.symbols.length === 0);
    if (empty) { setErr(`Pick at least one ticker for ${empty.strategy}`); return; }
    const goingLive = autoTradingOn && (draft.active > 0 || saved.active > 0);
    if (goingLive && !window.confirm(draft.active === 0
      ? "Auto trading is on. Clearing the plan hands control back to the Settings' strategy and symbol lists from the next scan. Save?"
      : `Auto trading is on. From the next scan it will watch only these ${draft.pairs} strategy–ticker pairs. Save?`)) return;
    setSaving(true); setErr(null);
    try {
      const result = await api.saveAutoTradePlan(rows);
      setRows(rowsOf(result));
      setSavedAt(Date.now());
      onSaved?.(result);
    } catch (e) {
      setErr(e.message);
    } finally {
      setSaving(false);
    }
  };

  const backtest = () => {
    sessionStorage.setItem(BACKTEST_PLAN_PRESET, "plan");
    onOpenTab?.("backtest");
  };

  const strategyOptions = (current) => strategies
    .filter((s) => s.name === current || !used.has(s.name))
    .map((s) => <option key={s.name} value={s.name}>{s.name} · {s.category}{s.enabled ? "" : " (disabled)"}</option>);
  const tickerOptions = (row) => Array.from(new Set([...universe, ...row.symbols])).map((t) => ({ id: t, label: t }));

  return (
    <div className="panel">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <h3 style={{ margin: 0, cursor: "pointer" }} onClick={() => setOpen((o) => !o)}>
          {open ? "▾" : "▸"} Strategy plan {dirty && <span className="pill warn">unsaved changes</span>}
          <span className="count">
            {" "}· {saved.active
              ? `in use: ${saved.active} strateg${saved.active === 1 ? "y" : "ies"} on ${saved.tickers} ticker${saved.tickers === 1 ? "" : "s"}, ${saved.pairs} pair${saved.pairs === 1 ? "" : "s"}`
              : "not in use — Settings' lists decide"}
          </span>
        </h3>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {savedAt && !dirty && <span className="pos" style={{ fontSize: 12.5 }}>Saved</span>}
          <button className="secondary xs" onClick={add}>+ Add strategy</button>
          <button className="secondary xs" disabled={!dirty || saving} onClick={() => { setRows(rowsOf(plan)); setErr(null); }}>Reset</button>
          <button disabled={!dirty || saving} onClick={save}>{saving ? "Saving…" : "Save plan"}</button>
          <button className="secondary" disabled={dirty || saved.active === 0} onClick={backtest}
                  title={dirty ? "Save the plan first — the backtest runs the saved plan" : "Open the Backtest tab with this plan picked"}>
            Backtest plan
          </button>
        </div>
      </div>
      {err && <div className="neg" style={{ marginTop: 8 }}>{err}</div>}

      {open && (
        <>
          <div className="muted" style={{ fontSize: 12, margin: "8px 0" }}>
            Pick strategies and the tickers each one runs on. While the plan has an active row, auto trading watches <b>only</b> these
            strategy–ticker pairs, each strategy on its own timeframe, and <b>Backtest plan</b> runs the same pairs in parallel.
            Quantity, order type and the other Settings still apply. Remove every row (or switch them off) to go back to the Settings' lists.
          </div>
          {rows.length === 0 ? (
            <div className="empty" style={{ padding: 12 }}>No strategies in the plan yet — <span className="row-click" onClick={add}>add one</span>.</div>
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th style={{ width: 56 }} title="Off rows are kept but not traded or backtested">On</th>
                    <th style={{ width: 260 }}>Strategy</th>
                    <th>Tickers</th>
                    <th style={{ width: 40 }} />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, i) => (
                    <tr key={i} style={{ opacity: row.enabled ? 1 : 0.55, verticalAlign: "top" }}>
                      <td>
                        <input type="checkbox" checked={row.enabled} onChange={(e) => update(i, { enabled: e.target.checked })} />
                      </td>
                      <td>
                        <select style={{ width: "100%" }} value={row.strategy} onChange={(e) => update(i, { strategy: e.target.value })}>
                          <option value="">— pick a strategy —</option>
                          {strategyOptions(row.strategy)}
                        </select>
                      </td>
                      <td>
                        <ComboPicker options={tickerOptions(row)} value={row.symbols} onChange={(v) => update(i, { symbols: v })}
                                     placeholder="Pick tickers from the Universe" maxChips={10} />
                        <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
                          <input style={{ flex: 1 }} placeholder="or type tickers: AAOI MULL" value={extra[i] || ""}
                                 onChange={(e) => setExtra((x) => ({ ...x, [i]: e.target.value }))}
                                 onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addTyped(i))} />
                          <button className="secondary xs" onClick={() => addTyped(i)}>add</button>
                        </div>
                      </td>
                      <td>
                        <button className="secondary xs" title="Remove this strategy from the plan" onClick={() => remove(i)}>✕</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {dirty && (
            <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
              After saving: {draft.active
                ? `${draft.active} strateg${draft.active === 1 ? "y" : "ies"} on ${draft.tickers} ticker${draft.tickers === 1 ? "" : "s"}, ${draft.pairs} pair${draft.pairs === 1 ? "" : "s"}.`
                : "no active rows — auto trading uses the Settings' strategy and symbol lists."}
            </div>
          )}
        </>
      )}
    </div>
  );
}

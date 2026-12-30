import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../api/client";
import { ComboPicker } from "../ui";

const SESSION_DEFAULTS = { mode: "REGULAR", customStart: null, customEnd: null, skipAfterOpenMinutes: 5, noEntryBeforeCloseMinutes: 10 };
const MODE_LABELS = { REGULAR: "Regular hours", EXTENDED: "Extended hours", CUSTOM: "Custom window", ALWAYS: "Always" };
const hhmm = (t) => (t ? String(t).slice(0, 5) : "");

const toDraft = (s) => {
  const session = s.session || SESSION_DEFAULTS;
  return {
    quantity: String(s.quantity), orderType: s.orderType, tif: s.tif, maxCommandsPerRun: String(s.maxCommandsPerRun),
    strategyNames: s.strategyNames || [], symbols: s.symbols || [],
    sessionMode: session.mode || "REGULAR", customStart: hhmm(session.customStart) || "10:00", customEnd: hhmm(session.customEnd) || "15:30",
    skipAfterOpenMinutes: String(session.skipAfterOpenMinutes ?? 5), noEntryBeforeCloseMinutes: String(session.noEntryBeforeCloseMinutes ?? 10),
  };
};

/** "Regular hours" / "Custom window 10:00–15:30 ET", for the folded summary. */
const sessionLabel = (session) => {
  const sn = session || SESSION_DEFAULTS;
  return sn.mode === "CUSTOM" ? `${MODE_LABELS.CUSTOM} ${hhmm(sn.customStart)}–${hhmm(sn.customEnd)} ET` : MODE_LABELS[sn.mode] || sn.mode;
};

const summary = (s, planInUse) => [
  `${s.quantity} share${s.quantity === 1 ? "" : "s"} per command`,
  `${s.orderType} · ${s.tif}`,
  ...(planInUse ? ["strategies and tickers from the plan"] : [
    s.strategyNames.length ? `${s.strategyNames.length} strategies` : "all enabled strategies",
    s.symbols.length ? `${s.symbols.length} symbols` : "whole universe",
  ]),
  `max ${s.maxCommandsPerRun} per run`,
  sessionLabel(s.session),
].join(" · ");

/** What may be sent: how much, how, and for which strategies and symbols. Saved with one button; the running job uses it from the next command. */
export default function AutoTradeSettings({ settings, onSaved, planInUse }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState(null);
  const [savedAt, setSavedAt] = useState(null);
  const [strategies, setStrategies] = useState([]);
  const [universe, setUniverse] = useState([]);
  const prevSaved = useRef(null);

  useEffect(() => {
    api.strategies().then((r) => setStrategies(r || [])).catch(() => {});
    api.universe().then((r) => setUniverse(r || [])).catch(() => {});
  }, []);

  const saved = useMemo(() => (settings ? JSON.stringify(toDraft(settings)) : null), [settings]);

  // adopt newly saved settings unless the user has unsaved edits
  useEffect(() => {
    if (!settings) return;
    const before = prevSaved.current;
    prevSaved.current = saved;
    setDraft((d) => (d == null || JSON.stringify(d) === before ? toDraft(settings) : d));
  }, [saved]);                                          // eslint-disable-line react-hooks/exhaustive-deps

  if (!settings || !draft) return null;
  const dirty = JSON.stringify(draft) !== saved;
  const upd = (k, v) => { setDraft((d) => ({ ...d, [k]: v })); setSavedAt(null); };

  const save = async () => {
    const quantity = Number(String(draft.quantity).trim());
    const maxCommandsPerRun = Number(String(draft.maxCommandsPerRun).trim());
    if (!(quantity > 0)) { setErr("Quantity must be a number above 0"); return; }
    if (!Number.isInteger(maxCommandsPerRun) || maxCommandsPerRun < 1) { setErr("Max commands per run must be a whole number, at least 1"); return; }
    const skipAfterOpenMinutes = Number(String(draft.skipAfterOpenMinutes).trim());
    const noEntryBeforeCloseMinutes = Number(String(draft.noEntryBeforeCloseMinutes).trim());
    const minutesOk = (n) => Number.isInteger(n) && n >= 0 && n <= 120;
    if (!minutesOk(skipAfterOpenMinutes) || !minutesOk(noEntryBeforeCloseMinutes)) { setErr("Minutes after the open and before the close must be whole numbers from 0 to 120"); return; }
    const custom = draft.sessionMode === "CUSTOM";
    if (custom && !(draft.customStart && draft.customEnd && draft.customStart < draft.customEnd)) { setErr("The custom window needs a start before its end"); return; }
    if (custom && (draft.customStart < "04:00" || draft.customEnd > "20:00")) { setErr("The custom window must lie within 04:00–20:00 New York time"); return; }
    const session = {
      mode: draft.sessionMode, customStart: custom ? draft.customStart : null, customEnd: custom ? draft.customEnd : null,
      skipAfterOpenMinutes, noEntryBeforeCloseMinutes,
    };
    if (settings.enabled && !window.confirm("Auto trading is on. These settings apply to the very next command. Save?")) return;
    setSaving(true); setErr(null);
    try {
      const result = await api.saveAutoTradeSettings({
        quantity, orderType: draft.orderType, tif: draft.tif, maxCommandsPerRun, strategyNames: draft.strategyNames, symbols: draft.symbols, session,
      });
      prevSaved.current = JSON.stringify(toDraft(result));
      setDraft(toDraft(result));
      setSavedAt(Date.now());
      onSaved();
    } catch (e) {
      setErr(e.message);
    } finally {
      setSaving(false);
    }
  };

  const stratOptions = strategies.map((s) => ({ id: s.name, label: s.name, category: s.category, disabled: !s.enabled }));
  const symbolOptions = universe.map((x) => ({ id: x, label: x }));

  return (
    <div className="panel">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <h3 style={{ margin: 0, cursor: "pointer" }} onClick={() => setOpen((o) => !o)}>
          {open ? "▾" : "▸"} Settings {dirty && <span className="pill warn">unsaved changes</span>}
          {!open && <span className="count"> · {summary(settings, planInUse)}</span>}
        </h3>
        {open && (
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            {savedAt && !dirty && <span className="pos" style={{ fontSize: 12.5 }}>Saved</span>}
            <button className="secondary xs" disabled={!dirty || saving} onClick={() => { setDraft(toDraft(settings)); setErr(null); }}>Reset</button>
            <button disabled={!dirty || saving} onClick={save}>{saving ? "Saving…" : "Save settings"}</button>
          </div>
        )}
      </div>
      {err && <div className="neg" style={{ marginTop: 8 }}>{err}</div>}

      {open && (
        <div className="settings-grid">
          <fieldset>
            <legend>Order</legend>
            <div>
              <label>Quantity (shares per command)</label>
              <input style={{ width: "100%" }} inputMode="decimal" value={draft.quantity} onChange={(e) => upd("quantity", e.target.value)} />
              <div className="muted" style={{ fontSize: 11, marginTop: 3 }}>Every BUY or SELL is for this many shares, whatever the strategy or symbol.</div>
            </div>
            <div>
              <label>Order type</label>
              <select style={{ width: "100%" }} value={draft.orderType} onChange={(e) => upd("orderType", e.target.value)}>
                <option value="MKT">Market</option>
                <option value="LMT">Limit at the signal bar's close</option>
              </select>
            </div>
            <div>
              <label>Time in force</label>
              <select style={{ width: "100%" }} value={draft.tif} onChange={(e) => upd("tif", e.target.value)}>
                <option value="DAY">Day</option>
                <option value="GTC">Good till cancelled</option>
              </select>
            </div>
          </fieldset>

          <fieldset>
            <legend>Safety</legend>
            <div>
              <label>Max commands per run</label>
              <input style={{ width: "100%" }} inputMode="numeric" value={draft.maxCommandsPerRun} onChange={(e) => upd("maxCommandsPerRun", e.target.value)} />
              <div className="muted" style={{ fontSize: 11, marginTop: 3 }}>
                If more strategies than this turn at the same bar close, the rest are held back and shown as SKIPPED. They are not sent later.
              </div>
            </div>
          </fieldset>

          <fieldset className="wide">
            <legend>Trading hours (New York time)</legend>
            <div className="session-grid">
              <div>
                <label>Send commands</label>
                <select style={{ width: "100%" }} value={draft.sessionMode} onChange={(e) => upd("sessionMode", e.target.value)}>
                  <option value="REGULAR">Regular hours — 09:30–16:00 (recommended)</option>
                  <option value="EXTENDED">Extended hours — 04:00–20:00</option>
                  <option value="CUSTOM">Custom window</option>
                  <option value="ALWAYS">Always (crypto)</option>
                </select>
              </div>
              {draft.sessionMode === "CUSTOM" && (
                <>
                  <div>
                    <label>From</label>
                    <input type="time" style={{ width: "100%" }} min="04:00" max="20:00" value={draft.customStart} onChange={(e) => upd("customStart", e.target.value)} />
                  </div>
                  <div>
                    <label>Until</label>
                    <input type="time" style={{ width: "100%" }} min="04:00" max="20:00" value={draft.customEnd} onChange={(e) => upd("customEnd", e.target.value)} />
                  </div>
                </>
              )}
              {draft.sessionMode !== "ALWAYS" && (
                <>
                  <div>
                    <label>Skip after the open (min)</label>
                    <input style={{ width: "100%" }} inputMode="numeric" value={draft.skipAfterOpenMinutes} onChange={(e) => upd("skipAfterOpenMinutes", e.target.value)} />
                  </div>
                  <div>
                    <label>No commands before the close (min)</label>
                    <input style={{ width: "100%" }} inputMode="numeric" value={draft.noEntryBeforeCloseMinutes} onChange={(e) => upd("noEntryBeforeCloseMinutes", e.target.value)} />
                  </div>
                </>
              )}
            </div>
            <div className="muted" style={{ fontSize: 11.5, marginTop: 6 }}>
              Signals are still read around the clock. Outside the window they are shown as SKIPPED and never sent later: after the open only
              bars that complete inside the window can trade (daily bars, which complete overnight, go out at the open). Holidays and half-days
              come from IB. One Telegram message at the open says how many signals were held.
            </div>
            {draft.sessionMode === "EXTENDED" && (
              <div className="job-warn" style={{ marginTop: 6 }}>
                Outside 09:30–16:00 ExecutionEngine sends an entry only if its strategy uses <b>limit</b> orders (IB doesn't fill market orders
                then), and IB stop-losses do <b>not</b> trigger outside regular hours — a position opened pre-market is unprotected until 09:30.
              </div>
            )}
            {draft.sessionMode === "ALWAYS" && (
              <div className="job-warn" style={{ marginTop: 6 }}>
                No window at all: meant for crypto. ExecutionEngine still refuses stock entries while the market is closed.
              </div>
            )}
          </fieldset>

          {planInUse && (
            <div className="wide" style={{ gridColumn: "1 / -1", fontSize: 12.5 }}>
              <span className="pill warn">strategy plan in use</span>{" "}
              The strategy plan above decides which strategies run on which tickers; the two lists below are ignored until the plan is cleared.
            </div>
          )}
          <fieldset className="wide">
            <legend>Strategies</legend>
            <ComboPicker options={stratOptions} value={draft.strategyNames} onChange={(v) => upd("strategyNames", v)}
                        placeholder="Every enabled strategy, each on its own timeframe"
                        emptyHint="None picked — every enabled strategy is watched, each on its own timeframe." />
          </fieldset>
          <fieldset className="wide">
            <legend>Symbols</legend>
            <ComboPicker options={symbolOptions} value={draft.symbols} onChange={(v) => upd("symbols", v)}
                        placeholder="The whole Universe"
                        emptyHint="None picked — the whole Universe is watched." />
          </fieldset>
        </div>
      )}
    </div>
  );
}

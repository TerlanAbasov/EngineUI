import { useEffect, useRef, useState } from "react";
import { execApi } from "../../api/executionClient";

// ExecutionEngine's timestamps are the engine host's local time without a zone; show them as they are.
export const fmtTs = (v) => (v ? String(v).replace("T", " ").slice(0, 19) : "–");

export const num = (v, d = 2) =>
  v === null || v === undefined || Number.isNaN(Number(v)) ? "–"
    : Number(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

export const pnlCls = (v) => (v > 0 ? "pos" : v < 0 ? "neg" : "");

/** Orders IB is still working on (a cancel can still reach them). */
export const WORKING = new Set(["ApiPending", "PendingSubmit", "PreSubmitted", "Submitted"]);

/** Runs an action and reports {label, message, ok} to the activity log. */
export async function report(onResult, label, action) {
  try {
    const r = await action();
    const message = typeof r === "string" ? r
      : r?.message ?? (Array.isArray(r?.results) ? r.results.join("\n") : r?.actions ? r.actions.join("\n") : "Done");
    const ok = !(r && r.status && r.status !== "ACCEPTED" && r.status !== "IGNORED"); // IGNORED: already held, nothing to do
    onResult({ label, message, ok });
    return r;
  } catch (e) {
    onResult({ label, message: e.message, ok: false });
    return null;
  }
}

/**
 * Live engine snapshot (status + positions) from the server-sent stream, reconnecting after a drop; falls back to
 * polling /engine/status and /positions while the stream is down. `orderEvents` are the latest order updates.
 */
export function useEngineStream() {
  const [snapshot, setSnapshot] = useState(null);
  const [live, setLive] = useState(false);
  const [error, setError] = useState(null);
  const [orderEvents, setOrderEvents] = useState([]);
  const liveRef = useRef(false);

  useEffect(() => {
    const ctrl = new AbortController();
    let stopped = false;
    let retry = null;
    let poll = null;

    const pollOnce = async () => {
      try {
        const [status, positions] = await Promise.all([execApi.status(), execApi.positions()]);
        if (!stopped && !liveRef.current) { setSnapshot({ status, positions }); setError(null); }
      } catch (e) {
        if (!stopped) setError(e.message);
      }
    };

    const connect = async () => {
      try {
        await execApi.stream((name, data) => {
          if (!liveRef.current) { liveRef.current = true; setLive(true); setError(null); }
          if (name === "snapshot") setSnapshot(data);
          if (name === "order") {
            setOrderEvents((l) => [{ ...data, at: new Date() }, ...l].slice(0, 30));
          }
        }, ctrl.signal);
      } catch (e) {
        if (stopped) return;
        setError(e.message);
      }
      liveRef.current = false;
      setLive(false);
      if (!stopped) retry = setTimeout(connect, 5000);
    };

    pollOnce();
    poll = setInterval(() => { if (!liveRef.current) pollOnce(); }, 10000);
    connect();
    return () => { stopped = true; ctrl.abort(); clearTimeout(retry); clearInterval(poll); };
  }, []);

  return { snapshot, live, error, orderEvents };
}

/** A small labelled form field. */
export function Field({ label, hint, children, style }) {
  return (
    <div className="field" style={style}>
      <label>{label}{hint && <span className="muted" style={{ textTransform: "none" }}> {hint}</span>}</label>
      {children}
    </div>
  );
}

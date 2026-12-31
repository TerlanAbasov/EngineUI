// Client for ExecutionEngine (the IB order-execution service, :8081 in dev), reached through the /exec-api proxy
// (vite.config.js / nginx.conf) which maps /exec-api/* to ExecutionEngine's /api/v1/*.
//
// ExecutionEngine accepts the same login token as DecisionEngine (it checks the user against DecisionEngine's
// app_user table), so every call sends the session's "Authorization: Bearer …" header and a 401 logs the user out,
// exactly like api/client.js. Reads return JSON; errors come back as {message}.
import { authHeader, clearSession } from "./session";

const BASE = import.meta.env.VITE_EXEC_API_BASE || "";
const ROOT = `${BASE}/exec-api`;

async function errorFrom(res) {
  let body = null;
  try { body = await res.json(); } catch (_) { /* not JSON */ }
  const err = new Error((body && body.message) || `HTTP ${res.status}`);
  err.status = res.status;
  err.body = body;
  return err;
}

async function call(method, path, body) {
  let res;
  try {
    res = await fetch(`${ROOT}${path}`, {
      method,
      headers: { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...authHeader() },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (_) {
    throw new Error("Could not reach ExecutionEngine (is it running on :8081?)");
  }
  if (res.status === 401) clearSession("expired");
  if (!res.ok) throw await errorFrom(res);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

const get = (path) => call("GET", path);
const post = (path, body) => call("POST", path, body);
const put = (path, body) => call("PUT", path, body);
const del = (path) => call("DELETE", path);

const qs = (params = {}) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => { if (v != null && v !== "" && v !== false) p.set(k, v); });
  const s = p.toString();
  return s ? `?${s}` : "";
};

/**
 * Runs a trade/engine command. ExecutionEngine answers {status: ACCEPTED|REJECTED|FAILED, message, traceId} with
 * 200 / 422 / 403 / 500; all of those resolve to that object (check `.status`). Only a network failure, a 401 or a
 * non-JSON error rejects.
 */
async function sendCommand(commandDto) {
  try {
    return await post("/trades/command", commandDto);
  } catch (e) {
    if (e.body && e.body.status) return e.body;
    throw e;
  }
}

/**
 * Reads the server-sent events stream with fetch (EventSource can't send the Authorization header) and calls
 * onEvent(name, data) for each event until `signal` aborts. Resolves when the stream ends.
 */
async function stream(onEvent, signal) {
  const res = await fetch(`${ROOT}/stream`, { headers: { Accept: "text/event-stream", ...authHeader() }, signal });
  if (res.status === 401) clearSession("expired");
  if (!res.ok || !res.body) throw await errorFrom(res);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += value.replace(/\r\n/g, "\n");
    let cut;
    while ((cut = buffer.indexOf("\n\n")) >= 0) {
      const raw = buffer.slice(0, cut);
      buffer = buffer.slice(cut + 2);
      let name = "message";
      const data = [];
      raw.split("\n").forEach((line) => {
        if (line.startsWith("event:")) name = line.slice(6).trim();
        else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
      });
      if (data.length) {
        try { onEvent(name, JSON.parse(data.join("\n"))); } catch (_) { /* ignore a malformed event */ }
      }
    }
  }
}

export const execApi = {
  // engine
  status: () => get("/engine/status"),
  stream,
  restartEngine: () => post("/engine/restart"),
  stopEngine: () => post("/engine/stop"),
  startEngine: () => post("/engine/start"),
  // Starts the server's deploy-execution-engine unit: pull main, build, restart if anything changed.
  deployEngine: () => post("/engine/deploy"),
  // live bar streams DecisionEngine asked for, and restarting one (ADMIN)
  marketSubscriptions: () => get("/market-data/subscriptions"),
  restartStream: (timeframe, symbol) =>
    post(`/market-data/subscriptions/${encodeURIComponent(timeframe)}/${encodeURIComponent(symbol)}/restart`),

  // positions & account
  positions: () => get("/positions"),
  syncPositions: () => post("/positions/sync"),
  closePosition: (symbol) => post(`/positions/${encodeURIComponent(symbol)}/close`),
  closeAll: () => post("/positions/close-all"),
  account: () => get("/account"),
  refreshAccount: () => post("/account/refresh"),

  // orders, fills, alerts
  orders: (params) => get(`/orders${qs(params)}`),
  order: (id) => get(`/orders/${id}`),
  // { symbol, side: BUY|SELL, quantity, orderType: MKT|LMT|STP|STP_LMT, limitPrice?, stopPrice?, tif?, strategy? }
  placeOrder: (body) => post("/orders", body),
  cancelOrder: (brokerOrderId) => post(`/orders/${brokerOrderId}/cancel`),
  cancelOpenOrders: () => post("/orders/cancel-open"),
  executions: (params) => get(`/executions${qs(params)}`),
  alerts: (params) => get(`/alerts${qs(params)}`),
  alert: (id) => get(`/alerts/${id}`),
  retryAlert: (id) => post(`/alerts/${id}/retry`),

  // strategies
  strategies: (includeDeleted = false) => get(`/strategies${qs({ includeDeleted })}`),
  strategyStats: () => get("/strategies/stats"),
  createStrategy: (body) => post("/strategies", body),
  updateStrategy: (id, body) => put(`/strategies/${id}`, body),
  setStrategyStatus: (id, status) => post(`/strategies/${id}/status`, { status }),
  deleteStrategy: (id) => del(`/strategies/${id}`),

  // runtime parameters (app_param, scope EXECUTION): [{ key, value, defaultValue, overridden, kind, min, max, description, updatedBy, updatedAt }]
  params: () => get("/params"),
  // ADMIN; answers the updated parameter, or 400 {message} when the value isn't valid
  setParam: (key, value) => put(`/params/${encodeURIComponent(key)}`, { value }),
  resetParam: (key) => post(`/params/${encodeURIComponent(key)}/reset`),

  // end-of-day close: { enabled, minutesBeforeClose, closeAt, regularCloseAt, lastRunDate, updatedBy, updatedAt }
  endOfDayClose: () => get("/end-of-day-close"),
  // { enabled, minutesBeforeClose } (ADMIN)
  saveEndOfDayClose: (body) => put("/end-of-day-close", body),

  // kill switches
  killSwitches: () => get("/kill-switches"),
  createKillSwitch: (body) => post("/kill-switches", body),
  updateKillSwitch: (id, body) => put(`/kill-switches/${id}`, body),
  deleteKillSwitch: (id) => del(`/kill-switches/${id}`),
  activateKillSwitch: (id, detail) => post(`/kill-switches/${id}/activate`, { detail }),
  deactivateKillSwitch: (id) => post(`/kill-switches/${id}/deactivate`),
  stopAllTrading: (detail, triggerAction) => post("/kill-switches/stop-all", { detail, triggerAction }),

  // commands & test alerts
  sendCommand,
  // tvAlert mirrors TradingView's webhook payload (all strings); `secret` is the webhook's shared secret.
  sendAlert: (tvAlert) => post("/alerts/tv-hook", tvAlert).then(() => "Alert accepted (queued for processing)."),
};

// Values ExecutionEngine's enums accept (Jackson matches enum names case-sensitively).
export const IB_ORDER_TYPES = ["MKT", "LMT", "STP", "STP_LMT", "TRAIL", "MOC", "LOC"];
// What a manual order (POST /orders) accepts.
export const MANUAL_ORDER_TYPES = ["MKT", "LMT", "STP", "STP_LMT"];
export const MANUAL_TIF = ["DAY", "GTC", "IOC", "OPG", "FOK"];
export const POSITION_TYPES = ["LONG", "LONG_DAY", "SHORT", "LONG_SHORT"];
export const STRATEGY_TYPES = ["ALERT", "COMMAND", "AGENT"];
export const ORDER_STATUSES = ["ApiPending", "PendingSubmit", "PreSubmitted", "Submitted", "Filled", "Cancelled",
  "ApiCancelled", "PendingCancel", "Inactive"];
export const ALERT_STATES = ["RECEIVED", "IN_PROCESS", "PROCESSED", "FAILED"];
export const KILL_SCOPES = ["GLOBAL", "STRATEGY", "SYMBOL"];
export const KILL_ACTIONS = ["BLOCK_NEW_ORDERS", "CANCEL_OPEN_ORDERS", "CLOSE_POSITIONS", "ALL"];

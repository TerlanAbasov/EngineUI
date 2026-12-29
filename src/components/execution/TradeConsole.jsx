import { useState } from "react";
import { execApi, MANUAL_ORDER_TYPES, MANUAL_TIF } from "../../api/executionClient";
import { usePolling } from "../../hooks/usePolling";
import { useAuth } from "../../context/AuthContext";
import { report } from "./common";

// [id, label, admin only]
const COMMANDS = [
  ["BUY", "Buy", false],
  ["SELL", "Sell", false],
  ["SIGNAL", "Signal through a strategy", false],
  ["CLOSE", "Close position", false],
  ["CLOSE_ALL", "Close all positions", true],
  ["CANCEL_ORDER", "Cancel order", false],
  ["CANCEL_OPEN_ORDERS", "Cancel all open orders", true],
];

const initialForm = {
  symbol: "", strategy: "", quantity: "", orderType: "MKT", limitPrice: "", stopPrice: "", tif: "DAY",
  side: "BUY", price: "", identifier: "", stopLoss: "", takeProfit: "",
};

const needsLimit = (t) => t === "LMT" || t === "STP_LMT";
const needsStop = (t) => t === "STP" || t === "STP_LMT";
const canProtect = (t) => t === "MKT" || t === "LMT";

/**
 * Trade Console. Buy / Sell place an order exactly as entered (quantity, type, prices, time in force) via POST
 * /orders; a MKT or LMT order may carry a stop-loss (and take profit), which sends it as a protected bracket. "Signal through a strategy" sends a BUY/SELL command the way an alert would: the strategy sizes the
 * order and adds take-profit / stop-loss. The rest close positions or cancel orders.
 */
export default function TradeConsole({ onResult }) {
  const { isAdmin } = useAuth();
  const { data: strategies } = usePolling(() => execApi.strategies(false), 0);
  const [command, setCommand] = useState("BUY");
  const [form, setForm] = useState(initialForm);
  const [busy, setBusy] = useState(false);
  const upd = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const usable = (strategies || []).filter((s) => s.status !== "DELETED");
  const commands = COMMANDS.filter(([, , adminOnly]) => isAdmin || !adminOnly);

  const isOrder = command === "BUY" || command === "SELL";
  const protect = isOrder && canProtect(form.orderType) && (form.stopLoss !== "" || form.takeProfit !== "");
  const symbol = form.symbol.trim();
  const qty = Number(form.quantity);

  const orderProblem = () => {
    if (!symbol) return "Enter a symbol";
    if (!(qty > 0) || !Number.isInteger(qty)) return "Enter a whole number of shares";
    if (needsLimit(form.orderType) && !(Number(form.limitPrice) > 0)) return "Enter a limit price";
    if (needsStop(form.orderType) && !(Number(form.stopPrice) > 0)) return "Enter a stop price";
    if (protect) {
      const sl = Number(form.stopLoss);
      const tp = form.takeProfit === "" ? null : Number(form.takeProfit);
      const lmt = form.orderType === "LMT" ? Number(form.limitPrice) : null;
      const buy = command === "BUY";
      if (form.stopLoss === "") return "A take profit needs a stop-loss too";
      if (!(sl > 0) || (tp !== null && !(tp > 0))) return "Stop-loss and take profit must be above 0";
      const wrongSide = (p) => p !== null && (buy ? sl >= p : sl <= p);
      if (wrongSide(lmt) || wrongSide(tp)) {
        return `The stop-loss must be ${buy ? "below" : "above"} the limit and take-profit prices`;
      }
      if (lmt !== null && tp !== null && (buy ? tp <= lmt : tp >= lmt)) {
        return `The take profit must be ${buy ? "above" : "below"} the limit price`;
      }
    }
    return null;
  };
  const problem =
    isOrder ? orderProblem()
      : command === "SIGNAL" ? (!form.strategy ? "Choose a strategy" : !symbol ? "Enter a symbol" : !(Number(form.price) > 0) ? "Enter a reference price" : null)
        : command === "CLOSE" ? (!symbol ? "Enter a symbol" : null)
          : command === "CANCEL_ORDER" ? (!form.identifier.trim() ? "Enter an order id or symbol" : null)
            : null;

  const describeOrder = () => {
    const price = [needsStop(form.orderType) && `stop ${form.stopPrice}`, needsLimit(form.orderType) && `limit ${form.limitPrice}`]
      .filter(Boolean).join(", ");
    const bracket = protect
      ? `, stop-loss ${form.stopLoss}${form.takeProfit !== "" ? `, take profit ${form.takeProfit}` : ""}` : "";
    return `${command} ${qty} ${symbol} ${form.orderType}${price ? ` (${price})` : ""} ${form.tif}${bracket}`;
  };

  const submit = async () => {
    const confirmText = {
      BUY: `Place ${describeOrder()} on the live paper account?`,
      SELL: `Place ${describeOrder()} on the live paper account?`,
      SIGNAL: `${form.side} ${symbol} through strategy "${form.strategy}" at reference price ${form.price}?`,
      CLOSE: `Close the whole ${symbol} position at market? Its working orders are cancelled first.`,
      CLOSE_ALL: "Close ALL stock positions at market?",
      CANCEL_ORDER: `Cancel working order(s) for "${form.identifier.trim()}"?`,
      CANCEL_OPEN_ORDERS: "Cancel ALL working orders?",
    }[command];
    if (!window.confirm(confirmText)) return;

    setBusy(true);
    if (isOrder) {
      await report(onResult, describeOrder(), async () => {
        const o = await execApi.placeOrder({
          symbol, side: command, quantity: qty, orderType: form.orderType, tif: form.tif,
          limitPrice: needsLimit(form.orderType) ? Number(form.limitPrice) : null,
          stopPrice: needsStop(form.orderType) ? Number(form.stopPrice) : null,
          strategy: form.strategy || null,
          stopLossPrice: protect ? Number(form.stopLoss) : null,
          takeProfitPrice: protect && form.takeProfit !== "" ? Number(form.takeProfit) : null,
        });
        return `Order ${o.brokerOrderId} saved (${o.status}); it is being sent to IB — follow it on the Orders tab.`;
      });
    } else if (command === "SIGNAL") {
      const price = Number(form.price);
      await report(onResult, `${form.side} ${symbol} (${form.strategy})`, () => execApi.sendCommand({
        command: form.side, action: form.side, identifier: symbol, strategy: form.strategy,
        open: price, high: price, low: price, close: price,
      }));
    } else if (command === "CLOSE") {
      await report(onResult, `Close ${symbol}`, () => execApi.closePosition(symbol));
    } else if (command === "CLOSE_ALL") {
      await report(onResult, "Close all positions", execApi.closeAll);
    } else if (command === "CANCEL_ORDER") {
      await report(onResult, `Cancel ${form.identifier.trim()}`,
        () => execApi.sendCommand({ command: "CANCEL_ORDER", identifier: form.identifier.trim() }));
    } else if (command === "CANCEL_OPEN_ORDERS") {
      await report(onResult, "Cancel all open orders", execApi.cancelOpenOrders);
    }
    setBusy(false);
  };

  const label = COMMANDS.find(([id]) => id === command)?.[1] || command;
  const buttonText = isOrder ? `${label} ${symbol}`.trim() : command === "SIGNAL" ? `${form.side} ${symbol}`.trim() : label;
  const danger = command === "SELL" || command.startsWith("CLOSE") || command.startsWith("CANCEL");

  const strategySelect = (allowEmpty) => (
    <select value={form.strategy} onChange={(e) => upd("strategy", e.target.value)} style={{ width: "100%" }}>
      <option value="">{allowEmpty ? "none" : "choose…"}</option>
      {usable.map((s) => (
        <option key={s.id} value={s.name} disabled={!allowEmpty && s.status !== "ACTIVE"}>
          {s.name}{s.status !== "ACTIVE" ? ` (${s.status.toLowerCase()})` : ""}
        </option>
      ))}
    </select>
  );

  return (
    <div className="panel">
      <h3 style={{ marginTop: 0 }}>Trade Console</h3>
      <div className="muted" style={{ fontSize: 12, marginBottom: 12 }}>
        {isOrder && "Sent to IB as entered, with no strategy sizing. Add a stop-loss (and optionally a take profit) to a "
          + "MKT or LMT order to send it as a bracket: both stay working (GTC) until one fills. Without a stop-loss the "
          + "engine's stop check warns that the position is unprotected. The strategy is optional: it labels the order, "
          + "and a kill switch or a stopped strategy can refuse it."}
        {command === "SIGNAL" && "Handled like an alert: the strategy sizes the order (max amount ÷ price), picks the "
          + "order type and adds the take-profit / stop-loss bracket. Opening needs a flat position."}
        {command === "CLOSE" && "Cancels the symbol's working orders, then closes the whole position at market."}
        {command === "CLOSE_ALL" && "Closes every stock position at market, cancelling each symbol's working orders first."}
        {command === "CANCEL_ORDER" && "Cancels one working order by IB order id, or all working orders of a symbol."}
        {command === "CANCEL_OPEN_ORDERS" && "Cancels every working order."}
      </div>

      <div className="form-grid">
        <div>
          <label>Command</label>
          <select value={command} onChange={(e) => setCommand(e.target.value)} style={{ width: "100%" }}>
            {commands.map(([id, l]) => <option key={id} value={id}>{l}</option>)}
          </select>
        </div>

        {(isOrder || command === "SIGNAL" || command === "CLOSE") && (
          <div>
            <label>Symbol</label>
            <input style={{ width: "100%" }} placeholder="e.g. AAPL" value={form.symbol}
                   onChange={(e) => upd("symbol", e.target.value.toUpperCase())} />
          </div>
        )}

        {isOrder && (
          <>
            <div>
              <label>Strategy <span className="muted" style={{ textTransform: "none" }}>(optional)</span></label>
              {strategySelect(true)}
            </div>
            <div>
              <label>Quantity</label>
              <input type="number" min="1" step="1" style={{ width: "100%" }} value={form.quantity}
                     onChange={(e) => upd("quantity", e.target.value)} />
            </div>
            <div>
              <label>Order type</label>
              <select value={form.orderType} onChange={(e) => upd("orderType", e.target.value)} style={{ width: "100%" }}>
                {MANUAL_ORDER_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            {needsStop(form.orderType) && (
              <div>
                <label>Stop price</label>
                <input type="number" step="any" style={{ width: "100%" }} value={form.stopPrice}
                       onChange={(e) => upd("stopPrice", e.target.value)} />
              </div>
            )}
            {needsLimit(form.orderType) && (
              <div>
                <label>Limit price</label>
                <input type="number" step="any" style={{ width: "100%" }} value={form.limitPrice}
                       onChange={(e) => upd("limitPrice", e.target.value)} />
              </div>
            )}
            {canProtect(form.orderType) && (
              <>
                <div>
                  <label>Stop-loss <span className="muted" style={{ textTransform: "none" }}>(recommended)</span></label>
                  <input type="number" step="any" style={{ width: "100%" }} value={form.stopLoss}
                         placeholder={command === "BUY" ? "below entry" : "above entry"}
                         onChange={(e) => upd("stopLoss", e.target.value)} />
                </div>
                <div>
                  <label>Take profit <span className="muted" style={{ textTransform: "none" }}>(optional)</span></label>
                  <input type="number" step="any" style={{ width: "100%" }} value={form.takeProfit}
                         onChange={(e) => upd("takeProfit", e.target.value)} />
                </div>
              </>
            )}
            <div>
              <label>Time in force</label>
              <select value={form.tif} onChange={(e) => upd("tif", e.target.value)} style={{ width: "100%" }}>
                {MANUAL_TIF.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
          </>
        )}

        {command === "SIGNAL" && (
          <>
            <div>
              <label>Strategy</label>
              {strategySelect(false)}
            </div>
            <div>
              <label>Side</label>
              <select value={form.side} onChange={(e) => upd("side", e.target.value)} style={{ width: "100%" }}>
                <option>BUY</option><option>SELL</option>
              </select>
            </div>
            <div>
              <label>Reference price</label>
              <input type="number" step="any" style={{ width: "100%" }} value={form.price}
                     onChange={(e) => upd("price", e.target.value)} />
            </div>
          </>
        )}

        {command === "CANCEL_ORDER" && (
          <div>
            <label>Order id or symbol</label>
            <input style={{ width: "100%" }} placeholder="e.g. 1007 or AAPL" value={form.identifier}
                   onChange={(e) => upd("identifier", e.target.value.toUpperCase())} />
          </div>
        )}

        <div>
          <button disabled={busy || !!problem} onClick={submit} title={problem || ""} style={{
            width: "100%", ...(danger ? { background: "var(--red)", color: "#fff" } : {}),
          }}>
            {busy ? "Sending…" : buttonText}
          </button>
        </div>
      </div>
      {problem && !busy && <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>{problem}</div>}
    </div>
  );
}

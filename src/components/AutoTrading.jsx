import { api } from "../api/client";
import { usePolling } from "../hooks/usePolling";
import AutoTradeStatus from "./autotrade/AutoTradeStatus";
import AutoTradeSettings from "./autotrade/AutoTradeSettings";
import AutoTradeCommands from "./autotrade/AutoTradeCommands";
import StrategyPlan from "./autotrade/StrategyPlan";

/**
 * Auto trading: a job that watches the strategy plan's strategy–ticker pairs (or, without a plan, every listed strategy on every listed symbol) in the strategy's own timeframe and sends ExecutionEngine a BUY or SELL
 * when one turns LONG or SHORT on a bar that just completed. Switch it on or off here, set what it may send, and see what it did.
 */
export default function AutoTrading({ onOpenTab }) {
  const status = usePolling(() => api.autoTradeStatus(), 5000, []);
  const plan = usePolling(() => api.autoTradePlan(), 30000, []);
  const planInUse = (plan.data?.assignments || []).some((a) => a.enabled && a.symbols?.length);
  return (
    <div>
      <AutoTradeStatus status={status.data} error={status.error} onChanged={status.reload} />
      <StrategyPlan plan={plan.data} onSaved={plan.reload} onOpenTab={onOpenTab} autoTradingOn={!!status.data?.settings?.enabled} />
      <AutoTradeSettings settings={status.data?.settings} onSaved={status.reload} planInUse={planInUse} />
      <AutoTradeCommands />
    </div>
  );
}

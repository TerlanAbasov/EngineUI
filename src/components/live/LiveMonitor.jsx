import { useState } from "react";
import LiveHealth from "./LiveHealth";
import SignalFlow from "./SignalFlow";
import SymbolDrilldown from "./SymbolDrilldown";
import LivePauses from "./LivePauses";
import LiveAlerts from "./LiveAlerts";

/**
 * Live Monitor: is the live data healthy, how fast do signals become commands, and what went wrong lately. Pick a
 * symbol in the health table to chart it with a strategy's position changes; pause or repair it from the same row.
 */
export default function LiveMonitor() {
  const [symbol, setSymbol] = useState(null);
  const [pausesChanged, setPausesChanged] = useState(0);
  return (
    <div>
      <LiveHealth onChart={setSymbol} onPaused={() => setPausesChanged((n) => n + 1)} />
      {symbol && <SymbolDrilldown symbol={symbol} onClose={() => setSymbol(null)} />}
      <SignalFlow />
      <LivePauses changed={pausesChanged} />
      <LiveAlerts />
    </div>
  );
}

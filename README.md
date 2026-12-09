# EngineUI — QuantEngine frontend

React 18 + Vite + Recharts UI for the QuantEngine quant trading and backtesting
platform. Talks to the Spring Boot backend (repo: **DecisionEngine**) over REST.

## Run

```bash
npm install
npm run dev        # http://localhost:5173
```

Vite proxies `/api` to `http://localhost:8082` (see `vite.config.js`), so start the
backend first. To point at a different backend, set `VITE_API_BASE`.

It also proxies `/exec-api` to `http://localhost:8081` — the **ExecutionEngine**
paper-trading order execution service (a separate repo and process) used by the
**Execution** tab. Set `VITE_EXEC_API_BASE` to point that at a different host.

```bash
npm run build      # production bundle in dist/
```

## Tabs

- **Backtest** — run one strategy, all enabled strategies (leaderboard), or a
  market-neutral **pairs** backtest; pick a date range / capital / costs; view the
  per-strategy report (equity vs buy & hold, drawdown, KPIs, trades). A **run
  history** list reloads any saved run (`GET /api/backtests`).
- **Strategies** — enable/disable each of the 100 strategies.
- **Universe** — manage the stock list (add merges server-side via
  `POST /api/universe`, remove replaces via `PUT`, plus data pull).
- **Scanner** — current signals across enabled strategies. Loads the last
  persisted signals (`GET /api/signals`) on open, and — when the backend has
  `decision.execution-engine.url` set — can forward a LONG/SHORT row to
  ExecutionEngine (`POST /api/autotrade/forward`).
- **Auto Trading** — the on/off switch for the job that sends ExecutionEngine a BUY / SELL whenever
  a strategy turns LONG or SHORT on a completed bar (each in its own timeframe, for the whole Universe
  or a chosen list); quantity and order settings, and the log of every command with ExecutionEngine's answer.
- **Execution** — manages ExecutionEngine itself (paper account `DU8704817`), with the same login
  (ExecutionEngine checks the token against DecisionEngine's users and logs who did what):
  a live **Dashboard** (connection, positions with PnL and per-symbol close, account summary,
  order updates over server-sent events), **Orders** / executions with filters and cancel,
  TradingView **Alerts** with retry, **Strategies** (create, edit, stop/activate, delete, stats),
  **Risk** kill switches (global / strategy / symbol, automatic limits, “Stop all trading”),
  a manual **Trade** form that goes through a strategy, Telegram report commands, a test-alert
  sender (needs the webhook secret) and engine start/stop/restart. Changing strategies or kill
  switches, close-all, cancel-all and engine control need the ADMIN role. See
  `src/components/execution/`.

All timestamps from the backend are ISO-8601 instants (since the
bar-interval-timestamps migration) and are rendered as calendar dates, with the
clock shown only for intraday bars.

## Docker

```bash
docker build -t engineui .
# serves the built SPA on :80 and proxies /api to the "backend" host (see nginx.conf)
```

For the full stack (Postgres + backend + frontend) use the `docker-compose.yml` in
the DecisionEngine repo.

## On a phone

The UI adapts below 760px wide: a bottom tab bar (Auto Trading, Execution, Scanner, Chart, More), two-column
forms, sideways-scrolling sub-tabs and tables, and 16px inputs so iOS doesn't zoom. To use it like an app on an
iPhone, open it in Safari → Share → **Add to Home Screen**: it then starts full screen with its own icon and
keeps you logged in. Icons and `manifest.webmanifest` are in `public/`.


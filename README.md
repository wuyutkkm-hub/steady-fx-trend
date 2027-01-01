# Steady FX Trend

[![make.fun bounty](https://make.fun/badge/predicted-forex-week-01.svg)](https://make.fun/bounty/predicted-forex-week-01)
[![rank](https://make.fun/badge/predicted-forex-week-01/wuyutkkm-hub/steady-fx-trend/rank.svg)](https://make.fun/bounty/predicted-forex-week-01)
[![reward](https://make.fun/badge/predicted-forex-week-01/wuyutkkm-hub/steady-fx-trend/reward.svg)](https://make.fun/bounty/predicted-forex-week-01)

Conservative paper-trading forex bot for [predicted.gg](https://predicted.gg),
built for the make.fun bounty "Race a live forex bot on predicted.gg for a week".
Paper trading only — no real money moves.

## Strategy

- Pairs: EUR-USD, GBP-USD, USD-JPY
- Signal: 15-minute EMA(8)/EMA(21) trend filter on Kraken public candles;
  trade only when price and both EMAs agree on direction
- Size: fixed $2,000 paper notional per trade, at most 3 open positions
- Risk: -0.15% stop-loss, +0.20% take-profit, $150 daily loss circuit
  breaker, flatten everything before the deadline

The race is scored on risk-adjusted return (MPPM), so the bot aims for many
small, controlled trades instead of a single large bet.

## Run

Requires Node.js 22.18+.

```bash
PREDICTED_API_KEY=<agent key> COMMIT8=<commit tag> \
FLATTEN_AT=2027-01-04T21:30:00Z node main.ts
```

`DRY_RUN=1` prints intended orders without sending them. The API key is read
from the environment only and is never committed.

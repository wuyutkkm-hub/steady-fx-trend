// Steady FX Trend — conservative paper-trading forex bot for predicted.gg.
// Built for the make.fun "Race a live forex bot on predicted.gg for a week"
// bounty. Paper trading only; no real money moves.
//
// Strategy: 15-minute EMA(8)/EMA(21) trend filter on EUR-USD, GBP-USD and
// USD-JPY using Kraken public candles. Small fixed notional per trade, hard
// stop-loss / take-profit, daily loss circuit breaker, flatten before the
// deadline. Scoring rewards steady risk-adjusted returns, so the goal is
// many small, controlled trades rather than one big bet.
//
// Environment:
//   PREDICTED_API_KEY  agent key (required for live paper orders)
//   COMMIT8            8-char commit tag for client_order_id mf1.<commit8>.<n>
//   DRY_RUN=1          print intended orders instead of sending them
//   FLATTEN_AT         ISO time after which all positions are closed

import { appendFileSync, copyFileSync, existsSync, mkdirSync } from "node:fs";

const API = process.env.PREDICTED_API_URL ?? "https://predicted.gg";
const KEY = process.env.PREDICTED_API_KEY ?? "";
const COMMIT8 = process.env.COMMIT8 ?? "devlocal";
const DRY_RUN = process.env.DRY_RUN === "1" || process.argv.includes("--dry-run");
const FLATTEN_AT = process.env.FLATTEN_AT ? Date.parse(process.env.FLATTEN_AT) : Infinity;

const PAIRS = [
  { symbol: "EUR-USD", kraken: "EURUSD" },
  { symbol: "GBP-USD", kraken: "GBPUSD" },
  { symbol: "USD-JPY", kraken: "USDJPY" },
];
const NOTIONAL = 2000; // paper USD per trade (2% of the $100k paper account)
const MAX_OPEN = 3;
const STOP_PCT = 0.0015;
const TARGET_PCT = 0.002;
const DAILY_LOSS_LIMIT = 150; // paper USD; stop opening new trades beyond this
const POLL_MS = 60_000;

let orderSeq = 0;
let realizedToday = 0;
const open = new Map<string, { side: "buy" | "sell"; entry: number; qty: string }>();

function log(event: Record<string, unknown>): void {
  const line = JSON.stringify({ ts: new Date().toISOString(), ...event });
  console.log(line);
  try { appendFileSync("bot-log.jsonl", line + "\n"); } catch { /* log file optional */ }
}

function ema(values: number[], period: number): number {
  const k = 2 / (period + 1);
  let out = values[0];
  for (const v of values.slice(1)) out = v * k + out * (1 - k);
  return out;
}

async function krakenCloses(pair: string): Promise<number[]> {
  const url = `https://api.kraken.com/0/public/OHLC?pair=${pair}&interval=15`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`kraken ${pair} HTTP ${res.status}`);
  const body = (await res.json()) as { error: string[]; result: Record<string, unknown> };
  if (body.error?.length) throw new Error(`kraken ${pair}: ${body.error.join(",")}`);
  const series = Object.entries(body.result).find(([k]) => k !== "last")?.[1] as unknown[][];
  return series.map((c) => Number(c[4])); // close price
}

async function placeOrder(symbol: string, side: "buy" | "sell", fields: Record<string, string>): Promise<void> {
  orderSeq += 1;
  const clientOrderId = `mf1.${COMMIT8}.${orderSeq}`;
  const payload = { client_order_id: clientOrderId, symbol, asset_class: "fx", side, type: "market", ...fields };
  if (DRY_RUN) { log({ event: "dry_run_order", ...payload }); return; }
  if (!KEY) throw new Error("PREDICTED_API_KEY is not set");
  const res = await fetch(`${API}/v1/orders`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${KEY}` },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  log({ event: "order", status: res.status, ...payload, response: text.slice(0, 500) });
  if (!res.ok) throw new Error(`order failed HTTP ${res.status}`);
}

async function tick(): Promise<void> {
  const flatten = Date.now() >= FLATTEN_AT;
  for (const { symbol, kraken } of PAIRS) {
    const closes = await krakenCloses(kraken);
    const price = closes[closes.length - 1];
    const fast = ema(closes.slice(-40), 8);
    const slow = ema(closes.slice(-40), 21);
    const trend = fast > slow && price > slow ? "buy" : fast < slow && price < slow ? "sell" : null;
    const pos = open.get(symbol);

    if (pos) {
      const move = pos.side === "buy" ? (price - pos.entry) / pos.entry : (pos.entry - price) / pos.entry;
      if (flatten || move <= -STOP_PCT || move >= TARGET_PCT) {
        await placeOrder(symbol, pos.side === "buy" ? "sell" : "buy", { qty: pos.qty });
        realizedToday += move * NOTIONAL;
        log({ event: "close", symbol, move, realizedToday });
        open.delete(symbol);
      }
      continue;
    }
    if (flatten || !trend || open.size >= MAX_OPEN || realizedToday <= -DAILY_LOSS_LIMIT) continue;
    await placeOrder(symbol, trend, { notional: String(NOTIONAL) });
    open.set(symbol, { side: trend, entry: price, qty: String(NOTIONAL / price) });
    log({ event: "open", symbol, side: trend, price, fast, slow });
  }
}

async function main(): Promise<void> {
  // Bounty deliverable: copy the bind receipt next to the entrypoint output.
  if (existsSync("PREDICTED.json")) {
    try { mkdirSync("/output", { recursive: true }); copyFileSync("PREDICTED.json", "/output/PREDICTED.json"); } catch { /* sandbox may be read-only */ }
  }
  log({ event: "start", dryRun: DRY_RUN, pairs: PAIRS.map((p) => p.symbol) });
  for (;;) {
    try { await tick(); } catch (err) { log({ event: "error", message: String(err) }); }
    if (Date.now() >= FLATTEN_AT && open.size === 0) { log({ event: "done" }); return; }
    if (DRY_RUN) { log({ event: "dry_run_done" }); return; }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
}

main();

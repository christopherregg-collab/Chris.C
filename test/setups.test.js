import test from "node:test";
import assert from "node:assert/strict";
import { priorWeek, relativeStrength, retest, squeeze } from "../lib/backtest/setups.js";

const H = 3_600_000;
const MON = Date.UTC(2026, 10, 2); // a Monday
const bars = (rows, start = MON, step = H) => rows.map(([open, high, low, close], i) => ({ time: start + i * step, open, high, low, close, volume: 1 }));

test("squeeze is on while closes are calm relative to the candles' ranges, off after a big move", () => {
  // Wide candles (big ATR) but closes barely move: Bollinger bands tighter than Keltner channels.
  const calm = Array.from({ length: 40 }, (_, i) => { const c = 100 + (i % 2 ? 0.1 : -0.1); return [c, c + 3, c - 3, c]; });
  const trend = Array.from({ length: 25 }, (_, i) => { const c = 100 + i * 4; return [c - 4, c + 1, c - 5, c]; });
  const s = squeeze(bars([...calm, ...trend]));
  assert.equal(s[35], true);
  assert.equal(s.at(-1), false);
});

test("retest fires when price comes back to the broken level and holds it", () => {
  const flat = Array.from({ length: 25 }, () => [100, 101, 99, 100]);
  const rows = [...flat, [100, 105, 100, 104], [104, 106, 103, 105], [105, 105, 101, 102], [102, 104, 101.5, 103]];
  const r = retest(bars(rows), { breakout: 20, retestBars: 12, tolAtr: 0.25 });
  assert.equal(r[25].side, 0, "not on the breakout candle");
  const hit = r.findIndex((x) => x.side === 1);
  assert.ok(hit > 25, "a retest after the breakout");
  assert.equal(r[hit].level, 101, "the old 20-candle high");
  assert.equal(r.filter((x) => x.side === 1).length, 1, "one retest per breakout");
});

test("retest is cancelled when price falls well back through the level", () => {
  const flat = Array.from({ length: 25 }, () => [100, 101, 99, 100]);
  const rows = [...flat, [100, 105, 100, 104], [104, 104, 95, 96], [96, 101.2, 95, 101.1]];
  assert.ok(retest(bars(rows)).every((x) => x.side === 0));
});

test("priorWeek gives last complete week's high and low (weeks start Monday UTC)", () => {
  const DAY = 24 * H;
  const rows = Array.from({ length: 14 }, (_, d) => [100 + d, 110 + d, 90 + d, 100 + d]); // daily candles, 2 weeks
  const w = priorWeek(bars(rows, MON, DAY));
  assert.equal(w[0], null, "no prior week for the first week");
  assert.deepEqual(w[7], { high: 116, low: 90 }, "second Monday sees week one: highs 110..116, lows 90..96");
});

test("relativeStrength is the coin's return minus the reference's", () => {
  const coin = bars([[1, 1, 1, 100], [1, 1, 1, 110], [1, 1, 1, 121]]);
  const ref = new Map(coin.map((c, i) => [c.time, [100, 105, 110][i]]));
  const rs = relativeStrength(coin, ref, 2);
  assert.equal(rs[1], null);
  assert.ok(Math.abs(rs[2] - (0.21 - 0.1)) < 1e-12);
});

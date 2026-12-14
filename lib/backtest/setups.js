// Extra breakout setups for the backtest engine (Dec 2026 batch). Each function takes the
// candles (oldest first) and returns one value per candle, using only data up to that candle.

import { atr, bollinger, donchian } from "./ta.js";
import { ema } from "../indicators.js";

const DAY = 86_400_000;
const WEEK = 7 * DAY;

/**
 * Volatility squeeze (the "TTM squeeze"): true while the Bollinger Bands (20, 2) sit inside
 * the Keltner Channels (EMA 20 +/- kcMult x ATR), i.e. volatility is unusually compressed.
 */
export function squeeze(candles, { bars = 20, kcMult = 1.5 } = {}) {
  const closes = candles.map((c) => c.close);
  const bb = bollinger(closes, bars, 2);
  const mid = ema(closes, bars);
  const a = atr(candles, 14);
  return candles.map((_, i) => {
    if (bb.upper[i] === null || mid[i] === null || a[i] === null) return false;
    return bb.upper[i] < mid[i] + kcMult * a[i] && bb.lower[i] > mid[i] - kcMult * a[i];
  });
}

/**
 * Breakout-and-retest: after a close beyond the previous `breakout`-candle high (low), wait up
 * to `retestBars` candles for price to come back to that level (within `tolAtr` ATR) and close
 * on the breakout side of it. Returns { side, level } per candle (side 0 = no signal). A close
 * more than 1 ATR back through the level cancels the setup; one retest per breakout.
 */
export function retest(candles, { breakout = 20, retestBars = 12, tolAtr = 0.25 } = {}) {
  const ch = donchian(candles, breakout);
  const a = atr(candles, 14);
  const out = candles.map(() => ({ side: 0, level: null }));
  let up = null, down = null; // { level, k }
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    if (a[i] === null || ch.upper[i] === null) continue;
    // Check pending setups first (a retest can't happen on the breakout candle itself).
    if (up && i - up.k <= retestBars) {
      if (c.close < up.level - a[i]) up = null;
      else if (c.low <= up.level + tolAtr * a[i] && c.close > up.level) { out[i] = { side: 1, level: up.level }; up = null; }
    } else up = null;
    if (down && i - down.k <= retestBars) {
      if (c.close > down.level + a[i]) down = null;
      else if (c.high >= down.level - tolAtr * a[i] && c.close < down.level) { out[i] = { side: -1, level: down.level }; down = null; }
    } else down = null;
    // New breakouts.
    if (c.close > ch.upper[i]) up = { level: ch.upper[i], k: i };
    if (c.close < ch.lower[i]) down = { level: ch.lower[i], k: i };
  }
  return out;
}

/** Previous complete UTC week's (Monday to Sunday) high and low, for every candle. */
export function priorWeek(candles) {
  const weekOf = (t) => Math.floor((t - 4 * DAY) / WEEK); // weeks starting Monday (1970-01-05)
  const stats = new Map();
  for (const c of candles) {
    const w = weekOf(c.time);
    const s = stats.get(w);
    if (!s) stats.set(w, { high: c.high, low: c.low });
    else { s.high = Math.max(s.high, c.high); s.low = Math.min(s.low, c.low); }
  }
  return candles.map((c) => stats.get(weekOf(c.time) - 1) ?? null);
}

/**
 * Relative strength vs a reference coin (e.g. BTC): the coin's return over `bars` candles minus
 * the reference's over the same candles. `refByTime` maps candle time -> reference close.
 */
export function relativeStrength(candles, refByTime, bars) {
  return candles.map((c, i) => {
    if (i < bars) return null;
    const r0 = refByTime.get(candles[i - bars].time), r1 = refByTime.get(c.time);
    if (!r0 || !r1) return null;
    return (c.close / candles[i - bars].close - 1) - (r1 / r0 - 1);
  });
}

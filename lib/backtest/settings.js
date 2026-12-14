// Strategy, risk-level and exchange settings for the backtester.
// Everything here is a setting: change it and re-run. Nothing is tuned.

const HOUR = 3_600_000;

/** Exchange costs. Check BloFin's current fee page and set these to your tier. */
export const COSTS = {
  takerFee: 0.0006,     // 0.06% per market fill: stops, exits, adds, and entries when entry.type is "market".
  makerFee: 0.0002,     // 0.02% per limit fill: entries when entry.type is "limit". No slippage on those.
  slippage: 0.0005,     // 0.05% per market fill, against you.
  maintenanceMargin: 0.005, // 0.5% of notional; equity below this at the worst intrabar price = liquidated.
  // Used only when no funding history file is present: +0.01% per 8h, longs pay, shorts receive.
  defaultFundingRate: 0.0001,
  fundingEveryMs: 8 * HOUR,
};

/**
 * Order size limits per symbol, in base units (BTC, ETH). Replaced by real values
 * from BloFin's instruments endpoint when `npm run backtest:fetch` has been run.
 * qtyStep = contractValue * lotSize, minQty = contractValue * minSize.
 */
export const DEFAULT_SPECS = {
  "BTC-USDT": { qtyStep: 0.0001, minQty: 0.0001, maxLeverage: 150 },
  "ETH-USDT": { qtyStep: 0.001, minQty: 0.001, maxLeverage: 150 },
};

/** Coins both strategies trade. Liquid BloFin USDT perpetuals. */
export const SYMBOLS = ["BTC-USDT", "ETH-USDT", "SOL-USDT", "XRP-USDT", "BNB-USDT", "DOGE-USDT"];

/**
 * Coins the dashboard scanner watches: the six traded coins plus the 21 most-traded other
 * crypto perpetuals on BloFin (Nov 2026; tokenized stocks and commodities left out).
 * Watch-only: on these 21, Big Swing's backtested edge was much thinner (+0.11R a trade
 * against +0.84R on the six), so they aren't traded.
 */
export const WATCHLIST = [
  ...SYMBOLS,
  ...["ZEC", "NEAR", "HYPE", "PEPE", "1000BONK", "LINK", "XMR", "SUI", "ENA", "BCH", "INJ", "TRX",
    "AVAX", "LTC", "XLM", "UNI", "AAVE", "ADA", "TAO", "ONDO", "HBAR"].map((c) => `${c}-USDT`),
];

/**
 * Win-streak risk ladder ("learning" position sizing, anti-martingale):
 * - start at baseRisk
 * - from the `winsToStep`-th win in a row onward, each win raises risk by `step` (up to `ceiling`)
 * - any loss: back to baseRisk; `lossesToHalve` losses in a row: half of baseRisk until a win
 * - equity more than `drawdownCapAt` below its peak: risk capped at baseRisk until a new high
 */
export const LEVELS = {
  conservative: { label: "Conservative", baseRisk: 0.01, step: 0.0025, ceiling: 0.02, leverageCap: 3 },
  aggressive:   { label: "Aggressive",   baseRisk: 0.02, step: 0.005, ceiling: 0.04, leverageCap: 5 },
  max:          { label: "Max",          baseRisk: 0.03, step: 0.01, ceiling: 0.06, leverageCap: 10 },
};

export const LADDER = { winsToStep: 2, lossesToHalve: 2, drawdownCapAt: 0.10 };

/** Hard limits that apply at every level. Set killSwitch to null to disable it. */
export const LIMITS = { dailyLossCap: 0.05, killSwitch: 0.25, maxOpenPositions: 3 };

// Entries are limit orders at the signal candle's close (maker fee, no slippage), valid for
// `waitBars` candles. A signal that runs away without coming back is a missed trade.
const LIMIT_ENTRY = { type: "limit", offsetAtr: 0, waitBars: 1 };

// History of decisions (Nov 2026 backtests, see ROADMAP.md):
// - 1h breakouts: an edge before costs, but ~300 trades a year paid more in costs than it made.
// - 4h breakouts, both directions: Core had no edge; Big Swing's longs did, its shorts lost.
// So Core became a long-only daily trend-holder and Big Swing long-only.
// - Daily EMA trend-holder: whipsawed in 2024-2026 (walk-forward -9% to -12%), so Core is now
//   time-series momentum with volatility-based sizing (walk-forward +5%, fixed 20-30d better).
//
// `walkForward.grid` lists the settings the walk-forward test may choose between in each
// training window. The values above it are the defaults used everywhere else.

export const STRATEGIES = {
  core: {
    label: "Core Momentum",
    symbols: SYMBOLS,
    barMs: 24 * HOUR,
    // Time-series momentum: hold a coin while its close is above its close `lookback` days
    // ago; exit when it isn't. Crypto research finds momentum over 1-4 week horizons.
    signal: "momentum",
    lookback: 30,
    sides: "long",
    trendFilters: [],
    breakout: null,
    exitChannel: null,
    stopAtr: 3,            // protective stop only; the momentum exit does the work
    trailAtr: 100,         // effectively no trailing stop
    // Each coin gets equity / 6, scaled by 60% / its 30-day annualized volatility (max half
    // the account per coin); the risk ladder scales that up or down (1% risk = 1x).
    sizing: { type: "volatility", targetVol: 0.6, volBars: 30, maxWeight: 0.5 },
    dailyLossCap: null,    // a trend-holder rides through -5% days; the kill switch still applies
    maxOpenPositions: 6,
    entry: LIMIT_ENTRY,
    pyramid: null,
    walkForward: { grid: { lookback: [20, 30, 60, 90, 120], trailAtr: [8, 100] } },
  },
  swing: {
    label: "Big Swing",
    symbols: SYMBOLS,
    barMs: 4 * HOUR,
    breakout: 20,          // enter on a close above the 20-candle high
    exitChannel: 10,       // exit on a close below the 10-candle low
    sides: "long",
    trendFilters: [{ ms: 24 * HOUR, ema: 50 }],   // daily close above its EMA(50)
    adxMin: 30,            // only strong trends
    volumeMult: 1.5,       // volume spike: 1.5x its 20-candle average
    stopAtr: 2,
    trailAtr: 3,
    entry: LIMIT_ENTRY,
    // Add the same size again each time price moves `everyAtr` ATR past the last add,
    // up to `maxAdds` times; the stop moves to `stopAtr` ATR behind the latest add.
    pyramid: { maxAdds: 3, everyAtr: 1 },
    maxRise24h: 0.3,       // skip coins already up 30%+ in 24h: chasing pumps lost money in testing
    walkForward: { grid: { breakout: [20, 40], adxMin: [25, 30], trailAtr: [3, 4] } },
  },
  active: {
    label: "Active Swing",
    // Volatile alts on 1h candles: about 0.5 trades a day (3-4 a week). Tested Nov 2026:
    // walk-forward +123% to +147% (Oct 2024 to Nov 2026) on 7 start dates, worst drop 19-24%,
    // 8 of 11 coins positive. Shares SOL, XRP, BNB and DOGE with Big Swing: each bot skips a
    // coin that already has a position or order it didn't place.
    symbols: ["XRP", "ADA", "SOL", "DOGE", "SUI", "LINK", "AVAX", "PEPE", "XLM", "INJ", "BNB"].map((c) => `${c}-USDT`),
    barMs: HOUR,
    breakout: 40,          // close above the 40-hour high
    exitChannel: 10,
    sides: "long",
    trendFilters: [{ ms: 4 * HOUR, ema: 50 }, { ms: 24 * HOUR, ema: 50 }], // 4h AND daily uptrend
    adxMin: 30,
    volumeMult: 1.5,
    stopAtr: 2,
    trailAtr: 5,
    maxOpenPositions: 5,
    entry: LIMIT_ENTRY,
    pyramid: null,         // on 1h, adding to winners lost money (market fills, tighter stops)
    // Only alts outperforming BTC over the last 4 weeks (Dec 2026 batch: +102% -> +151%,
    // PF 1.32 -> 1.52, better in both halves).
    rsFilter: { symbol: "BTC-USDT", bars: 672 },
    maxRise24h: 0.3,       // skip coins already up 30%+ in 24h: chasing pumps lost money in testing
    walkForward: { grid: { breakout: [20, 40], adxMin: [25, 30], trailAtr: [3, 5] } },
  },
  swingShort: {
    label: "Big Swing Short",
    // EXPERIMENTAL (paper, and live at the owner's request). Big Swing's rules flipped to short the same six coins,
    // only while BTC's daily close is below its EMA 50, taking profit at 3x the risk. In testing
    // (Mar 2023 to Nov 2026) it made +16%, PF 1.31, but faded from PF 1.73 in the first half to
    // 1.07 in the second, so it's paper-traded to gather evidence, not trusted.
    symbols: SYMBOLS,
    barMs: 4 * HOUR,
    breakout: 40,          // close below the 40-candle low
    exitChannel: 10,       // exit on a close above the 10-candle high
    sides: "short",
    trendFilters: [{ ms: 24 * HOUR, ema: 50 }],   // the coin's daily close below its EMA 50
    shortRegime: { symbol: "BTC-USDT", ms: 24 * HOUR, ema: 50 }, // and BTC's too
    adxMin: 30,
    volumeMult: 1.5,
    stopAtr: 2,
    trailAtr: 3,
    targetR: 3,            // take profit at 3x the distance to the stop
    maxRise24h: 0.3,       // don't short a coin already down 30%+ in 24h
    entry: LIMIT_ENTRY,
    pyramid: null,
    walkForward: { grid: { breakout: [20, 40], targetR: [2, 3] } },
  },
  squeeze: {
    label: "Squeeze Breakout",
    // Dec 2026 batch: a 20-candle breakout within 6 candles of a volatility squeeze (Bollinger
    // Bands inside Keltner Channels), volume 1.5x average, daily uptrend; Big Swing's exits.
    // 13 coins, Mar 2023 to Dec 2026: +686%, worst drop 31%, PF 2.07 (nudged settings +166% to
    // +728%, PF 1.6-2.4); only 20% of its trades overlap Big Swing's.
    symbols: [...SYMBOLS, ...["ADA", "SUI", "LINK", "AVAX", "PEPE", "XLM", "INJ"].map((c) => `${c}-USDT`)],
    barMs: 4 * HOUR,
    signal: "squeeze",
    breakout: 20,
    squeezeLookback: 6,
    kcMult: 1.5,
    volumeMult: 1.5,
    adxMin: 0,
    sides: "long",
    trendFilters: [{ ms: 24 * HOUR, ema: 50 }],
    exitChannel: 10,
    stopAtr: 1.5,
    trailAtr: 3,
    maxOpenPositions: 5,
    maxRise24h: 0.3,
    entry: LIMIT_ENTRY,
    pyramid: { maxAdds: 3, everyAtr: 1 },
    walkForward: { grid: { breakout: [20, 30], volumeMult: [1.3, 1.5] } },
  },
};

/** Walk-forward windows: choose settings on 12 months, trade them for the next 3. */
export const WALK_FORWARD = { trainDays: 365, testDays: 91 };

/** Default money split: 80% Core Momentum, 20% Big Swing. */
export const DEFAULT_ALLOCATION = { core: 240, swing: 60, active: 100, swingShort: 60, squeeze: 100 };

// Big Swing's live and paper stop is 1.5 ATR (owner's decision, Nov 2026): in testing a tighter
// stop beat 2 ATR (+203% vs +79%, both halves better) and the walk-forward picked 1.5 ATR every
// quarter. Active Swing keeps 2 ATR (higher return than 3 ATR, which was smoother).

/**
 * Paper trading on BloFin's demo account (scripts/paper-trader.js).
 * `overrides` are the settings the latest walk-forward window chose for this strategy
 * (Sep 2026). Re-check them each quarter in the backtest report's walk-forward table.
 */
export const PAPER = {
  strategy: "swing",
  level: "conservative",
  pot: 60,
  overrides: { breakout: 40, adxMin: 30, trailAtr: 3, stopAtr: 1.5 },
};

/**
 * Real-money trading (scripts/paper-trader.js --live, only with LIVE_TRADING=on in .env).
 * Same rules as the paper trader; its own state in data/live.
 */
export const LIVE = {
  strategy: "swing",
  level: "conservative",
  pot: 60,
  overrides: { breakout: 40, adxMin: 30, trailAtr: 3, stopAtr: 1.5 },
};

/** Paper trading Active Swing on the demo account (scripts/paper-trader.js --active). */
export const PAPER_ACTIVE = { strategy: "active", level: "conservative", pot: 100, overrides: {} };

/** Live Active Swing (scripts/paper-trader.js --live --active, only with LIVE_TRADING=on). */
export const LIVE_ACTIVE = { strategy: "active", level: "conservative", pot: 100, overrides: {} };

/** Big Swing Short on the demo account (scripts/paper-trader.js --short). */
export const PAPER_SHORT = { strategy: "swingShort", level: "conservative", pot: 60, overrides: {} };

/**
 * Live Big Swing Short (scripts/paper-trader.js --live --short, only with LIVE_TRADING=on).
 * Experimental, run live at the owner's request (Nov 2026): its backtest edge faded in the
 * recent half, so judge it on ~30 trades (see LIVE_TRADING.md).
 */
export const LIVE_SHORT = { strategy: "swingShort", level: "conservative", pot: 60, overrides: {} };

/** Squeeze Breakout on the demo account (scripts/paper-trader.js --squeeze). */
export const PAPER_SQUEEZE = { strategy: "squeeze", level: "conservative", pot: 100, overrides: {} };

/** Live Squeeze Breakout (--live --squeeze, only with LIVE_TRADING=on): `go-live.sh squeeze` after demo. */
export const LIVE_SQUEEZE = { strategy: "squeeze", level: "conservative", pot: 100, overrides: {} };

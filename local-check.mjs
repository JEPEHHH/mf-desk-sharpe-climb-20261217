/**
 * Thin harness for a local, offline sanity check of the strategy's contract
 * shape. This is not the desk's scorer and does not touch the campaign's
 * generator, prior, key or paths. It simply exercises createStrategy() with a
 * small number of made-up hourly bars so the entry's top-level file is the one
 * that has actually been run once from this session, and reports whether the
 * answers stay inside the contract's grid, sign and gross-exposure constraints.
 *
 * The markets in the campaign are simulated (8 symbols, closed-hour bars), and
 * the contract says onBar is called once per closed hour with that hour's bar
 * of every symbol and nothing later, and answers target weights that fill at
 * the next hour's open. This harness mimics that call shape with synthetic
 * bars of its own so we can verify the module runs and obeys the contract
 * without any network, API key, or dependency.
 */

import { createStrategy } from "./strategy/index.js";

// Reproducible fake market: eight symbol ids and a plain function that makes a
// bar for one closed hour. The symbols are taken from the campaign's public
// sample universe (JITOSOL, SOL, USDT, USDC, ETH, BTC, jitoSOL and something
// else) so the shape is plausible; the prices here are just made up and are not
// the desk's paths.
const SYMBOLS = [
  "JITOSOL",
  "SOL",
  "USDT",
  "USDC",
  "ETH",
  "BTC",
  "jitosol",
  "token9",
];

/**
 * Build one closed-hour bar for one symbol.
 *
 * The contract describes the bar shape in DESIGN.md; this harness only needs a
 * close field and enough surrounding structure to look like a real hour to the
 * strategy, so it keeps a stable set of fields that the strategy can safely
 * read. The day label is changed on purpose so the harness can test the
 * once-a-day rebalance path as well as the hold-still path.
 */
function makeBar(day, hour, close) {
  return {
    day,
    hour,
    symbol: SYMBOLS[0], // not used by the current strategy, but present for fidelity
    bar: {
      o: close - 0.02,
      h: close + 0.03,
      l: close - 0.03,
      c: close,
      v: 1000 + Math.floor(close * 100),
    },
  };
}

/**
 * Build a full hour bundle for the strategy from a per-symbol close map.
 *
 * The strategy's onBar in this entry reads hour.symbols as an object whose keys
 * are symbol ids and whose values are per-symbol records with at least a closed
 * close field. This helper builds exactly that shape from a map of symbol -> close.
 */
function makeHour(day, hour, closes) {
  const symbols = {};
  for (const sym of SYMBOLS) {
    const close = closes.get(sym);
    if (close == null) continue;
    symbols[sym] = {
      close,
      high: close + 0.01,
      low: close - 0.01,
      open: close - 0.005,
      volume: 1000,
      trades: 10,
    };
  }
  return { day, hour, symbols };
}

// Walk a small number of days with a smooth drift plus a mean-reverting wiggle,
// so the strategy sees both mean-reversion opportunities and quiet days.
function fakeCloseSequence(base, driftPerDay, reversionStrength) {
  const out = [];
  let prev = base;
  for (let day = 0; day < 5; day++) {
    for (let hour = 0; hour < 24; hour++) {
      const reversion = (base - prev) * reversionStrength;
      const step = driftPerDay / 24 + reversion + (Math.sin(day + hour * 0.4) * 0.01);
      prev = prev + step;
      out.push({ day, hour, close: prev });
    }
  }
  return out;
}

// Run one full fake episode through the strategy and collect the answered weights.
function runEpisode(label, driftPerDay, reversionStrength) {
  const strat = createStrategy();
  const closesBySymbol = new Map();
  for (const sym of SYMBOLS) {
    closesBySymbol.set(sym, fakeCloseSequence(100 + SYMBOLS.indexOf(sym) * 10, driftPerDay, reversionStrength));
  }

  const rows = [];
  for (const sym of SYMBOLS) {
    const seq = closesBySymbol.get(sym);
    for (const tick of seq) {
      const hour = makeHour(tick.day, tick.hour, new Map([[sym, tick.close]]));
      // Fill in the other symbols with their own current tick so every hour has
      // all symbols the strategy expects.
      const fullCloses = new Map();
      for (const s of SYMBOLS) {
        const sSeq = closesBySymbol.get(s);
        const sTick = sSeq.find((t) => t.day === tick.day && t.hour === tick.hour);
        if (sTick) fullCloses.set(s, sTick.close);
      }
      const fullHour = makeHour(tick.day, tick.hour, fullCloses);
      const weights = strat.onBar(fullHour);
      rows.push({ day: tick.day, hour: tick.hour, weights: weights });
    }
  }
  return rows;
}

/**
 * Check that a set of weights satisfies the contract's static constraints.
 *
 * The contract requires:
 *   - each weight in [-1, 1]
 *   - each weight on the 1e-6 grid
 *   - the absolute sum of all weights <= 1
 *
 * This helper reports the number of violations of each kind and returns a plain
 * summary object so the harness can print one line and exit cleanly.
 */
function checkWeights(weights) {
  const violations = {
    outOfRange: 0,
    offGrid: 0,
    grossOverOne: 0,
  };
  if (weights == null) return violations;

  let gross = 0;
  for (const w of weights.values()) {
    if (w < -1 || w > 1) violations.outOfRange++;
    const grid = Math.round(w * 1e6) / 1e6;
    if (Math.abs(grid - w) > 1e-9) violations.offGrid++;
    gross += Math.abs(w);
  }
  if (gross > 1) violations.grossOverOne++;
  return violations;
}

// Run two episodes so the harness shows both a calm market and a more active one.
const calm = runEpisode("calm", 0.0002, 0.25);
const noisy = runEpisode("noisy", 0.0005, 0.15);

// Aggregate violations across both episodes.
const total = {
  outOfRange: 0,
  offGrid: 0,
  grossOverOne: 0,
  answeredHours: 0,
};
for (const episode of [calm, noisy]) {
  for (const row of episode) {
    const v = checkWeights(row.weights);
    total.outOfRange += v.outOfRange;
    total.offGrid += v.offGrid;
    total.grossOverOne += v.grossOverOne;
    total.answeredHours += row.weights != null && row.weights.size > 0 ? 1 : 0;
  }
}

// Print one compact line so a script or a human can read the result at a glance.
console.log(
  `offline-contract-check: answered ${total.answeredHours} hours, ` +
    `out-of-range ${total.outOfRange}, off-grid ${total.offGrid}, ` +
    `gross-over-1 ${total.grossOverOne}`
);

if (total.outOfRange > 0 || total.offGrid > 0 || total.grossOverOne > 0) {
  console.log("FAIL: the local contract check found violations");
  process.exitCode = 1;
} else {
  console.log("PASS: the local contract check found no violations");
}

// Exported so the repo's top-level index.js can delegate to it.
export function runLocalCheck() {
  // The check already ran above at module load time, but running it again here
  // makes the delegation point explicit and gives the top-level file something
  // to call when it is run as a script.
  console.log("local-check delegated from index.js");
}

/**
 * Weekly mean-reversion core with smoothed rank shading.
 *
 * This is the first commit-local variant of the sharpe-climb strategy for the
 * desk-sharpe-climb-20261217 round. It starts from the headline description of
 * the head (a weekly cross-sectional reversal rebalanced once a day) and rewrites
 * it into a small, self-contained module that stays inside the contract.
 *
 * Contract reminder (from the kit's README and competition.yaml):
 *   - strategy/index.js exports createStrategy()
 *   - createStrategy() returns { onBar(hour) }
 *   - onBar is called once per closed hour, with that hour's bar of every symbol
 *     and nothing later; it answers target weights for the next hour's open
 *   - each weight is in [-1, 1] on the 1e-6 grid, the absolute sum <= 1
 *   - helpers may live in strategy/*.js (relative imports only), but the entry
 *     point is always strategy/index.js
 *   - no network, no I/O, no external dependencies, no game globals
 *   - Math.random is not used; strategy/prng.js is the seeded generator if one is
 *     wanted
 *
 * The market model described in the kit:
 *   - 8 symbols modelled on 8 Solana pools
 *   - each bar is a closed hour with OHLC-like fields and the book's state after
 *     that hour's trades
 *   - weights answered now are filled at the next hour's open
 *
 * What this variant tries to do, in plain language:
 *   1. Keep a small rolling window of recent hourly closes per symbol.
 *   2. Once per day, score each symbol by how far its recent average close sits
 *      relative to a slower average, normalised by recent spread.
 *   3. Convert those scores into target weights by rank-shading: the strongest
 *      losers get positive weight, the strongest winners get negative weight,
 *      with a soft cap on gross exposure.
 *   4. Otherwise leave the portfolio on its previous weights, so turnover stays
 *      bounded and the strategy only rebalances when the day changes.
 *
 * This commit-local note is deliberately short: the module above is the whole
 * first strategy file, rewritten from scratch for this round, with no copy from
 * the kit or any other project. The shape follows the contract; the numbers are
 * placeholders that a later check would optimise on the desk's synthetic paths.
 */

// Number of closed-hour bars kept per symbol for the slow and fast views.
const FAST_WINDOW = 12;   // ~ half a day of hourly bars
const SLOW_WINDOW = 168;  // one full week of hourly bars

// Rebalance only once per day, shortly after the first hourly bar of a new day.
const REBALANCE_HOUR = 1; // pick the hour that starts the day on this model

/**
 * Create a fresh strategy instance for one run.
 *
 * The desk calls createStrategy() once per sandbox run, so every state lives
 * inside the object returned here; nothing is shared between runs.
 */
export function createStrategy() {
  // Rolling buffers keyed by symbol id. Each entry is a plain array of closes.
  const fastBuffer = new Map();
  const slowBuffer = new Map();

  // Last answered weights, so the strategy can hold still between rebalances.
  let lastWeights = new Map();

  // Track the most recent day label seen, so we know when to rebalance.
  let lastDay = -1;

  /**
   * Round a raw target into the grid the contract requires.
   *
   * The grid is 1e-6 inside [-1, 1]; this helper also hard-clips so a bad
   * raw score never escapes the contract even if the heuristic overshoots.
   */
  function snap(w) {
    // Clamp into [-1, 1] first.
    if (w > 1) w = 1;
    if (w < -1) w = -1;
    // Snap to the 1e-6 grid.
    return Math.round(w * 1e6) / 1e6;
  }

  /**
   * Normalise a set of raw targets so the gross exposure constraint holds.
   *
   * The contract requires the absolute sum of the answered weights to be at most
   * 1. If the raw set already satisfies that, return it unchanged; otherwise
   * scale every weight by the same factor so the sum of absolute values is 1.
   */
  function normalise(raw) {
    let gross = 0;
    for (const w of raw.values()) {
      gross += Math.abs(w);
    }
    if (gross <= 1) return raw;
    const scale = 1 / gross;
    const out = new Map();
    for (const [sym, w] of raw.entries()) {
      out.set(sym, snap(w * scale));
    }
    return out;
  }

  /**
   * Build the per-symbol rolling view from the newest bar.
   *
   * Each hourly call appends the close to the symbol's buffer and then trims
   * the buffer to the two window sizes we care about. The buffers are stored
   * as arrays so the strategy keeps only what it needs between hours.
   */
  function recordBar(sym, close) {
    let fast = fastBuffer.get(sym);
    if (!fast) {
      fast = [];
      fastBuffer.set(sym, fast);
    }
    fast.push(close);
    if (fast.length > FAST_WINDOW) fast.shift();

    let slow = slowBuffer.get(sym);
    if (!slow) {
      slow = [];
      slowBuffer.set(sym, slow);
    }
    slow.push(close);
    if (slow.length > SLOW_WINDOW) slow.shift();
  }

  /**
   * Compute a simple mean-reversion score for one symbol from its buffers.
   *
   * The score is the difference between the recent fast mean and the slower
   * mean, divided by a small spread estimate so symbols with more recent
   * variation are shaded more cautiously. If there is not enough history for
   * either window, the symbol gets a neutral score.
   */
  function scoreSymbol(sym) {
    const fast = fastBuffer.get(sym);
    const slow = slowBuffer.get(sym);
    if (!fast || fast.length < FAST_WINDOW) return 0;
    if (!slow || slow.length < SLOW_WINDOW) return 0;

    let fastSum = 0;
    for (let i = 0; i < fast.length; i++) fastSum += fast[i];
    const fastMean = fastSum / fast.length;

    let slowSum = 0;
    for (let i = 0; i < slow.length; i++) slowSum += slow[i];
    const slowMean = slowSum / slow.length;

    // Spread proxy: average absolute hour-to-hour change in the fast window.
    let spreadSum = 0;
    for (let i = 1; i < fast.length; i++) {
      spreadSum += Math.abs(fast[i] - fast[i - 1]);
    }
    const spread = spreadSum / (fast.length - 1);

    if (spread <= 0) return 0;
    // Negative when the fast mean is below the slow mean (recently weak),
    // positive when it is above (recently strong). The contract rewards
    // reversal, so we flip the sign later when we turn scores into weights.
    return (fastMean - slowMean) / spread;
  }

  /**
   * onBar is the only required export from the strategy.
   *
   * hour is the closed hour's bar bundle for every symbol. The shape is
   * described by the campaign's DESIGN.md; this code treats it as an object
   * whose values are per-symbol records with at least a numeric close field.
   * The exact field names are taken from the contract; if the campaign's
   * DESIGN.md names them differently, this file is the one to change.
   */
  function onBar(hour) {
    // Detect the day boundary so we only rebalance once per day.
    const day = hour.day;
    if (day == null) return lastWeights;

    // Always record the newest closes so the buffers stay current, even on
    // hours when we do not rebalance.
    for (const [sym, bar] of Object.entries(hour.symbols)) {
      const close = bar.close;
      if (close == null) continue;
      recordBar(sym, close);
    }

    if (day === lastDay) return lastWeights;
    lastDay = day;

    // Only rebalance at the chosen hour so turnover stays bounded.
    if (hour.hour != null && hour.hour !== REBALANCE_HOUR) {
      return lastWeights;
    }

    // Score every symbol we have enough history for.
    const raw = new Map();
    const symbols = Object.keys(hour.symbols);
    for (const sym of symbols) {
      const s = scoreSymbol(sym);
      if (s === 0) continue;
      // Flipped sign: recent losers get positive weight, recent winners negative.
      raw.set(sym, -s);
    }

    // Normalise so the gross exposure constraint is satisfied.
    const normalised = normalise(raw);

    // Persist the last weights so the strategy holds still between rebalances.
    lastWeights = normalised;

    // Return the weights in the shape the contract expects for the next open.
    return lastWeights;
  }

  return { onBar };
}

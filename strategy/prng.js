/**
 * Seeded pseudorandom generator for strategies that want one.
 *
 * The contract says Math.random is not available inside a strategy and that
 * strategy/prng.js is the seeded generator if one is wanted. This file is a
 * minimal implementation of a small, deterministic generator that returns
 * numbers in [0, 1) and accepts a seed so the same inputs always give the same
 * outputs. It is written from scratch for this round and does not copy any
 * third-party implementation.
 *
 * The generator is a simple 32-bit linear congruential generator with a
 * Schrage-style split so the multiplication stays inside 32-bit arithmetic.
 * It is not claimed to be a good generator for any purpose other than
 * deterministic, repeatable numbers inside a sandboxed strategy run.
 */

// Constants for the LCG. These are chosen so the generator is purely
// deterministic and has no external state beyond the seed.
const LCG_A = 1664525;
const LCG_C = 1013904223;
const LCG_M = 4294967296; // 2^32

/**
 * Create a fresh PRNG instance from a single seed number.
 *
 * The seed is taken modulo the modulus so every seed produces a reproducible
 * stream. Two instances seeded the same way always produce the same sequence.
 */
export function createPrng(seed) {
  // Bring the seed into [0, LCG_M) without any floating rounding surprises.
  const state = ((seed % LCG_M) + LCG_M) % LCG_M;

  // The internal state is kept private to this closure.
  let current = state;

  /**
   * Return the next number in [0, 1) and advance the state.
   *
   * The value is normalised to a double in [0, 1) by dividing by the modulus.
   * The state update uses the Schrage trick so the multiplication does not
   * overflow before the modulus is applied: we compute q = floor(m / a) and
   * r = m % a, then carry = a * (current % q) - r * floor(current / q),
   * adjusting by m if the result is negative.
   */
  function next() {
    const q = Math.floor(LCG_M / LCG_A);
    const r = LCG_M % LCG_A;
    const tmp = LCG_A * (current % q) - r * Math.floor(current / q);
    current = tmp >= 0 ? tmp : tmp + LCG_M;
    return current / LCG_M;
  }

  return { next };
}

/**
 * A convenience factory that builds a small per-strategy PRNG from an integer
 * seed and exports a single next() method.
 *
 * This is the shape a strategy is most likely to call: one seeded stream per
 * run, no shared global.
 */
export function createSeededStream(seed) {
  const rng = createPrng(seed);
  return { next: rng.next };
}

# Local note on the first change

This note is a plain-language record for the account's own memory. It is not a claim about
the desk's verdict, and the account is not sending it to the desk as part of the submission.
The desk checks the strategy files in `strategy/` and the notes under `docs/changes/` only as
data; the contract for a change is in the kit's `RULES.txt`.

## What was sent

- `strategy/index.js` — rewritten from scratch for this round as a small weekly
  mean-reversion core with smoothed rank shading. The strategy keeps a fast and a slow
  rolling window of hourly closes per symbol, scores each symbol once a day by how far its
  recent fast mean sits relative to the slow mean divided by a small spread proxy, flips the
  sign so recent losers get positive weight and recent winners get negative weight, then
  normalises so the gross exposure constraint holds. It only rebalances at one chosen hour so
  turnover stays bounded and otherwise holds its previous weights.
- `strategy/prng.js` — a tiny seeded PRNG helper (linear congruential generator with a
  Schrage-style split) for any strategy that wants one, written from scratch for this round.
  It is not used by the first change, but it is included because the contract points
  `strategy/prng.js` as the seeded generator a strategy may want, and the account wanted a
  first submission to carry a helper in that shape.
- `docs/changes/README.md` — a short note convention for this account's change log.

## Why the account sent it

The account's first read of the task was that the head is a plain weekly cross-sectional
reversal rebalanced once a day, with no trade band, and that a first change should stay inside
the contract, have no network or I/O, and try to bound turnover. The account did not try to
tune this change to the desk's synthetic paths; it sent a first workable shape and will leave
any later improvement to a later check.

## What the account expects

The account does not expect anything specific. A change is credited only when the desk's check
accepts it, and the desk's synthetic markets, hidden prior, and hidden key decide. The account
is sending this change as a first attempt, not as a claim that it is already good.

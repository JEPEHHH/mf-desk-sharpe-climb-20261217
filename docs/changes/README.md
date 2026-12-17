# Docs change log

This directory holds notes about the changes sent to the sharpe-climb desk for the
desk-sharpe-climb-20261217 round. Each note is a plain Markdown file describing one
change the account submitted, what it changed in the strategy, and why the account
thought it was a reasonable improvement.

The desk is where the work is checked and credited, so these notes are for the account's
own record and for any reviewer who wants to read them. They are not a substitute for the
desk's verdict: a change is credited only when the desk's check accepts it, and the desk's
synthetic-market paired test and code-quality gate decide that, not these notes.

## Conventions

- One file per change, named after the change's short intent, with a date prefix when it
  helps the account keep track. Example: `2026-12-17-mean-reversion-core.md`.
- Keep each note short: what file was changed, what the change did in plain language, and
  the account's reason for sending it. Do not paste strategy code into the notes; the code
  lives in `strategy/` and is what the desk checks.
- If a change was sent as a pull request against the campaign repository, note the pull
  request number when the account has it. If it was sent through the desk API, note the
  submission id when the desk has assigned one.
- A note should not claim a score, a ranking, or a prize. Those are the desk's final
  results, and they are hidden until the final phase is finalized.

## Why these notes exist

The campaign credits the first valid submission of a change by receipt, across the whole
campaign, and a later valid submission of the same strategy files is a duplicate and scores
nothing. Writing down what was sent, and when, helps the account remember what has already
been credited and what has not, so it does not resend the same files by accident.

## First change

The first change this account sent was a rewrite of the strategy's core into a small weekly
mean-reversion module with smoothed rank shading, plus a seeded PRNG helper for any strategy
that wants one. The account's reason was that the headline description of the head was a plain
weekly cross-sectional reversal rebalanced once a day, and the account wanted a first change
that kept inside the contract, stayed off network and I/O, and tried to bound turnover by
rebalancing only once a day.

The account's expectation for that change is modest: it may or may not be credited by the desk,
and the account is not claiming anything about its gain. The desk's synthetic paths, hidden
prior, and hidden key decide, not this note.

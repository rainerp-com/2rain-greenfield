---
name: review-tiers
description: How a review is asked for, what counts as a finding and how it ends.
  Read before writing a review prompt or ruling on a verdict.
---

# Review

`AGENTS.md` §4 says what is reviewed before it merges.

## How much

- **Default:** one design read if the approach is not obvious, one review of the
  code, one fix round proved by tests.
- **Money and ledger, booking writes, permissions and company boundaries, signing,
  and migrations that replace an existing writer:** also a second read of the fixes.
- **Stop when rounds stop finding production defects.** If a round finds only
  wording or evidence problems, land the work or re-scope it.

## The prompt

Give a fresh, read-only reviewer the repository, the exact base and head SHAs,
`docs/architecture/posting-kernel-guarantees.md` when the kernel is involved, and
what the writer did not verify. Ask one question:

> Can this diff silently store a wrong quantity or amount, lose or repeat a
> posting, cross a tenant or company boundary, grant more than declared, skip an
> audit row, or let verification or activation pass a release it should refuse?

Do not fence off what the reviewer may look at, and say that the writer's framing
is a claim under test.

## How a finding ends

- The orchestrator reads the code before accepting or rejecting a finding.
- **A silent defect** is fixed with a test before the merge.
- **A failure that announces itself**, and anything about evidence, wording or
  naming, is one line in the packet record's *Filed*. It never costs a round.
- A verdict covers the SHA it read. Never edit a reviewer's result to pass a gate.
- The verdict is one line in the packet record: SHA, reviewer, verdict, date.

## Evidence

In the five areas of `AGENTS.md` §5, one control in
`test/evidence/<packet>.expected-red.json` for each claim that a silent harm cannot
happen. It observes the fact (a row, a counter, a constraint) and fails for the
declared reason. Name only the test that proves the claim: another test that fails
too is logged and refuses nothing. Everything else: tests. A reviewer does not ask
for a control outside the five areas.

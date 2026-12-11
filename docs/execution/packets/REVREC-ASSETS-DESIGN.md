# REVREC-ASSETS-DESIGN — one schedule engine that posts over time: deferred revenue, prepaid, fixed assets, CCA

Status: DRAFT (design; design read owed)
CI tier: docs
Design only, no product code, no migration, no tests · Critical paths touched: none · stops: none taken.
Base `origin/packet/TRAIN-3` `c3910fd26`. Note: `docs/design-notes/REVREC-ASSETS.md`. Read alongside
ACCOUNTING-STATUS-1 `8e4da021c`, ACCT-DOC-POSTING-DESIGN `0b4f6f3ff`, RUNNING-CHARGE-1 `5a11a9152`.
GL-CLOSE-FX-DESIGN was not pushed: its seams are named as assumptions (note §8). No "design" skill exists in
`.agents/skills/`; the note follows the design-packet shape of LIST-FILTERS-DESIGN and ACCT-DOC-POSTING-DESIGN.

## Summary
A schedule is a frozen, versioned list of dated amounts that moves money from a holding role to a target role, one
`recognition` entry per due line through the unchanged single writer (`M/0103:21-192`). Amounts are differences of
floored cumulatives, so the last line takes the remainder (ADR-0093 §4 generalised). Deferred revenue (ADR-0093 slice
5), prepaid expense, straight-line and declining-balance depreciation, and milestone/progress release are four users.
CCA is a separate tax book that never posts.

## Claims
1. Recognition is reserved but unused: kind, `recognized_through` and the posting key exist (`M/0071:122,147,152-155`).
2. The writer refuses a civil date for recognition today (`M/0103:57-70`) and allows one entry per transaction (`M/0074:31-55`). SCHED-CORE adds one branch, and every line posts in its own transaction.
3. There is no accumulated-depreciation, depreciation-expense or disposal role (`M/0071:33-71`). Adding them is a one-way door (Q2).
4. Each schedule's total equals its source. Rounding lands in the last line. The posting key, the posting PK and the run claim each stop a line posting twice (note §7).
5. A bill line can already debit `prepaid_expense` or `fixed_asset` (`M/0103:218-224`), but nothing follows. An unearned supplied line refuses issue (`M/0093:307`, `M/0094:269`).
6. Close owns the period lock (GL-CLOSE-FX). It reads `ledger_schedule_due` (note §8).

## Decisions
- One engine. The users are data (roles, method, source binding). Generic code names no first-party vocabulary.
- The cumulative floor rule applies to every method. Lines are frozen at creation. A change is a revision, never an edit.
- Deferral is split at issue in the same issue entry. The schedule is stored as rows, not as a second entry.
- Void refuses while posted lines exist. "Reverse recognition" posts one catch-down line first.
- Disposal takes two resumable transactions: catch-up depreciation, then the disposal entry.
- CCA is memo-only, CAD-only in v1. Rates and first-year factors are dated catalog data.

## Slices (build packets, about one Opus lane-day each; note §12)
1 SCHED-SPREAD-1 (pure, none) · 2 SCHED-CORE-1 (1) · 3 SCHED-RUN-1 (2) · 4 PREPAID-1 (3, after ACCT-DOC S2) ·
5 DEFREV-1 (4, after ACCT-DOC S1) · 6 ASSET-REGISTER-1 (3) · 7 ASSET-DISPOSE-1 (6) · 8 CCA-1 (1, can run beside the
others) · 9 REVREC-EVENTS-1 (5). Packets 2-5, 7 and 9 all enter the kernel, so they run serially. Packet 6 may run beside 4.

## Controls (named for the build; silent-harm only)
C1 per-line rounding · C2 last line not the remainder · C3 double post under a race · C4 post outside the run
digest · C5 recognition into a closed month · C6 deferred split missing · C7 void with posted lines · C8 cross-company
schedule · C9 depreciation past salvage · C10 disposal without catch-up · C11 event appended twice · C12 CCA proceeds
not capped at cost.

## Gates
`scripts/check-records.sh` (docs-only commit). No CI dispatched. Design read owed before any build.

## Owner questions (recommended answer)
- Q1 Month-end runs: a person confirms each run now. Unattended runs wait for the ADR-0080 automation grant.
- Q2 New core roles `accumulated_depreciation`, `depreciation_expense`, `asset_disposal`: add all three.
- Q3 Accumulated depreciation is engine-only: yes. Deferred and prepaid stay open to manual journals and are reconciled.
- Q4 First and last month of depreciation: actual days, as a company default the person can override per asset.
- Q5 Change in estimate: prospective re-spread. A catch-down only when posted exceeds the new total.
- Q6 A multi-quantity bill line: one asset per line in v1.
- Q7 CCA on a non-CAD asset: refused until the accountant enters the CAD cost.
- Q8 Period grid: calendar months now, read through `ledger_period_ends` so GL-CLOSE-FX can swap it.
- Q9 Cost-to-cost percent complete: out of v1.

## Test it yourself
Read note §0 (before/after) and §13. Golden tables A-D in note §2.1, §5, §6 are the oracles the build pins.

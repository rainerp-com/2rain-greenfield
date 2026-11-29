# BILLING-PINS-1 — Billing ruling tests

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46253922055
(PR full: dispatched full on packet head 283d07218d6a5db6a4f37fc07bfe2ab001d267c4, the merge of main 6e8251871; the PR run selects quick for a test-only change.)

- 1 → `Billing ruling 1: discounts leave one net line and no negative lines` and `B13: a percent discount applies after the minimum and the cap (E3)`.
- 2 → `B13: a percentage component rates its base at the named stage (E5)`.
- 3 → `B2: an advance fee bills the opened cycle on agreed coverage, not on elapsed time` and `B2: arrears fees and one-offs in an advance plan stay closed-cycle only`.
- 4 → `B2: keepPaidPeriod keeps an opened cycle whole after an early end, and no cycle opens after it` and `B2: timing refusals (unstated, suspend, prorateAndRefund, advance outside a recurring fee)`.
- 5 → `B2 minimum: a term never shrinks a cycle already opened and billed (ruled 2026-11-28)`.
- 6 → `B2 minimum: the early-return term form charges exactly the term too (slice-a correction)`.
- 7 → `B2 time: a minimum term charges exactly the term, and never shrinks an opened cycle (time analogues of 900 / 1110)`. 8 → `B2 minimum: a fee term still binds on cycles opening between the return and a held agreed end (review finding 1)`.
- 9 → `B2 time: early return, keepPaidPeriod and the overrun over service use (E6)` and `possession past the agreed end bills through the recorded return` in [billing-booking-possession.test.ts](../../../test/integration/billing-booking-possession.test.ts).
- 10 → `B2: advance on service use requires a declared early return`. 11 → `Billing ruling 11: an arrears fee refuses earlyEnd`.
- 12 → `B13 amount: a meter takes an amount discount only per cycle`.
- 13 → `BILLING-G8 A: advance rent and a per-cycle meter on one plan, by review` (56 h + 24 h at return) and `BILLING-G8 B: arrears rent and a billed-period meter rate the window once, at the return` (64 h over eight billed days).
- 14 → `issue numbers each fee note once, in one gap-free series per company (ruling 14)` in [billing-drafts.test.ts](../../../test/postgres/billing-drafts.test.ts). `an issue numbers per company and series, freezes the figures, and a receipt applies` and `a rolled-back issue returns its number: no gap` in [open-items.test.ts](../../../test/postgres/open-items.test.ts).
- 15 → `LINE-TOTALS-s1 binder: a header currency that is not create-only refuses` in [line-totals.test.ts](../../../test/unit/line-totals.test.ts). 16 → `B9: early return bills to the agreed end or the actual end, and absent keeps v3` and `B9: a minimum term in periods holds the service open until it elapses`.
- 17 → `a hand-added line on a billing draft is issued with it and never counts as coverage` in [billing-drafts.test.ts](../../../test/postgres/billing-drafts.test.ts).

**Test it yourself.** Run `node --import tsx --test test/integration/billing-rules.test.ts`. Expect 67 passing tests.

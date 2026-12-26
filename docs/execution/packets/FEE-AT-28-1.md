# FEE-AT-28-1 — a fee charged once, billed with the first bill of the time it belongs to

Status: BUILDING
CI tier: pending full
Branch `packet/FEE-AT-28-1` from `packet/BATCH-277` 13bc904ac. Critical: money. Finding F3 of TASKS-RENTAL.
Trades: equipment hire (delivery), storage and leasing (a set-up fee with the first month), lending out tools.

## What exists and is reused
- A fee is a price rule of its own (`fixed`, `oneOff`, charged at the start), beside the time rules of the same Generate; all of them go onto one invoice, under one lock, all or nothing.
- "Exactly once" is the coverage that exists: the fee has one occurrence (`serviceStart`) for each record and rule. What is on a live draft or an issued invoice is not billed again; a credit leaves it billed; a void releases it.

## What is new: one choice, "With the first bill of the time it belongs to"
- On the rule: `schedule: {kind: "onServiceEnd", orWith: "firstTimeBill"}`, only for fees charged once at the start. Without the word a rule keeps its bytes, digest, reader and bills.
- The time it belongs to: every rule for time, or for an amount that repeats, that the same Generate bills for the same record. For a fee on an order whose lines are billed with it: those of any of its lines. For a fee on a line: those of that line only. Metered use, percentages and other fees do not count.
- When: (1) this press drafts such a charge above 0.00, for whatever reason (price reached, month closed, end, billed ahead): the fee is drafted with it, with the first period; (2) such a charge stands on a draft: with it; (3) the time is over and nothing was drafted: by itself; (4) else it waits, also when the fee's own agreed end has passed while its time goes on.
- A rule made after the first bill was issued: the fee goes with the next bill of the time. No bill is made for the fee alone before the end.

## Doors and functions that change
- `canonical-model/billing.ts`: the word, its refusals, `billedWithTime`, a reader rung. `billing-evidence.ts`: `owed: "withTime"`, the period may end after today.
- `domain/billing/quote.ts`: such a fee is owed from the start of the service. `arrears.ts`: the review is told `withTime` (a period, or wait) and decides nothing else.
- New `postgres-provider/billing-with-time.ts`: the one place that says when, asked by Generate, its preview and the daily run (`billing-generate.ts`) and by the charge so far and "Ready to bill" (`charge-so-far.ts`).
- Customize: one more answer to "When it is billed" in the price rule form; the approver's text; the assistant's draft.
- Migration 0353: `staff_member_closed_part` with `orWith`: closed in the real sign-in. No table, grant, permission, role, account or tax rule.

## Where it meets its neighbours
- RENT-STOPS-1: only through what the time rules bill. When rent ends earlier, the fee follows.
- STAGE-BILLS-1: it bills through Generate, which gives it the fee. Both state `staff_member_closed_part` again and take a reader rung: the join renumbers.

## Questions
None.

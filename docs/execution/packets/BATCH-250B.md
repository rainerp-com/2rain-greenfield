# BATCH-250B — The owner-by-clicking journeys join batch 249, with the review's fixes

Status: STOP (draft; numbers not yet in)
CI tier: pending full
Base `origin/packet/BATCH-249` `12dfe062d`; merges `origin/packet/OWNER-JOURNEYS-5` `9b4b1e110` (with -3, -4) in one commit. No migration, no permission or grant, no Critical file edited, no workflow dispatched.

**Start.** Exists: the click journeys (`test/postgres/owner-clicks-*.test.ts`, deployed `staff-main.ts` processes), the change title (`change-title.ts`), the self-changing request list (`surface-client.ts`), Decisions titles (`staff-identity.ts`), the stock pages ("Stock by item", "Inventory value") and the company's reports ("Trial balance", `record-inquiries.ts`). Missing: the review's R2-R10 and the owed OJ-4 items. Slice: fixes only, each with a test; on-screen books and stock in both journeys. Follow-ups listed under Gaps.

## Claims (word for word)

1. **Purchase** (`owner-clicks-purchase`): TBD
2. **Sale** (`owner-clicks-sale`): TBD

## Review findings -> what changed

- R1: both claims and both test headers name three hosting steps with the clause; default and operations page unchanged.
- R2: TBD
- R3: TBD
- R4/F4: TBD
- R5: TBD
- R6: P1 TBD; W2 TBD; C1 TBD; fast pick TBD; shards TBD.
- R7: TBD. R8: TBD. R9: TBD. R10: TBD.

## Gates

TBD

## Controls (`BATCH-250B.expected-red.json`, re-pointed OJ-4/OJ-5 entries)

TBD

## Test it yourself

TBD

## Decisions

TBD

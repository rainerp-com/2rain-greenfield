# SERVICE-DIST-GAPS-DESIGN — handyman, distribution and logistics built entirely in Customize: 19 rows, about 15 new generic blocks, designed and amended

Status: AMENDED (design read applied)
CI tier: none (docs only)
Design only, no product code · no Critical path touched · no migration · stops: none. Base `origin/main` `aae9fe1a`.
Design note: [`docs/design-notes/SERVICE-DIST-GAPS.md`](../../design-notes/SERVICE-DIST-GAPS.md). Sources: the
HANDYMAN, DIST and LOGISTICS audit docs and discovery tests on `packet/HANDYMAN-AUDIT-1`, `packet/DIST-AUDIT-1`,
`packet/LOGISTICS-AUDIT-1`; `FAB-PROJECT-GAPS.md` on `packet/FAB-GAPS-2`.

## Claims

1. The excluded set (FAB-GAPS-3, ROLLUPS-S1, TIMELINE-VIEW-S1, CROSS-RECORD-RULES-S1, SHIFTS-S1, X5-DOCGEN-2,
   BILLING-RULES-S1, LINKED-STEP-MOVE-S1, LIST-SEARCH-1, X14) is referenced, not redesigned (note §0, §3).
2. The remaining cross-business gaps are 19 rows S1-S19, about 15 new blocks (note §3): S15, S18 and S7 are references to
   X15 slice 3, X16 and X39; S19 is a defect. Each block states serves, kind, tier, migration, size, dependencies
   merged on main, form, drafter and assistant (A20), and its flips; S9 and S12a owe their own design.
3. Order-to-contract is S8 + S6 + S10, not its own block; parts from the van with approval and the warehouse transfer
   are one block (S12); maintenance plans, agreement end, due-at-odometer and reorder are one block (S17).
4. Corrections grounded in code (note §1): the built-in sale order's Confirm already refuses credit hold and limit
   (`receivables-capability-executor.ts:103-123`), so dist S05 is re-pointed; the one-rule-per-booking limit is the
   schema (`booking-binding-schema.ts:18-31`); PORTAL-KIOSK's create form excludes anonymous intake (its door D3).
5. One slice plan (note §6) ordered by target businesses unblocked; only S4, S13c, S3a, S14 and S19 truly start at
   once (wave 1, orchestrator ruling 2026-12-11); every other row names its serial neighbour or external gate.
6. Design read `reviews/SERVICE-DIST-GAPS-DESIGN-design-read.md` (BUILD WITH AMENDMENTS): A1-A21 applied (note §7).

## Slice table (amended; note §6 is authoritative)

| # | Slice | Size | Critical | Mig. | Runs |
| --- | --- | --- | --- | --- | --- |
| 1-5 | S4, S13c, S3a, S14, S19 (wave 1) | S | S13c, S3a, S19 yes | 0 | parallel, built one at a time |
| 6 | S3b "mine" through a link | M | yes (isolation) | 0 | after S3a |
| 7-8 | S16 condition value; S2 match rules | M; M-L | no / yes (bookings) | 0; 1 | serial |
| 9-15 | S12b, S8a-d, S6a-c, S10, S13a, S11 | M-L | yes except S11 | 0-1 | serial, after section rewrites |
| 16-19 | S1, S5, S17, S13b | L | S5 no | 0-1 | externally gated |
| — | S12a REDESIGN; S9 own note; S15/S18/S7 references | — | — | — | — |

## Gates

- `scripts/check-records.sh` (docs-only commit). No CI dispatch (docs only). No PR opened (scheduled task rule).

## Decisions

- Blocks extend existing members where one exists (eligibility, list view, line stock, docgen, derived value, rate
  binding, portal form); new members only where none exists (route, limit rule, recurrence, customer message, card
  collection, stock tracking).
- S5 stands as the generic block over ROUTES-1 (A10); it never moves a booking hold and needs one atomic writer.
- S6 values are frozen at a named move with the matched rate's ID and revision (G15's rule).
- Distributor-only blocks wait for the owner to lift R2 (`current-plan.md:6`); the design is complete for them.
- A design read is owed before every Critical slice outside wave 1 (S1, S2, S3b, S6, S8, S10, S12b, S13a/b, S17).

## Filed

- Logistics L52 throws `CANON_DATE_TIME_CONSUMER_UNSUPPORTED` instead of a refusal (audit note); owed to ROLLUPS windows.
- PR #155 (G4-S1/S2) is 11 days old against the two-day rule; S8 starts by re-cutting it from main.

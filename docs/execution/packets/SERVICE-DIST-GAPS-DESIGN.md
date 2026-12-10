# SERVICE-DIST-GAPS-DESIGN — handyman, distribution and logistics built entirely in Customize: 19 generic blocks, designed

Status: DRAFT (design; needs a design read)
CI tier: none (docs only)
Design only, no product code · no Critical path touched · no migration · stops: none. Base `origin/main` `aae9fe1a`.
Design note: [`docs/design-notes/SERVICE-DIST-GAPS.md`](../../design-notes/SERVICE-DIST-GAPS.md). Sources: the
HANDYMAN, DIST and LOGISTICS audit docs and discovery tests on `packet/HANDYMAN-AUDIT-1`, `packet/DIST-AUDIT-1`,
`packet/LOGISTICS-AUDIT-1`; `FAB-PROJECT-GAPS.md` on `packet/FAB-GAPS-2`.

## Claims

1. The excluded set (FAB-GAPS-3, ROLLUPS-S1, TIMELINE-VIEW-S1, CROSS-RECORD-RULES-S1, SHIFTS-S1, X5-DOCGEN-2,
   BILLING-RULES-S1, LINKED-STEP-MOVE-S1, LIST-SEARCH-1, X14) is referenced, not redesigned (note §0, §3).
2. The remaining cross-business gaps merge into 19 blocks S1-S19 (note §2); each states businesses served, patch kind,
   compiler/runtime/SQL change, Critical tier, migration, size, dependencies, form + drafter, and the steps it flips.
3. Order-to-contract is S8 + S6 + S10, not its own block; parts from the van with approval and the warehouse transfer
   are one block (S12); maintenance plans, agreement end, due-at-odometer and reorder are one block (S17).
4. Corrections grounded in code (note §1): the built-in sale order's Confirm already refuses credit hold and limit
   (`receivables-capability-executor.ts:103-123`), so dist S05 is re-pointed; the one-rule-per-booking limit is the
   schema (`booking-binding-schema.ts:18-31`); PORTAL-KIOSK's create form excludes anonymous intake (its door D3).
5. One slice plan (note §5) ordered by target businesses unblocked and first hit, each row marked parallel or serial.

## Slice table

| # | Slice | Size | Critical | Runs |
| --- | --- | --- | --- | --- |
| 1 | S3 "mine" without a column / through one link | S-M | yes (isolation) | parallel |
| 2 | S2 match rules: several, any-of, at least | M | yes (bookings) | parallel |
| 3 | S4 time-of-day field | S | pathspec | serial before S8 |
| 4 | S16 condition values | M | no | serial before S6 |
| 5 | S12 line stock beside approval + put-in | M | yes (stock) | serial with FAB-GAPS-3 F5 |
| 6 | S15 card payment member | M-L | yes (money) | parallel |
| 7 | S13 raise any record | L | yes (money) | after X5-DOCGEN-2 |
| 8 | S8 side fields + links on built-ins | L | yes (storage) | after S4 |
| 9 | S6 price lookup + usage billing | L | yes (money) | after S16 |
| 10 | S10 limit rules (credit, remaining) | M-L | yes (money) | after S8 |
| 11 | S1 public request form | L | yes (permissions) | after PORTAL-KIOSK P4 |
| 12 | S5 day route | L | no | parallel |
| 13 | S17 repeat and due | L | yes | after X42 S5, S13 |
| 14 | S18 customer messages | L | yes (consent) | after X16, S17 |
| 15-19 | S19, S14, S11, S7, S9 (distributor; R2) | S-L | mixed | after owner Q1 |

## Gates

- `scripts/check-records.sh` (docs-only commit). No CI dispatch (docs only). No PR opened (scheduled task rule).

## Decisions

- Blocks extend existing members where one exists (eligibility, list view, line stock, docgen, derived value, rate
  binding, portal form); new members only where none exists (route, limit rule, recurrence, customer message, card
  collection, stock tracking).
- S5 never moves a booking hold; it writes sequence and ETA only (not Critical).
- S6 values are frozen at a named move with the matched rate's ID and revision (G15's rule).
- Distributor-only blocks wait for the owner to lift R2 (`current-plan.md:6`); the design is complete for them.
- A design read is owed before every Critical slice (S1, S2, S3, S6, S8-S10, S12, S13, S15, S17-S19).

## Filed

- Logistics L52 throws `CANON_DATE_TIME_CONSUMER_UNSUPPORTED` instead of a refusal (audit note); owed to ROLLUPS windows.
- PR #155 (G4-S1/S2) is 11 days old against the two-day rule; S8 starts by re-cutting it from main.

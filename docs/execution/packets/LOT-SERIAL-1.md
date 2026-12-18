# LOT-SERIAL-1 — One tracking number in stock identity (lots and serials), enforced by the posting kernel

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Branch `packet/LOT-SERIAL-1` from `origin/claude/batch-241` at `fc2b52794`; merged `packet/INVENTORY-FOR-CUSTOM-APPS-1` (c4b2423f2) then `packet/STOCK-DIMENSIONS-1` (30fefa8d1).
MERGE HOLD: owner decision on ADR-0016 v2 pending
Critical: `inventory-posting-service.ts` (kernel). No migration, no permission or grant, no `stock-serializer.ts` edit. ADR-0016 amendment v2 is **Proposed (awaiting owner)**.

## Today, missing, slice (≤20 lines)
- **Exists.** Stock identity v1 = (company, item, place) (`contracts.ts` `stockDimensionSet`); every movement stamped `v1`; the negative check projects per identity in-transaction (`enforceNegativeStock`); the item row is read `FOR NO KEY UPDATE` by every posting (`assertPostingMasters`). No lot or serial anywhere.
- **Missing.** A tracking member, an item tracking mode, kernel refusals of a wrong, missing or duplicated number, and capture on documents.
- **Slice built (memo option A).** Contract `stockDimensionSet.v2` = v1 + `trackingNumber`, unspecified member resolved from the v1 stamp ("Not tracked", never stored). Movement field `tracking_number` and enum `v2`; item field **Tracking** (Not tracked / By batch / By unit); stock document line field **Tracking number**. The compiler admits the v1 shape or the v2 shape, never a mix, so every recorded release still compiles; one new app release appended (additive, no re-baseline).
- **Kernel.** Under the item row lock: a number on an untracked item, a missing number on a tracked item, and a unit line moving other than one refuse. The negative projection runs per tracking number and always refuses a negative tracked balance (wrong lot, serial shipped twice). A unit number on hand twice anywhere in the company refuses (`enforceTrackedUnits`). Command numbers must equal the reviewed line's. Every verifier compares the new column.
- **Capture.** Built-in stock documents (adjustment, transfer) carry the line's number into the kernel. Generic: no industry word in runtime code.
- **Follow-ups (each waits on the owner's yes).** Re-baseline operation "assign tracking numbers" to Not-tracked stock; capture on goods receipts, shipments, owner-built stock documents (`declareLineStock`), counts and reservations — these refuse a tracked item today (fail-closed, `INVENTORY_TRACKING_NUMBER_REQUIRED`); Customize form + AI drafter entry for line tracking; lot trace report; tracking-mode immutability once moved; expiry. A customer's unit serial is an ordinary unique field on an owner-built record (memo), already possible in Customize.

## Claims and proof
| Claim | Proof |
|---|---|
| Untracked stock posts and reads as before (v1, no number) | `test/postgres/stock-tracking.test.ts` test 1 |
| Missing / unwanted / malformed number refused, nothing written | same |
| Lot not at the place, or more than the lot holds, refused with the item's total sufficient | same |
| Serial received twice (same or other place), shipped twice, or 2 under one number refused | same |
| Two sessions shipping one serial, or receiving it at two places, commit exactly one (3 rounds) | test 2 |
| Builder checkbox and Customize form draft the identical entered-units member (merge-lane step 5) | `test/unit/stock-dimensions.test.ts` |

## Controls (test/evidence/LOT-SERIAL-1.expected-red.json, run red)
`tracked-item-without-number`, `untracked-item-with-number`, `negative-check-ignores-tracking`, `serial-received-twice`, `serial-line-moves-more-than-one`, `tracked-movement-stamped-v1`. Result in Gates.

## Gates (lane)
- Typecheck clean. ESLint and Prettier clean on touched files. `regen-shared --check` current (suite membership is the file tag).
- Compiler `g2-module-conformance` 83/83 (new case: v2 adds exactly one member). `check:app-release` green.
- Unit: see Gates detail below. PostgreSQL: see below.
- Expected-red: see below.

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/stock-tracking.test.ts` (two tests, about 4 minutes).
2. In the app: open an item, set **Tracking** to *By batch*. Make a stock document (adjustment) adding 10 to the warehouse with **Tracking number** `L-17` on the line; Post. Make another taking 1 of `L-99`: Post refuses ("projects stock below zero"). Leave the number empty: Post refuses ("every movement names its tracking number").
3. Set another item to *By unit*; add 1 of `S-001`; adding `S-001` again, here or at another place, refuses; taking it out twice refuses.

## Snapshots for the orchestrator
No migration. The movement, item and stock-line tables gain one nullable column each through the compiled release, so `db/schema.snapshot.json` is unchanged and `fresh-tenant-full-replay-schema.snapshot.json` likely changes: regenerate in CI (evidence workflow, snapshots mode). Not run in lane.

## Decisions (one line each)
- v2 is stamped only on movements that carry a number; untracked items keep posting v1, so a database's door closes at its first tracked movement, as the memo says.
- The advisory lock stays per (company, item, place); cross-place serial uniqueness rides the existing item row lock.
- `posted_stock_balance` stays the per-(company, item, place) sum; per-number balances read from the ledger.
- The tracked negative check ignores the company's negative-stock dial (a lot or serial can never go below zero).
- Tracking fields are not searchable: a searchable field added to an existing table referenced a generated column the additive path did not create (noted, not fixed: materializer is not this topic).
- Merge-lane conflicts resolved to STOCK-DIMENSIONS' side (one `enteredUnits` member with the needs-unit refine and named sentence); rung 127 renumbered to 129 by `regen-shared`.
- Re-pinned composed digests (inventory-definition X9 root, booking chain fixtures): the authored app gained the tracking fields.

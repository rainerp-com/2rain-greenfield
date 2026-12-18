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

## Controls (test/evidence/LOT-SERIAL-1.expected-red.json, run red 5/5)
`tracked-item-without-number`, `untracked-item-with-number`, `negative-check-ignores-tracking` (wrong lot), `serial-received-twice`, `tracked-movement-stamped-v1`: each `MUTATION_RED … 1 killed`, restored. A unit-quantity control was dropped: the on-hand-once bound refuses the same harm, so it is not a sole guard. Inherited manifests re-run (merge-lane step 7): INVENTORY-FOR-CUSTOM-APPS-1 9/9 and STOCK-DIMENSIONS-1 1/1.

## Gates (lane)
- Typecheck clean (5120 MB). ESLint and Prettier clean on touched files. `regen-shared --check` current. `check:app-release` green.
- Compiler `g2-module-conformance` 83/83 (new: v2 adds exactly one member; v1 and v2 shapes both compile).
- Unit `test:unit:core` list: 2464/2491 first run; the 27 were 25 shallow-clone `git show` failures and 2 composed digests (refreshed). After fetching the history: customization, customization-board, calculated-display 98/98; date-time-field, line-logical-field, logical-field, booking-slot-ui 86/86. `stock-dimensions` 6/6.
- PostgreSQL: `stock-tracking` 2/2 (new), `inventory-posting` 19/19, `inventory-documents` 10/10, `inventory-reconciliation` 26/26, `inventory-stock-counts` 12/12, `inventory-dimension-set-replay` 1/1, `stock-dimensions-selling-unit` 1/1, `entered-units-receipt` 2/2.
- Architecture (34 files; `dependency-boundaries` timed out in lane, not run): 344/352. Mine fixed (first-party names, GUARD-WIDEN 12/12). **Inherited from the merged branches, red on the merge base too, not fixed:** press law PRESS006 (`apply/entered-units.ts` names `item_list`) and shard `postgres-42` at 746 s over 480 s (`entered-units-receipt` 300 s; a new shard needs `ci.yml`, outside this topic). Environment only: three lock tests (run as root), preflight digests (red on base), tenant-completeness (`docker run`).
- Not run: `fulfillment`, `module-storage-transition`, `inventory-onhand`, `inventory-backdate-policy`, `inventory-backup-restore`, browser suites; `check-records.sh` (shallow clone).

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
- Reconciliation classifies the movement tracking column as a declared limit (the kernel compares it with the stock line; that arm does not yet).
- Re-pinned composed digests (inventory-definition X9 root, booking chain fixtures): the authored app gained the tracking fields.

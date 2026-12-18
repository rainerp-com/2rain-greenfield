# STOCK-DIMENSIONS — owner decision: how lots and serials enter stock

Design read, 2026-12-18. Read-only on `origin/main`, `origin/packet/STOCK-DIMENSIONS-1` (30fefa8d1) and `origin/packet/INVENTORY-FOR-CUSTOM-APPS-1` (c4b2423f2). Nothing was run.

## What "stock identity" is today
- Stock is counted per **(company, item, place)**. That triple is "stock identity", version `v1` (ADR-0016). "40 gloves in Warehouse A for Company 1" is one identity; nothing finer exists.
- Every stock movement is stamped `v1` and can never be edited or deleted. The stamp is how a later, finer identity stays honest about older stock.
- Four things run on that triple today: the lock that stops two postings colliding (`stock-serializer.ts`), the posted-stock row (ADR-0057), the "would this go negative?" check, and reservations ("free = on hand less held"). Count lines are per item at one place.
- `v1` is fixed in about ten places (the posting service refuses anything else; the compiler admits only `v1`). There is no lot or serial anywhere.
- Cost today is a moving average (I did not confirm the exact pool key in the live SQL). A FIFO engine with an unused "tracking" slot exists in `packages/domain/src/inventory/costing/engine.ts`; I found nothing that calls it from posting.
- ADR-0016 already ruled how a new member arrives: a `v2` set, old stock shown under a real "unspecified" value, a named operation that assigns existing stock to real values by adding movements (never editing), and a block on features that need the new member. It also says **a member can never be removed**.

## The options
**A. One "tracking number" member in the key (lot and serial are the same member).** `v2` = (company, item, place, tracking number). Each item says: not tracked, tracked by batch (a lot of 500), or tracked by unit (a serial, at most 1 on hand). The owner names it Lot, Serial, Batch or Heat number in Customize.
- Makes possible: "issue from the wrong lot" and "serial shipped twice" are refused by the existing per-identity negative-stock check, which tracked items must apply whatever the company's negative-stock setting is (today it is a setting: refuse, flag or allow); "at most 1 on hand" for a serial is one new rule; stock, counts and recalls per lot; expiry later as a field on the tracking number. One generic block for every business and every owner-built record.
- Costs now: a Critical packet (L): the serializer lock, the posted-stock row, the negative check, reservations, counts, about ten `v1` pins, a migration, an ADR-0016 amendment, and the "assign tracking numbers" operation. A serial-tracked item gets one stock row per unit, kept even at zero: heavier, workable. Whether the lock stays per (company, item, place) or goes finer is for LOT-SERIAL-1 to settle.
- Locks in forever: the tracking member stays in the key, and every `v2` movement keeps its stamp.

**B. Key unchanged; lots and serials kept in a side list beside each movement, with a reconciliation check.** A receipt of 500 posts as today and a side row says "500 are lot L-17".
- Makes possible: capture and trace reports quickly, with no kernel change.
- Costs now: small. Costs later: two sources of truth. The kernel cannot refuse a wrong lot, so a second set of locks and a "side list equals stock" repair job must be built. It also overturns ADR-0016, which already ruled these are key members.
- Locks in: nothing in the ledger, but history captured this way never gains kernel-proven lot balances.

**C. Lot in the key; serial as a separate unit record.** `v2` = (company, item, place, lot). Each serialized unit is its own record with a status.
- Makes possible: lots as in A; rich unit history (warranty, repairs) on the unit record.
- Costs now: all of A's kernel work, plus a unit register that must agree with stock quantity ("3 in stock" must equal "3 unit records marked in stock"). That brings back B's two-truths problem for serials only.
- Locks in: a lot-only member. If serials later need kernel enforcement, that is a third version.

## Effects, side by side
| | A one tracking member | B side list | C lot in key, serial as record |
|---|---|---|---|
| Costing | Stays moving average per item by default. Per-lot or per-unit actual cost becomes a later per-item choice, not forced | Unchanged; per-lot cost never provable | As A for lots; unit cost on the record |
| Existing demos and data | No movement is edited, no reseed. `v2` arrives in a release; a demo stays on `v1` until tracking is switched on there, and its old rows then read as "Not tracked" | Untouched | Untouched |
| Counts | Count lines gain the tracking number; untracked stock counts as "Not tracked" | Count by item, then a second lot tally to reconcile | Lots as A; serials by ticking unit records |
| Reservations | Hold by item as today (free = sum over tracking numbers), choose the lot at Take or ship; a lot-specific hold is a later option | Unchanged; cannot hold a lot | As A for lots |

## Recommendation: A
- A is what ADR-0016 was written to allow, and it is the only option where the kernel's own per-identity check delivers both required refusals (wrong lot, serial shipped twice).
- One member is the smallest permanent addition. Two separate members (lot and serial) double what is locked in. C's lot-only member leaves serials unenforced.
- It is generic. No "lot" or "serial" word enters runtime code, matching the rule in SMALLEST-CAPABILITY-SET and the single tracking slot already in the costing engine.
- Now is the cheapest moment. The door closes per database, at its first `v2` movement. That includes the two demos, since we may not reseed them, so tracking should be switched on there only after the design is reviewed. Before any `v2` movement exists, a wrong design costs a rewrite, not a ledger.
- Not stock at all: a customer's appliance on a repair job is the customer's property. Its serial is an ordinary unique field on an owner-built Unit record, under every option.
- Process owed if yes: LOT-SERIAL-1 design note, an ADR-0016 amendment, one design read and a Critical review before merge.

## The question for the owner (yes or no)
**"Add one permanent 'tracking number' part to stock identity (company, item, place, tracking number), used for both lots and serials, with all earlier stock shown as 'Not tracked' until someone assigns numbers, accepting that this part can never be removed from any database (a demo included) once it has posted its first tracked movement?"**
- Yes: build option A (LOT-SERIAL-1, Critical, size L).
- No: build option B (capture and reports only; the system will not refuse a wrong lot or a serial shipped twice).

## Safe to build before the answer
- The merge lane below (selling unit); it touches no stock key.
- ENTERED-UNITS-ACTIVATION-1: the first activation that creates the Unit conversion list fails today, for receipts and shipments alike.
- A Customize "Tracking number" record (number unique per item, optional expiry) and the customer-appliance Unit record. Both are needed under A, B and C.
- The ADR-0016 test on fixtures only: add a member, replay history, get identical balances.
- The LOT-SERIAL-1 design note itself.
- Not before the answer: any edit to `inventory-posting-service.ts`, `stock-serializer.ts`, the `v1` enum or compiler pin, or any stock migration.

## Overlap: selling unit (STOCK-DIMENSIONS-1) vs INVENTORY-FOR-CUSTOM-APPS-1
**Verdict: one converter, one feature written twice, plus complementary halves.**
- **Why the diffs look alike.** STOCK-DIMENSIONS merged INVENTORY's first round at `0419e8f4a`. About 25 files appear in both diffs against main only for that reason. After that point INVENTORY added 5 commits (review fixes and their record) (19 files) and STOCK-DIMENSIONS 3 commits (15 files).
- **Files both changed after the fork (4):** `packages/canonical-model/src/quantity-entry.ts`, `packages/customization/src/apply/entered-units.ts`, `packages/customization/src/apply/line-stock.ts`, `packages/customization/src/line-stock.ts`. A trial merge (not committed) conflicts in the last two; the first two merge cleanly.
- **Not duplicated.** The conversion engine (`exact-unit-quantity.ts`, `quantity-mutation.ts`) exists once, in INVENTORY; STOCK-DIMENSIONS only calls it.
- **Duplicated.** Both branches added the same member, `declareLineStock.enteredUnits {quantity, unit}`, and the same apply step that calls `declareEnteredUnits` on the host line. INVENTORY added it in its review round (d9079407f), after STOCK-DIMENSIONS had forked.
- **Only in INVENTORY.** Price and cleared-line fixes, the finer value check, the stricter "lists as created" check, the Builder checkbox and Builder drafter (`linked-document-draft.ts`), and receipts-only `stockConsumer`. Its record says a posted slip of a shipment in cases was not verified.
- **Only in STOCK-DIMENSIONS.** The compile rule `lineStockConsumer` and its control (INVENTORY's tip has no rule on `lineStock` bindings in `quantity-entry.ts`), the Customize form and AI drafter choices (`lineStockTargets`, `draftLineStock`), `companyAccessIndex` on the Unit conversion type, the "needs unit" schema check, and the PostgreSQL proof through a confirmed slip (2 CS becomes 8 EA and stock drops by 8).
- **Base.** INVENTORY's tip `c4b2423f2`: it owns the converter and carries the review fixes. STOCK-DIMENSIONS' selling half becomes a thin layer on top.
- **What a merge lane must do.**
  1. Merge INVENTORY's tip into STOCK-DIMENSIONS and resolve the two conflicts to one member and one apply step (keep the "needs unit" check and the named sentence).
  2. Keep both compile rules (receipts-only `stockConsumer` and `lineStockConsumer`). INVENTORY's taking-line half should not reach main without `lineStockConsumer`: without it a binding could take 2 cases as 2 each.
  3. Confirm `companyAccessIndex` passes INVENTORY's stricter list check, then run `regen-shared`.
  4. Bring `stock-dimensions-fixture.ts` in line with the changed `entered-units-fixture.ts`.
  5. Prove the Builder checkbox and the Customize form draft the identical member.
  6. Keep the `package.json` test lists in producer order and renumber rung 127 (INVENTORY's own record says it collides with UNIVERSAL-CALCULATIONS-1; I did not check).
  7. Re-run both expected-red manifests (10 and 1) and both PostgreSQL files.
  8. Re-title the STOCK-DIMENSIONS-1 record as selling unit only; lot and serial move to LOT-SERIAL-1.

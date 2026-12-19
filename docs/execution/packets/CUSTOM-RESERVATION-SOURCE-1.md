# CUSTOM-RESERVATION-SOURCE-1 — Any owner-built document with item, quantity and location lines can hold stock at the step its owner chooses

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
Branch `packet/CUSTOM-RESERVATION-SOURCE-1` from `claude/batch-240` `3071170a5`; its review fixes (rounds 1–2) are finished on `packet/APPROVAL-COMPOSES-1`, which carries both packets (orchestrator instruction, 2026-12-18). No migration, permission or grant.
**Critical path touched: `packages/postgres-provider/src/inventory-posting-service.ts`** (the posting kernel): relief planned under its stock locks, the relief credited in its live-reservation check, applied after the slip's stock transition, read back column for column; this round adds only a put-back branch beside the relief plan and two read-back tolerances (below). CI tier: pending full.
## Before (what existed, what was missing, the slice)
- Exists: "Lines take stock" (`declareLineStock` → `lineStock/v1`) makes a company-owned record with Item/quantity/Location lines take stock through slips; reservations were supplied rows tied to a sales order line.
- Slice: an optional `hold` on the same change and binding; `line-stock-hold.ts` writes the supplied reservation row and its coverage row; `reservation_order_line` optional, `held_for_record`/`held_for_line` added.
- Follow-ups (not built): change a binding's hold moves (or any setting) after declaration; a hold step for supplied sales orders; a database check for exactly one of order line / held-for line; releasing on archive (archive is refused while held); `held_for_*` read-only on the supplied reservation forms; the supplied reservation list's raw IDs; first-party reservation without an order line; a notice on a slip discarded by hand.

## Claims (as now built)
1. Nothing is held unless the owner ticks a move; a move back to the start never holds. Round 4 (rule A, owner-delegated): only the ticked moves hold or release.
2. A hold move holds every open stocked line (quantity less taken and already held), `Active`, with coverage, in the record's company; refuses and holds nothing when short.
3. A hold lasts until its slip is posted: the kernel relieves it by what the slip posts, in the posting transaction; the rest is held again on a new row; a waiting, discarded or stale slip leaves it held.
4. Every declared release move releases the record's holds once, each with a transition row; every move into a step no move leaves must be declared one (rule B(iii)); a Reopen holds again only when declared a hold move (round 4; the shape-derived release states and moves that hold again are deleted).
5. A release racing a partial slip posting leaves no hold behind (the posting locks the record's row).
6. A confirmed put-back of a record still in a holding step is held for it again in the posting transaction; Put back says so first.
7. Another company's stock or hold is never touched; the first-party Reserve and Release refuse a hold row.

## Review round 2 (8dc83c4b6) item -> what changed
- D1 Cancel racing a partial posting: `planLineStockHoldRelief` locks the holding record `FOR UPDATE` after the kernel's identity locks and the slip row, before reading holds (a hold move's order: identity locks, then record). PostgreSQL "a release move racing a partial slip posting" forces the order (posting parked on a SHARE lock of the stock balance after planning; Close queued; posting commits first): no Active row left. Control `hold-relief-record-lock`.
- D2 put-back unheld: option (a), ruling (b). `planLineStockPutBackHold`/`applyPutBackHold`: the return's posting locks the record, and if it is in a `holdingStates` step holds min(returned, still needed, free) per line and place, with creation row and kernel read-back. Put back result: "When <slip> is put back, the parts that come back are held for this record again" (round 3 adds "while it still needs them"). PostgreSQL in `approval-composes` case 3. Control `hold-put-back-held-again`.
- L3 Cancel with a Reopen: `lineStockReleaseStates` (canonical) replaces "no way out": a state is a release state when no move out of it reaches a state farther from the start or one that can never come back to it. Same derivation at apply, mint, compile and `lineStockTargets` (`ends`). Unit "ruling (a)". Reopen re-holds (`reholdMoves`, minted and compile-exact) and refuses plainly when short: PostgreSQL "a Reopen out of Cancelled". Controls `approval-composes-cancel-with-reopen-releases`, `hold-reopen-holds-again`.
- L4 discard by hand: not changed. The slip's Discard is a generic lifecycle move whose result has no notice slot; the hold stays (asserted). Listed above.
- L5 place under a hold: the test now asserts the real refusal, `MODULE_FIELD_UNSUPPORTED: operation input contains a field outside its writable set` (a link is not a writable field; the protection is the link-set registry, not this packet).
- L6 Active vs Partially consumed: kept apart on purpose; no path moves a hold to Partially consumed (a shipment selects reservations by order line; a hold has none), so `liveHolds` reading both strands nothing.
- Kernel controls: `hold-relief-credit` (no credit: the slip taking its own held 10 is refused) and `hold-relief-applied` (relief skipped: hold Active after its slip).
- Record items: verifier registration for reservation and reservation-balance is `[verifyShipmentPosting, verifyLineStockHoldRelief]`; main's posting-kernel admission map must admit that writer and verifier at integration. `record-state-writers` gained admission kind `namesChoice` (a state writer with no machine), a new exemption class. A later lifecycle change that moves the release or holding states fails compile with `lineStock.hold`; the change is refused at review and the live release keeps working; the owner cannot redeclare a binding today (follow-up above; pre-tenant: re-baseline). Cancel while a slip waits with no take steps: existing "Lines take stock" behaviour, closed only when take steps exist.

## Review round 3 (b9b975c6d), carried on `packet/APPROVAL-COMPOSES-1`
- Release states no longer measure distance from the start (item 2, ruling 2): a move leads on when the record can never come back from its target, or when every way from the start to its target passes through the state. Cancel releases wherever it is pressed from and wherever a Reopen lands; the Requested -> Under review case still keeps the hold. Moves that hold again now also pass the approval gate (item 1) and include an approved move from a holding step into a holding step (ruling 3); `hold.waitingStates` scopes the decline release. Put-back wording: "…held for this record again while it still needs them." Details, controls and gates: the APPROVAL-COMPOSES-1 record.
- PostgreSQL `line-stock-hold` 8/8 and `line-stock-hold-window` 11/11 rerun green at the code head; `hold-put-back-held-again` rerun red as declared.

## Review round 4 (APPROVAL-COMPOSES-1 change of approach), carried on `packet/APPROVAL-COMPOSES-1`
- Holds and releases are declared, not derived (rules A-C in that record). This packet's worlds now declare their releases (Cancel, Invoice, Reopen; Ship, Back to quote; Close, Back to draft, Cancel) and the kit's Reopen as a hold move; its refusal when short is the plain sentence of any hold move. `hold-released-on-cancel` and `hold-reopen-holds-again` re-pointed at the declared-move lines of `roleOf`; `record-state-writers` counts one more reason-only UPDATE (rule C).

## Decisions
- Round 4 supersedes the shape-derived release states (round 3 decision): the owner declares every release; the change card lists them by name.
- Put-back re-hold is capped by what is free (never over-reserves when negative stock was allowed).
- The relief's record lock can deadlock (loud, one side rolls back) only with a Take that discards that same stale slip while it is being posted.

## Controls (`test/evidence/CUSTOM-RESERVATION-SOURCE-1.expected-red.json`, all run red)
Earlier: `hold-never-over-free`, `hold-released-on-cancel`, `hold-release-own-record-once`, `hold-company-stock-only`, `hold-kept-until-posted`, `hold-identity-locks`, `hold-release-once`, `hold-release-company`. New: `hold-relief-record-lock`, `hold-relief-credit`, `hold-relief-applied`, `hold-put-back-held-again`, `hold-reopen-holds-again`.

## Gates
One combined lane, one tip; counts and the record-claim are in `docs/execution/packets/APPROVAL-COMPOSES-1.md`. PostgreSQL `line-stock-hold` 8/8, `line-stock-hold-window` 11/11 (10 cases), `line-stock` 14/14; this manifest's 13 entries all red as declared and restored (official runner). The earlier claim block (it named `relieveLineStockHolds`, now gone) is replaced by that record's claim over `a1dd13e4c..` the code head.

## Test it yourself
```
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/line-stock-hold-window.test.ts   # 11 steps, about 5 minutes
node --import tsx --test test/unit/line-stock-hold.test.ts test/unit/approval-composes.test.ts
```
Plainly: a kit order of 5 (batch 2) confirmed with 10 on hand holds 5; Take, then confirm the slip of 2 while someone presses Close: 8 are left on hand and nothing stays held. Cancel a draft order, let another order hold the stock, press Reopen: it says only 1 is free and holds nothing; free the stock and Reopen holds again.

## Not verified
The new form text in a browser; a signed-in owner journey; full CI.

Verdict: ACCEPT
2d908bb8941857cdb1e7af67064b5e0fe15bcb45

Range read: 1265824f4..2d908bb89, by reading only. No test, compiler or database was run.

## Blocking defects

None found.

## What was checked, and why it holds

- Migration 0222, line by line. A script compared each of the four replaced functions with its last earlier definition (`stock_check_document` 0165, `stock_book_document` 0169, `stock_movement_complete` 0169, `booking_stock_matches` 0221). Only the stated additions differ; every earlier rule is still there. `search_path` is pinned on all six functions. No table, no GRANT. The two new functions are revoked from PUBLIC; the replaced ones keep their existing rights.
- Neutral transfer. `stock_check_document` opens an enrolled company only for this company's, this person's, unspent grant, on an operation the grant's release declares as a transfer. `stock_book_document` then asks for exactly two movements, one in and one out, one item, sum zero, no cost row, no cost digest, no journal flag. It writes one obligation and one `neutralTransfer` outcome and never calls the ledger writer.
- Cost. `stock_ship_relief` (0169:279-325) already accepts neutral transfers and leaves them out of the running cost; `stock_books_reconcile` skips outcomes with no currency. A company can enrol only while it has no stock movement at all (0170), so no older undecided transfer can sit in its history.
- Review binding. The three records are in the confirmed input, are compared before any approval is attested, and are compared again on the one re-read after the locks (`booking-capability-executor.ts:768` and `:1001-1011`). A retry reads the stored movements, so an edit after the hand-over does not break or repeat it. A missing review is refused.
- One instant. With no stated time the kernel takes the booking event's instant, and the deferred pairing compares it at commit (0222:210-212).
- Link removal while a unit is out. The trigger runs inside the pointer UPDATE. A hand-over holds that row FOR SHARE until it commits, so the two cannot pass each other: the hand-over is counted, or it fails on the changed fence. The trigger function is VOLATILE, so its count uses a fresh snapshot after the wait.
- `packages/compiler/src/storage.ts`. For a release with no transfer, the new expression gives the same options as before. With a transfer only, it adds none; the transfer uses the authored transfer option.
- `document-posting.ts`: a retired transfer skips the role check, but `booking.ts:810-827` still refuses a role that names a retired stock operation.
- Every role that hands the same record over must be linked; the compiler refuses one left out (`document-posting.ts:681-694`).
- Customize path. The Builder design is saved, reviewed and approved as before. `matchesLinkedDocument` rebuilds it from its names and requires equal bytes. Preview needs both permissions, and names are read under the person's own reads.
- Generic: no industry word was found in the added runtime lines. The assistant's draft is compared with the Builder's in the parity test. No tax, variance or currency ruling is taken.

## Non-blocking notes

1. `packages/customization/src/render.ts` (`unitStockSentences`): on a FIRST link the reviewer reads "This cannot go live while such a Tool is handed over under the old setting." There is no old setting, and it does go live (a link the old release did not declare never counts). Say it only when a link is changed.
2. Same first link: a unit already out stays counted at its home place until it is returned, and its return moves nothing. That is the design, but the reviewer is not told. One sentence would do.
3. `apps/web/src/booking-task.ts` (`stockReview`): the line "This moves no stock: the unit went out before its role moved stock" is also shown when the preview is null because the booking is no longer live (a stale page), and on a Hand over. It is untrue there. The press itself is still refused or decided by the engine.
4. `booking-slot-stock.ts` (`draftSlotStock` with `applySlotStock`): once a role is linked, a second tracked role for the same record type is hard to add. The new role alone is refused by the compiler; linking both is refused because the first "already moves this stock". The way through is to return every unit, unlink, add, and link again. The refusals are loud but do not say this. Fix: leave out members whose link is unchanged.
5. The kernel now takes `recordedAt` for these moves from the database clock, while every other family uses the application clock. If the application clock runs ahead, a hand-over right after a receipt of the same item can be refused by the recorded-time floor or the negative-stock check. It is loud, and a retry clears it.
6. The document path has no "before books start" refusal for a backdated neutral transfer, as the legacy transfer has (0164:492-495). No wrong value follows: nothing is posted, and stock must exist at that instant. Worth one line for symmetry.
7. `booking.stockUnitsOut` becomes a sentence only in `customization-service.ts`. The three other callers of the swap (`composed-application-runtime.ts:771, 927, 1056`) do not map it. At startup an existing tenant keeps the old release live and gets only the general `CUSTOMIZE_UPGRADE_FAILED` notice, which does not say that units are out.
8. `staffReviewRefusalFor` (`customization-service.ts:1376`) has no arm for `CUSTOMIZE_STOCK_UNITS_OUT`. Today's staff designs only add, so I found no staff change that reaches it. Add it when the staff Builder can remove a link.
9. The header of 0221 still says an enrolled company is refused; 0222 changes that.

## Controls

All 11 new controls: `original` occurs once in its file, and by reading each mutation does what it says. The ten re-pointed older controls: `original` occurs once in the new file, with the same mutation. No older control still points at a superseded copy of the four functions.
Weak, not false:
- `unit-stock-neutral-decision` goes red on a table CHECK (a `zeroValue` row needs a currency). It does not prove that a MISSING outcome is refused on the document path. The record admits a second check stands behind it.
- `unit-stock-one-instant` mutates the TypeScript. No control removes the database comparison at 0222:211.
- No control covers the new document arm of `stock_movement_complete` (0222:194-195).
- Claim 4 says "rollback included". The trigger covers it by reading, but no test rolls back or races a hand-over against an activation.

Changed older tests: slice 1's "enrolled company is refused" now expects a neutral outcome, as ruled. The link-removal test first expects the new refusal, then disables the trigger to keep its old assertion. Both are disclosed; I do not count them as weakened.

## Join notes

- Number 0222 CLASHES: BATCH-251L (cacd284d7) already holds `0222_named_approver.sql`, so this file must be renumbered. STORAGE-ON-1 brings its own 0220, which clashes with `0220_labour_rate_lines`. The two 0222 files replace no function in common. The control files that name this file must follow the new number, and so must the comments and the kernel note that say 0222: UNIT-STOCK-1, UNIT-STOCK-2, BUILDER-ISSUE-BOOKS-1, X22-S1B-RAILS, X9-RECEIVE-BOOKS-1.
- No other row's migration replaces a stock or activation function touched here.
- `CLASSIFIED` is 1535 here; BATCH-251L holds 1541 and the other rows 1502, 1503, 1516 and 1530. Recount, do not pick one. Shards 184 to 186 are provisional.
- `app-server.ts`, `component-registry.ts`, `surface-runtime.ts` and `staff-field-preview.ts` are also changed by OWNER-REPAIR-1, DEPOSIT-HOLD-1 and GO-LIVE-WAIT-1 (RENTAL-FORMS-1 the first three; STORAGE-ON-1 the registry and the preview). Keep `booking` in every "only one design at a time" list, or two designs could be sent together. `builder-charge-exclusive` and `header-link-epoch` match that exact text.
- `linked-document-draft.ts` is also changed by OWNER-REPAIR-1 and RENTAL-FORMS-1: the booking branch must stay before the other shapes and return on its own.
- `customization-service.ts` is also changed by STORAGE-ON-1, RENTAL-FORMS-1 and GO-LIVE-WAIT-1. `refuseStoredComputationOnRows` is now `refuseOnLiveRows`; both call sites must keep it.
- `surface-composition.ts` is also changed by BATCH-251L, OWNER-REPAIR-1 and RENTAL-FORMS-1: the stock arguments must still be added to the confirmed step after a merge.
- `semantic-operation-gateway.ts` and `serving-gateways.ts` are also changed by RENTAL-FORMS-1; OWNER-DISTRIBUTION-1 changes the second. If a held session is reused for reads there, `previewUnitStock` must stay outside the page snapshot.

## Not verified

- Nothing was run: no test, no control red, no typecheck, no schema snapshot regeneration. Gate results in the record are the packet's own.
- That costs with and without the hand-over are equal was read in the SQL and in the test, not observed.
- That a release whose link was removed and made again passes real storage activation (the unit test compiles it only).
- Lock order and deadlocks under load, and the clock case in note 5.
- The six accepted packets of the join under this branch (row BATCH-251L).

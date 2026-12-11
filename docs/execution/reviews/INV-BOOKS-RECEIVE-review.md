VERDICT: FIX

Read-only review of origin/packet/INV-BOOKS-RECEIVE @ 48fa6bd0 (record-claim head 85b22441) against origin/packet/TRAIN-3
(merge-base 5ea65f0f). Read via git archive into a scratch dir; nothing checked out, nothing run under pnpm, no suite run.
Controls were assessed statically (each `original` occurs exactly once in its live target; mutated behaviour traced by hand).
"28/28 reproduced" and every gate figure are the record's, not re-measured here.
Read: AGENTS.md, the record, INV-VALUATION note (on packet/INV-VALUATION-DESIGN) §2.1/2.3/4/5/6/7, its design read with
amendments 2, 12, 13, 14 and the 2026-12-11 ruling, X22 note (A7, A8, A12, A13, Q2, :100-101, "Proving stock and books
agree"), migrations 0101, 0103, 0104, 0141, the TS diff, goods-receipt.ts, the gateway grant code, the test, fixture and
both manifests.

Paths: M = db/migrations/0148_stock_books_receive.sql, P = packages/postgres-provider/src/inventory-posting-service.ts,
T = test/postgres/stock-books-receive.test.ts.

------------------------------------------------------------------
FINDINGS
------------------------------------------------------------------

1. FIX (money, silent; static trace, not reproduced). The cost the books use comes from the first attested image of a grant, and SQL never compares it
   with anything stored.
   Where: P:1874-1890 and P:1921 put costStatus/unitCost/currency into the review image; P:1926-1941 attests it on the
   separate issuer connection; db/migrations/0104_stock_accounting_rails.sql:186-190 `stock_attest_legacy` is
   `ON CONFLICT(grant_id) DO NOTHING`; M:311-318 re-checks the image against the movement rows for source, role, item,
   location, unit, quantity, date, line and reversal, but not cost; M:320-321 then takes unitCost and currency from the
   image. The grant id lives inside the signed confirmation token (packages/runtime/src/semantic-operation-gateway.ts:
   838-846, 881-915), which is not consumed on a failed attempt and binds only the header record and header revision.
   The record's line "the cost in the attested image is checked against stored lines under lock (goods-receipt.ts)" is
   true for the command built in this attempt (goods-receipt.ts:408-422), not for an image attested by an earlier attempt.
   Failing example: enrolled company, receipt line 10 @ 8.00 CAD. The person confirms; the image with 8.00 is attested and
   committed; the posting transaction then fails after P:1926 for a transient reason (lock wait timeout, deadlock, dropped
   connection, a deferred trigger at commit) and rolls back. Within 15 minutes the line's unit cost is corrected to 9.00
   (a line edit does not advance the header revision: docs/architecture/posting-kernel-guarantees.md:16, and
   test/helpers/stock-books-fixture.ts:118-146 takes the header revision before it creates the lines and posts with it)
   and the same token is sent again. goods-receipt.ts passes (command 9.00 = stored 9.00), the attest does nothing, and
   stock_finish_legacy books Dr Inventory 80.00 / Cr GRNI 80.00 from the old image. The receipt says 90.00. The reconcile
   shows difference 0 because facts and ledger agree with each other. Every other image field would have refused here
   (`stockAccounting.incomplete`); cost is the only one with no cross-check. Nothing in TS reads a stored grant image
   back: no provider file selects from inventory_legacy_grants, and `assertInventoryLineSet` (P:7586) compares stored
   lines with the current command for item, location and quantity only.
   Fix (either, small): (a) `stock_attest_legacy` refuses when a row for the grant already exists with a different
   `reviewed` image (attest becomes "same image or refuse"); or (b) stock_finish_legacy reads the stored receipt line
   (line entity from the storage projection, `line->>'record'`) and requires cost status, unit cost and currency to
   equal the image. Add the test (fail attempt one after the attest, edit the cost, resend the same grant: refused, no
   movement) and one expected-red control on the new comparison.

2. FIX (tests owed; AGENTS §5 "elsewhere: tests"). Three record claims and three arms have no test at all.
   - Claim 3, zeroValue (M:210-213): no test posts an all-zero receipt. Example to add: 5 @ 0 CAD -> outcome zeroValue,
     known_minor 0, no ledger entry, no claim row, no entitlement, reconcile unchanged.
   - Claim 5, `missingMap` (M:217-218): only `ledgerClosed` is tested. Add: deactivate the designated clearing account,
     receive, expect held/missingMap with zero claim rows; reactivate and release.
   - Claim 7, "reversing an unreleased hold refuses" (M:185-186): `heldReversal` appears in no test. Add it to the
     closed-day subtest before the release.
   - Claim 6 for a held mirror (M:364-368): never exercised. Add: full reversal on a closed day -> held with mirror_of;
     release -> mirror entry, entitlement retired, GRNI back to base.
   - Claim 4, unknown currency: the fixture only uses absent cost and CAD+USD. Add one line in a 3-letter code that is
     not in ledger_currencies (it passes goods-receipt.ts:417 and must stop at M:296).
   - Claim 1, "then line id" and "half up": the only rounding case has a single line with a remainder. Add the golden
     two lines of 1 @ 0.005: total 0.01, the cent on the lower source_line_id (M:173-174).
   Also untested and not in the record: the `stockAccounting.costOrder` refusal (M:157-162, P:10793), which refuses a
   back-dated receipt of an item that already has a later valued fact. Add it to the claims with one test.

3. FIX (control). Claim 4's only control does not show the harm, and the arm that can do silent harm has none.
   `books-unknown-cost` removes the guard at M:294-297. Traced by hand: the null unitCost then makes `exact`,
   `floor_minor` and the rationals NULL at M:171-178 and the insert dies on NOT NULL (23502). Nothing posts; the test
   reds only because the error code is no longer INVENTORY_STOCK_ACCOUNTING_REFUSED, and its second fixture (mixed
   currencies) is never reached. With that same mutation a CAD+USD receipt is still refused by M:167, so the control
   says nothing about currencies.
   Failing example that no control covers: change M:167 to `IF scale IS NULL` and a receipt of 1 @ 8 CAD + 1 @ 8 USD
   books 16.00 in CAD (M:165 takes `min(currency)`), balanced and reconciled.
   Fix: add a control on M:167 (`total<>1` removed -> "an unpriced receipt reached the books" in the mixed fixture; split
   the two fixtures into two subtests so each control reaches its own), and keep `books-unknown-cost` as an ordinary
   refusal-wording test or retarget it to a mutation that coerces the cost (`coalesce(...,'0')` at M:175-177) so it reds
   on a posted zero, the design's "coerce unknown cost to zero" row.

4. Claim 8 has no red, and the reconcile cannot see a wrong entitlement on one movement.
   Where: M:397-401 `wrong` checks only the asset line (amount and side) through `asset_line`; the entitlement amount,
   its account and the clearing line (asset_line+1) are never compared per movement. `entitlement_minor` and
   `clearing_minor` are returned as totals and are not part of `difference` (M:410-412).
   Failing example: two receipt movements booked 80.00 and 1.00; entitlement rows written 79.00 and 2.00. Totals agree
   (81.00 = 81.00), `difference` 0, `first_movement` NULL. The first bill to claim the 80.00 receipt would clear 79.00.
   Owed: the manifest entry below (the first subtest already asserts entitlement_minor 8100; give that assertion a
   message). Optional, since the record does not claim a per-movement entitlement check: in `wrong`, also require `r.minor_delta = f.minor`, `r.account_id` = the clearing line's account and the line at
   `asset_line+1` to be that account with the same amount on the other side. The control: at M:135 replace
   `coalesce(-o.minor_delta,k.minor_delta::bigint)` with `coalesce(-o.minor_delta,1)` and expect the first subtest's
   reconcile row (entitlement_minor 8100, first_movement null) to red.

5. Gates as cited are not yet a green run of this head.
   Record lines "test:unit 1500/1508 ... their 6 files re-run 102/102 after unshallow" and "Full CI: not run (rides a
   train)", "CI tier: full (pending)". There is no single unit run green on 5071a943 or later, and AGENTS §5 makes a
   pending CI tier ineligible for the queue. Plausible, not proven. Fix: one clean `test:unit` on the fixed head and the
   train's full CI URL in the record before it is queued.

6. Small, one line each (announce themselves or are wording):
   - M:1 cites docs/design-notes/INV-VALUATION.md, which is not on this branch or its base (it is on
     packet/INV-VALUATION-DESIGN). Dangling until that note merges.
   - M:54 says "P14 claims them at bill match"; the 2026-12-11 BILL-CLAIM ruling dropped P14. Point at BILL-CLAIM.
   - `stockAccounting.notHeld` and `stockAccounting.negativePolicy` (M:362, M:422, M:426) have no entry in
     STOCK_BOOKS_REFUSALS (P:10786-10795); a settings change that hits the trigger surfaces a raw database error.
   - M:353/369: `stock_release_hold` accepts any open instant, including one before the receipt's own effective day
     (journal dated before the goods arrived). Refuse `at` earlier than the facts' effective_at; P6A owns the operation
     but the SQL ships here.
   - A held receipt is invisible in the app until P6A (the post result says succeeded; only the reconcile's held_minor
     shows it). The record files this; stated here so the owner line below is accurate.

Checked and correct (no finding): the three replaced bodies are 0104's with only the intended edits (mechanical diff);
no manifest entry in test/evidence still targets text that 0141 supersedes (swept all entries on 0103/0104);
`ledger_write_entry` and `open_item_post_plan` untouched; digest inputs match the writer's for fresh and mirror legs
(qualifier null, no cost object, same business day, same provenance object); in SQL money is exact numeric arithmetic
into integer minor units, and the TS side passes unit cost as an exact decimal string (`receiptQuantity`,
goods-receipt.ts:151-167, up to 18 decimals, throws beyond that, never truncates); one `round()` per document (half away from zero), cents by largest remainder, zero-remainder lines never get
a cent, zero-cent lines keep leg and asset_line numbering aligned; mirror negates stored components and copies stored
lines; one mirror per original and one entry per outcome are unique indexes; a reversal of a reversal cannot be built
(TS sign rule P:1246-1254; SQL would also fail the entitlement CHECK); claims 2, 5 (closed day), 6 (fresh), 9, 10, 11,
12 are true in code and tested; scope is the eleven listed paths; snapshot diff contains only 0141 objects.

------------------------------------------------------------------
BILL-CLAIM amendment 3 readiness
------------------------------------------------------------------
Source: origin/packet/BILL-CLAIM-DESIGN @ 96b4d174 (fetched; main carries neither file)
docs/execution/reviews/BILL-CLAIM-DESIGN-design-read.md:128-131 (amendment 3), :170-172 (amendment 19), :228 (ruling:
"a follow-up amendment lane on its own branch when it reports BUILT"); note §4.1, §4.3.
None of this is a FIX: the branch predates the ruling and contradicts nothing; it is the follow-up lane's list.

a. Tables. NOT YET. Branch: one signed table `stock_clearing_entitlements` (M:55-68) with `minor_delta<>0`,
   `retires_movement_id`, `entry_id`, `account_id`, `asset_line`. Asked: `stock_clearing_entitlements` with positive
   `amount_minor`, `quantity`, `item_id`, `base_unit_id`, source ids, `original_entry_id`, `original_line_number`
   (the clearing line; the branch stores the asset line, clearing = asset_line+1), `created_xact`; and a separate
   `stock_clearing_retirements` (movement PK/FK, reversal entry). Follow-up must: split retirement rows into the second
   table, add the missing columns, change M:132-145 (writer of both), M:394-395 and M:389-391 (reconcile sums become
   entitlements minus retirements), the schema snapshot and the tenant manifest (245 tables). Both tables are append-only
   and nothing is merged; my recommendation is to reshape 0141 itself before it rides a train rather than add a
   transition. BC amendment
   19 hangs its D10 trigger on the retirements table, so that table must exist with one row per retired movement.
   Compatible already: one entitlement per booked receipt movement, none for a held receipt until release, none for a
   zero-cent line, FK to ledger_origin_accounts and to the entry, forced RLS, immutable trigger (a row lock does not
   fire it).
b. `ledger_claimed_origins` as UNION ALL. COMPATIBLE. M:84-86 is a one-arm SELECT with the seven columns in 0103's
   order and types; BC-1 can `CREATE OR REPLACE VIEW ... UNION ALL` its arm without touching the writer. Follow-up:
   nothing required; optionally add the comment that each issuer owns one arm.
c. One digest function. NOT YET. `stock_books_digest` (M:96-104) is a second copy of the writer's inline digest
   (0103:113-119), covers only what stock entries use (no cost object, no manual/opening role substitution) and the
   writer does not call it. Follow-up must extract one function that includes the `accepted` normalisation, make
   `ledger_write_entry` call it (copying the latest body; this puts the follow-up in the ledger-writer queue and owes
   a "writer behaviour unchanged" golden plus the re-run of every 0103-targeted manifest), and make `stock_books_write`
   call the same function; `stock_books_digest` is then deleted.
d. X22 A8 lock order. NOT YET. The retirement path takes no lock on the original entitlement row: the mirror branch
   (M:179-205) reads the source outcome unlocked, takes closed-through FOR SHARE at M:215, and inserts the retirement at
   M:132-140 after the writer call; `stock_release_hold` locks only the obligation (M:359). Follow-up must lock the
   original movements' entitlement rows FOR UPDATE in ascending movement id after the source entry is identified and
   before M:215 (and before `stock_books_write` in the release of a held mirror). Without it, BC amendment 19's fallback
   applies (BC-1b edits this path and queues behind P4A). Also to rule in the follow-up: a held mirror (reversal on a
   closed day) removes the stock but leaves the entitlement open until release, so a bill could claim a receipt that is
   already reversed; either the held mirror writes the retirement row at once or BC refuses while a held mirror exists.
e. "IV drops P14 and points here": M:54 comment and the record's Filed list still speak of P14/bill match.

------------------------------------------------------------------
FOR THE OWNER
------------------------------------------------------------------
If a receipt posting fails halfway and someone corrects the unit cost before retrying with the same confirmation, the books take the old cost with no warning; that gap must close before this merges (found by reading the code, not by running it).
It also needs tests for three promised behaviours that have none (zero-cost receipt, held for an inactive account, refusing to reverse a held receipt) and a proper tripwire for mixed currencies; the supplier-bill follow-up then needs four changes here, none of which is a fault in what was built.

## Orchestrator ruling (2026-12-11)
FIX: findings 1-6, plus BILL-CLAIM amendment 3 folded into this round (owed since the BILL-CLAIM read GO, 2026-12-11 03:18Z). (1) Blocking, money: the SQL writer checks the image's unit cost and currency against the stored receipt line and refuses on any difference; a reused confirmation after a failed post re-reads the line. It gets a test and a control. (2) The listed tests. (3) Make books-unknown-cost red for the intended reason; add a control for the mixed-currency guard. (4) Add an expected-red for claim 8; reconcile checks every entitlement line per movement, not only the asset line. (5) One clean full unit run on the head, with real counts. (6) As written; release refuses a date before the receipt's own day. Amendment 3, per the BILL-CLAIM design and the reviewer's readiness section: split out stock_clearing_retirements, add the quantity, item and source columns, one digest function used by the writer, ledger_claimed_origins as UNION ALL, and the A8 entitlement lock order; each part gets a test. Reviewer: Fable 5.2 (Critical; Mythos unavailable until Dec 15).

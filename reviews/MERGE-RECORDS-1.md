Verdict: ACCEPT
d9446c46d1196a5261729aa5208ca6714a589f1c

Round 3. Read: the packet's own commits after 80ec8fb96, up to 4440868f1, and then the one later push d9446c46d. That push changes two test files only (a pinned list of readers, and one older control that now returns the new shape), and both are right. Work was by reading and by running pure functions; no PostgreSQL, browser, test suite or control was run by me.
ACCEPT is for the code on its own base (66bd5ac12). It is NOT ready to merge: its record still says STOP. Conditions: (a) the open gates in its record go green; (b) the 7 own controls and the older ones below run red and restored; (c) the join notes marked SILENT are closed by whoever joins it.

## Blocking defects
None found on this base.

## Round-2 findings
1. Time that still runs: closed at the cause. The question is now "can time still to pass bring a charge", from the billing engine's own calendar (`arrears.ts` `upcomingBill`), and bookings, units out, clocks and customer links are asked for the duplicate, every finished record that names it, and their live lines, with or without a price rule.
   My check: 2,352 generated schedules (1, 7, 28 days, calendar month, anniversary, at the end, in advance, fees) against a plain hour-by-hour model: 0 differences in "ended" or in the date shown.
   Bookings, units and links are asked again under the locks; charges are not (stated in the record).
2. Returned goods: closed for slips the owner built. The return lands on the old part as before and, in the same transaction, a second posting moves the goods to the live end of the chain at the exact cents (`inventory-posting-service.ts:2886`, `#carryOn`).
   My check: 4,000 generated histories (14,461 issues, 13,434 part returns, 5,599 merges in chains, 1,396 carries): no refusal, no cent lost, nothing left on a dead part.
   Undoing a built-in receipt or shipment stays refused; the words now differ correctly for a company with stock accounting, and are shown before Confirm.
3. Goods sent back to a supplier: closed on this base. 10 in, 2 back, 8 billed passes; 10 in, 2 back, 7 billed blocks. A block that cannot be read now counts as open.
4. Customer links: closed. A link that still opens blocks, on the duplicate itself and on finished records.
The new tests name amounts that the old code gets wrong; by reading, each fails without its fix.

## Other questions asked
- Undo: a merge without stock can be restored; after stock moved, or after goods were carried on, it is refused, and the preview says so before the yes.
- Two people: item rows are locked in id order after the stock identity locks; writers of text ids share the merge's lock; the carry's approval row is one plain insert on the approval pool, which never asks for a second runtime connection. That fits GENERATE-POOL-1's rule.
- SQL: every function restated in 0237 and 0238 keeps every clause of its last body in this base. No new grant.
- Books: a merge posts opposite costs per place; stock value is unchanged by construction, and in my model of the cost layers. Trial balance: read, not computed.
- Hidden records: named without their content; withheld codes are not compared.

## Non-blocking notes
- A return confirmed, or waiting for an approver, before the merge still posts and lands on the kept part, which the person never read. Right place, right cost, but the review should be asked again (the digest does not hold where goods go).
- A return begun just before the merge of a part WITHOUT stock commits is refused by `inventory-posting-service.ts:5265` with "cannot be recorded in stock again". Untrue: a second press lands it. Say "try again".
- The preview may promise that goods "land" when the return button exists but is not enabled, or when the person returning may not read costs. They are then refused, in words.
- "At exactly what they cost" is slightly off when the old part held leftover freight value.
- A cancelled order under a price rule whose unit never went out blocks as "could not be worked out", with no way out said.
- A new booking can still be made on an old closed record of a merged customer; it fails loudly at billing.
- Signatures, workflows, saved filters and pay-rate rows remain listed gaps.

## Controls
All 27 originals occur exactly once in the named file, and each replacement removes what its claim says. The same holds for every older entry on a file this packet changed (no broken match).
Must still run, own: `merge-supplier-bill-receipts`, `merge-sent-back-owed-a-bill`, `merge-other-company`, `merge-open-document-unseen`, `merge-history-rewritten`, `merge-beside-a-new-document`, `merge-unequal-cost-committed`.
Must run, older, by file (whole sets):
- 0238 (49): BUILDER-ISSUE-BOOKS-1 (4), INV-BOOKS-RECEIVE (5), ORDER-SHIPMENT-BOOKS-1 (11), X9-RECEIVE-BOOKS-1 (9), X9-RECEIVE-1 (3), X22-S1B-RAILS (3), UNIT-STOCK-1 (3), UNIT-STOCK-2 (4), RETURN-PART-1 (3), `x9-terminal-source`, `value-page-proves-a-hand-over`, `value-page-one-action-vouches`, `stock-setup-release-key`.
- 0237 (2): `booking-archive-check-unscoped`, `booking-class-archive-member`.
- arrears.ts (9), billing-quote.ts (6), charge-so-far.ts (7), document-stock-executor.ts (10): all.
- Not planned by the lane, but beside changed lines of inventory-posting-service.ts, so they must run: `x9-valued-confirmation`, `x9-complete-replay`, `x9-return-replay`, `x9-competing-keys`, `hold-relief-credit`, `forward-rule-call-removed`, `forward-rule-utc-days`, `count-expected-unchecked`, `unit-link-cleared-under-locks`, `unit-stock-replay`, `unit-stock-one-connection`, `unit-stock-slip-lock-order`, `unit-stock-one-instant`, `x22-confirmed-transfer-lines`, `x22-confirmed-adjustment-lines`, `x22-confirmed-replay-lines`, `active-release-fact-never-read`, `active-release-fact-checked-after-the-receipt-lookup`.
- module-runtime-interpreter.ts: `wf3-generic-writer-names-move`. component-registry.ts: none near the change.

## Join: who does it
The lane itself should first merge BATCH-257, better BATCH-258 once that is final, restate its SQL there and run its gates, BEFORE an integrator joins it. This needs the ROUND 3 line "do NOT merge 256 or 257" changed. Reasons: 17 files conflict with 257 and 23 with 258; its numbers 0237 and 0238 are taken; and two of the gaps below pass silently. After that move its controls and gates must run anyway, so run the older controls once, there.

## Join: SQL clauses to put back (compared with 258, 0239 to 0252)
- `stock_movement_complete` (last body 0242): `PERFORM north_star_internal.booking_stock_keep(to_jsonb(NEW), coalesce(pg_partition_root(TG_RELID),TG_RELID));`. Missing in 0238. Without it every check of booked stock is off, SILENTLY.
- `inventory_reviewed_movements` and `stock_book_document`: 0250 renames the old bodies to `_v7` and wraps them for sendBack and takeBack. Put the merge branch into `_v7`; replacing the wrapper loses both.
- `stock_books_reconcile`: last body 0248 (goods sent back, billed parts, clearing checks). Write it once with both sets of branches.
- The CHECK on `platform.inventory_movement_facts`: 0238 and 0250 each drop and rewrite it. The last one must allow `mergeOut`/`mergeIn` and "receive with a minus, or with a reversal". A missing half is loud.
- UNIT-EXCHANGE-1 (not in 258 yet) restates `inventory_document_receipt`: keep the packet's merge branch there.
- The other restated functions are untouched by 0239 to 0252; 0244 to 0247 take nothing from them. Regenerate the schema snapshot.

## Join: what points at a customer, supplier, part, place or unit
The packet's guard is generic for record types, links and stages of the design. It knows nothing of new `platform.*` tables or new kinds of blocks, and no test fails when one is added. Add one closed-list test: every platform table with a record or party column, each marked asked, history or irrelevant.
- SUPPLIER-CREDIT-1, taken in again: SILENT. The movement reverses the send-back, not the arrival, so `record-merge-owed.ts:249` still counts the goods as gone. 12 in, 10 billed, 2 back, 2 in again: passes with 2 never billed. Net the whole chain.
- SUPPLIER-CREDIT-1, credit still expected (`stock_return_credits_due` less `stock_return_credit_uses`): SILENT. 10 billed, 2 sent back, no credit yet: supplier and part merge away. Must block by name; `supplier_credits_waiting` (0251) holds the question, but answers only for people who may read costs, so a "no answer" must block.
- SUPPLIER-CREDIT-1, take back or send back of a merged part: loud. `#whereReturnsLead` knows only the role `return`; land takeBack too, or refuse in words before the yes.
- LOT-SERIAL-2: a merge of numbered stock is not known to the packet. Refuse in `readMergeStock` beside `stockUnit`, also at zero stock, when either part is tracked or the settings differ; the carry must keep the number or refuse in words, also when the kept part became tracked later.
- BOOKED-STOCK-1 (0242): the line above; a part with a booked or out unit must refuse in words. The clause makes it loud once restored.
- HOURS-TO-BILL-1: `unbilledLines` reads only a line table. A time block falls into "cannot be read" and blocks for ever: loud, too strict. Ask for ended, unbilled time instead. BILL-TAKEN-1 (not in 258): same place.
- BILL-AT-CAP-1: `upcomingBill` does not know a period billed early; it still blocks, but the date shown is wrong. "Billed too much so far" after the end is not asked: decide.
- RATE-START-1, BILLING-FOLLOWUPS-1: `upcomingCharge` merges without a conflict; rerun merge-running-time and charge-so-far there. A review they refuse blocks as unknown: loud.
- BOOKING-EDGES-1 (not in 258): `record_holds` is a new table the packet does not ask; nothing would say so. Ask held and holder.
- UNIT-EXCHANGE-1 (not in 258): a unit brought by an exchange is in the bookings the packet asks: seen; test it. SERVICE-DUE-1 (not in 258): "due again" of a merged unit or place is in the design, not a stage; not asked. GREEN-TAG-1 tags: same.
- MARK-SENT-1 (sends), CREDIT-PART-1, tracking switch, standing authority (names schedules and people, not customers): history or irrelevant. RETURN-PART-2: the carry uses the movement's own place; fine.
- COST-MANY-1 (cost of a record): a finished record keeps its costs under the old name; add one test. BOOKED-STAGES-1: locked stages; rerun the finished-stage tests.
- SHARED-NAMES-1: a person who may read names only must not get a document number through the blocker's label or the duplicates list.
- FILL-FROM-FILE-2: an old code must find the kept record.

## Not verified
No database, browser or container: tests, controls, two-connection races, migrations on a real server and speed are judged by reading. BATCH-258 was read at 6a683b6d7 with a look at 938225d38; it still moves. Unfinished gates are the lane's.

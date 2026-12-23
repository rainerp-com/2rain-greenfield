# MERGE-RECORDS — one duplicate record becomes another

Lane MERGE-RECORDS-1, 2026-12-22. Goal (owner): "Merge duplicate" for a part, a supplier, a customer and any
record type an owner built. One generic block; stock is the only addition for parts.
Words: **D** is the duplicate (goes away), **K** is the record that stays.

## What exists (read in the code)
- Every link between record types is `restrict` (`storage.relations`): a record cannot be archived while ANY live record names
  it. Stock movements and issued documents are never archived, so a part or customer with history can never be archived today.
- Built-in orders, invoices and bills name items and parties by a stored id in a text field, with no declared link; archiving
  does not see them.
- A unique code is unique among live records only (`archived_at IS NULL`).
- An item alias kind "Merged SKU" exists with nothing that writes it. Aliases exist for items only, so they cannot be the block.
- An archive writes one immutable change document (record, revision, person, time). The runtime login already reads and inserts it.
- Valued stock: one frozen cost fact per movement (ADR-0067 amendment); value is a moving average per item, company and
  currency, not layers. Location transfers move no value. Nothing moves stock between items.
- The right to post stock by hand exists: `inventory_transaction_post`.

## Decisions
1. **Where "merged into" is kept.** In D's own archive change document, as one more change: `mergedInto: null -> K`. D is merged
   while its current revision is the one that document wrote. No new table, no new right, no database grant; it cannot be
   edited, and it says who and when. One index makes it quick to find (migration).
2. **History is never rewritten.** No other record is written. Finished documents, ledger lines and movements keep naming D;
   D's merge page says "Merged into K" with a link, K's merge page lists what was merged into it.
3. **What must be finished first.** The archive check is replaced, for a merge only, by a stricter reading: every live record
   that names D or one of D's own lines, by a link or by a stored id in any text column, is either history or a blocker.
   A stage alone never makes a record history (review round 1): approved time, delivered and received goods are in their last
   stage exactly when they become billable. A record is history only when all of this holds:
   - it is in a finished state (its state machine marks it terminal; the built-in documents as listed), and so is the document
     it is a line of: every level that has a stage is judged, and a document without a stage is not known to be finished;
   - nothing is owed on it: balance zero; money held for somebody is owed until its document is void;
   - nothing is left to bill: Collect's billable stage, a billing button's lines (in every stage the button accepts), shipped or
     received quantities of the built-in orders, receipts that supplier bill lines name, and time a price rule charges (the
     billing engine's own answer, `chargesSoFar`), each covered by an issued, not voided document. A draft is not enough.
   - nothing is due YET (review round 3): a price rule whose service has not ended keeps its record open, with the day of its
     next bill (`upcomingCharge`, the billing engine's own calendar); so do a unit still out, a booking, a running clock and a
     customer link that still opens, on the record or on one of its lines, with a price rule or without one. The database
     answers for all finished records in one statement of the archive guard; what an engine cannot answer blocks as unknown;
   - clocked time that a button of this release still bills at the record's stage is on an issued invoice (round 4): not a draft,
     not time after the approval where only approved time is billed, not a rate of zero. Blocks while it can be billed, not for ever;
   - a hire that ended and was billed too much is credited;
   - nothing is due again by it (SERVICE-DUE-1): a reading of a meter, a finished follow-up or a first "last done" that is newer
     than what K has would stay with D, and K would read as not due. Refused by name (`PG/due-merge.ts`) until the work is done on K;
   - goods that went back to the supplier are owed no bill, and are credited when they had been billed; goods taken in again are
     owed one.
   Every table and every part of a design has an answer to "what does a merge do with it" in `test/unit/merge-points-at.test.ts`;
   a new one without an answer fails there.
   D itself is judged by the same rule, with its own lines. Everything else blocks and is listed by type and name; a record the
   person may not open is counted, not named. An ordinary archive keeps today's rule unchanged.
4. **Nothing open is moved.** No order line, draft, price rule or booking is re-pointed: the person finishes or changes it with
   the page that owns it. Live bookings refuse through the existing archive guard.
5. **Customers and suppliers.** A document with an open balance (declared amounts-owed roles, or the built-in invoice, bill,
   payment and credit) blocks. When everything is settled, both statements still add up, each under its own name.
   No operation moves a balance between parties, and none is added.
6. **Finding.** New picks do not offer D, as for any archived record. A search in lists and pickers whose words match D also
   returns K, following chains (A into B, B into C). A live record that took D's old code is still found too.
7. **Same thing only.** Same record type; for a type owned by a company, the same company; both live; not the same record.
8. **Rights.** Archive and edit on that record type; with stock also "post stock" and reading what the cost comes from.
   All three exist. Nothing is granted.
9. **Undo.** Restoring D takes the merge back: the restored revision is no longer the merge's. A merge that moved stock cannot
   be restored; the refusal says so. (The opposite posting is a follow-up.)
10. **Preview and confirm.** The page shows every effect or every blocker. The confirmation carries the archive's own
    single-record grant plus a digest of the preview; anything that changed since asks for a new look. A second press returns
    the first result. Two people: D and K are locked in id order, so A into B and B into A cannot both happen.
11. **A document written at the same moment.** Links hold their target FOR SHARE. The built-in documents store the id as text,
   so their writer takes a shared advisory lock on each id it stores and then asks whether that record was merged; the merge
   takes the same lock alone before it reads. Billing drafts hold the customer, and any record their lines link, live.
12. **Stock that comes back later lands** (review round 3). A put-back of an owner-built slip, whole or in part, posts under D
   exactly as every return does: its own frozen cost, its own journal, no rule of a return touched. In the same transaction a
   second posting, the pair of a merge marked `merge.carry`, takes those goods and exactly that cost on to the live end of
   D's chain, and D is at zero again at every place. The person reads "comes in as K" before confirming; a review read before
   the merge must be read again, and the return's page and the approval list say it too. The database asks
   again that D stands merged into that part, that nothing is left on D and that the two costs are opposite. Once goods went
   on, D cannot be restored. The carry spends its own grant, attested inside the return after its cost is known, and is
   recorded under the kernel's own action name: the return's right is enough, and no right is added.
   A built-in receipt or shipment is not: its line and its order name D, and undoing a shipment holds the goods for that
   order again. It is refused, with a stock adjustment on K as the way out where the company accepts one, and with none in a
   company whose stock is in the books, which refuses adjustments.

## Parts with stock
- One posting in the stock kernel, in the same transaction as the archive: for each location, D out and K in, same quantity,
  same unit, same instant. K receives exactly the minor units D's book gives up (whole book, so no rounding is left behind).
- Order of cost: D's outflow is priced by the existing moving-average replay, in the frozen movement order; K's inflow copies
  the outflow's pools with the sign turned. A company with stock accounting gets one neutral decision and no journal: the
  inventory account is the same for both items, so ledger and stock books are unchanged in total.
- Refused in words: different base units; an item that is not stocked; stock in more than one company; negative stock; cost
  that is not fully known in a company with stock accounting; an open count; reserved stock (a live reservation blocks); a
  closed period; a stock action or release that changed meanwhile.
- Tracking and valuation method: there is one method. A part kept by lot or serial number, either of the two, is refused, with
  nothing on hand too; goods that would come in as such a part later are refused in words.
  A company has one inventory account, so accounts cannot differ inside it.
- Kernel shape: a third reviewed document posting beside the declared document and the unit transfer, under its own marker in
  the existing document grant. Database functions are replaced whole with one branch each; no grant to any role.

## Slices
1a. Any record without stock: page, preview, confirm, search, undo by restore.
1b. Parts with free stock.
2. Probable duplicates (names or codes equal but for case, spaces, punctuation and words such as Inc), listed on the merge page;
   only fields the person may read, punctuation between digits counts, at most ten groups of five, left out after 1.5 s.

## Follow-ups, listed not built
- Moving open business (re-pointing order lines, price rows, a preferred supplier) from the merge page.
- Undo of a merge with stock by the opposite posting.
- Undoing a built-in receipt or shipment of D after the merge (refused today, in words).
- Stock of one shared part in several companies at once.

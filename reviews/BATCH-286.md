Verdict: ACCEPT
c03926e398d207affcd1023edc492b6a13b25a18

Read of the join only, on main 5d5a975ddf, with git reads alone. Nothing was run. The record still says "Status: STOP" with the lane's last gates open: this verdict does not stand in for them.

## Blocking
None.

## Put right in the owner's table before the owner reads it (text only, no new run)
The table is complete: 26 grants counted in 0398 to 0403 (1, 5, 3, 2, 7, 8), each with the login the table names (19 runtime, 7 module). PUBLIC is revoked everywhere, no table grant, no role, no permission. But the column "What it asks inside" says more than the function asks in these rows (docs/execution/packets/BATCH-286.md):
1. `open_item_sends_read` (line 28): "what the read of one paper asks". It asks only the store and the companies handed to it. The right is asked by the program before it. Say so.
2. `record_codes_of` (line 49): "batches and units only for who sees that stock". The function takes that as a parameter; the program decides it. Say so.
3. `record_code_add`, `_make`, `_move`: they ask the edit right on the type in the company. That the record is there and may be opened by this person is asked by the program just before. Say so.
4. `ledger_turned_back` (line 37): "the same". It asks the ledger's journal right only, not also the journal's own Post.
5. Line 76: "One line was added to its list of blocks". It is two: `declare-clock-asks.ts` and `declare-record-codes.ts`.

`record_code_find` is told truly. Its one SQL caller is `gateway.find` (packages/postgres-provider/src/record-codes.ts:213). It drops a row unless the type has codes in this release, the person may open that record in that company, and, for a batch or unit, sees those stock numbers. Every caller goes through it: the search and all scans by `recordsNamed` (which reads the record again as the person), and "Add a code" (record-code-actions.ts), which reads it again before naming it. Unknown and not allowed get the same answer to a scan. One thing is told on purpose: who may edit a type and adds a code already in use learns that it is in use, without the record's name.

## Small, none stops the merge
1. packages/postgres-provider/src/write-off-step.ts:93 `whyNot`: batch 285 lets a company put an approval on Issue. If it does so on the credit note that writes off, the button is still offered, and its rehearsal ends in MODULE_MOVE_APPROVAL_REQUIRED, which `whyNot` throws on: a general error instead of a sentence. Nothing is posted and the approval is not passed by; by hand (make, ask, issue, use) it works. Cure: a sentence for that code, or no offer where that Issue waits for an approval. No test has the two together.
2. apps/web/src/document-editor.ts:268 `scannedOnLines`: see point 5. Cure when it matters: store it. Until then, forget the units of a line when a person lowers its quantity by hand; now a unit taken off that way is refused as "on this list already".
3. packages/postgres-provider/src/time-read.ts:55 `INSIDE_A_DAY`: a job's whole break is taken off the part of it that is counted. Job A 8 to 12 and job B 9 to 13 with a break 10 to 11 tell 4 hours on jobs; it is 5. Figures on a list only, no pay and no posting read from here. Cure: take off only the break that lies in the counted part, or say so in the column.

## What was compared
1. Files that are neither side's text: compared line by line with main and all six pieces. No cure of 283, 284 or 285 lost, no check dropped, no rule doubled. Lines of a side that are missing are the declared removals (the list of automation plans of SOURCES-MORE-1, which 284 has itself; the hand-made pages) or stand elsewhere in the same words.
3. Functions stated more than once: the last text is right each time. `staff_member_closed_part` 0403 is 0397 with SCAN-1's rows; `time_entries_for_record` 0399 answers the same keys as 0398; `bank_apply_head` and `ledger_month_access` 0401 are 0378 with the narrower tick; `stock_lot_date_set` and `stock_expired_allow` 0400 are 0339 with the form's key and the day shown. The other functions of 0395 to 0397 are not stated again.
4. A contact's tick writes only number, name, contact words, kind customer or supplier, and address; credit limit and hold, terms, currency, tax and salesperson are locked a second time in the database. It gives no move and no engine act, and an approval on changing a contact is asked at the write whoever presses. Write-off is for customers' credits alone and supplier money for suppliers, so the two choices never meet in `open-item-posting.ts`. A scan fills a form through the same path as a choice by hand, so what 285 added to forms follows it.
5. Units remembered in memory. The key is store and line, not person: on the same running server another person's second scan is refused as it should be. After a restart, on a second server, or past 10,000 lines, a second scan of the same unit does count it again: quantity 2 for one unit, in a draft that a person reads and saves, and only on lines that have no box for the number. Lines with that box are safe always. The list of units is never shown: the page only repeats the number that was just scanned.
6. Rule zero: no page, list or button by name came in. The baseline is shorter. "Proposed by a workflow" is a ready list of a source that a company adds itself; the camera window belongs to the block of codes.

## Not read line by line
The bodies of `time_apply`, `time_correct`, `time_evidence` and `time_still_due` in 0398 (the piece's own accepted text, byte for byte), the controls, and the tests beyond those named in the record.

## The 26 in a signed-in store on the day of the merge
Closed means: nobody there can add it. A design that already holds such a part when the store is set up works at once.
- Works: a record's own Time list and "sent" on a paper, as before (they now read through `time_entries_read` and `open_item_sends_read`); the date of a lot typed as goods come in, where lot dates are opened (`stock_lot_date_set`); a journal's page asks whether it was turned back (`ledger_turned_back`) and finds nothing.
- Opened by one command of the installer: the tick to add customers and suppliers (`role_shared_press`, `role_shared_offer`; `rolePartiesAdd` beside `roleChoices`).
- Closed: approving hours (`time_periods`); lists of approvals, clocked time and issued papers (`move_approval_rows`, `move_approval_told`, `time_spans_of`, and the two readers above as lists); yes to an expired lot (`stock_expired_allow`, `stock_lot_form_did`); turning a journal back, moving money, writing off (`ledger_turn_back_review`, `ledger_apply_turn_back`, `ledger_own_money`, `open_item_write_off_refusal`); the two month's lists (`bank_source_not_matched`, `stock_source_beside_books`); all eight code functions.
- Lost there that day, because their old forms are gone and buttons cannot be placed yet: Merge duplicate, correcting a lot's date, yes to an expired lot; and in a store set up earlier Customer access, Mark as sent, Email a paper, Fill lines, Clock in on named work, Change a link. No company is live, so nobody loses anything today.

Verdict: ACCEPT
e1a0fe7d38c1da3f60ecc1cfac3ed55e9c52a0de

# Round 2: the difference ff94c208d..e1a0fe7d3
By reading only; no test was run. B1 and B2 are repaired. No new silent defect of medium or higher severity found.

## To do before it joins (CI will show it, nothing is silent)
- `db/schema.snapshot.json` lacks the new function `platform.opening_bills_taken_back` (0304). It must be regenerated.

## What was asked
- **B1, one number.** `clean` (`opening-bills.ts:183`) runs once when a row is read: every kind of space, runs, unseen characters.
  That value is shown, compared, bound into the yes and stored. The database folds capitals only, but both presses now send the
  cleaned number, so its unique index holds two people at once: `INV 71` and `INV<no-break>71` are one bill, 1,200.00 and not
  2,400.00. An ordinary invoice's number (INV-000071, issued or still to come) is refused by 0155's own-series check.
  `INV-71` and `INV71` stay two, as Rule J asks.
- **B2, the void's day.** The day is read from the mirror entry itself. 40.00 voided and 45.00 entered: list and account both
  1,545.00. Paid before, for example 500.00 on a bill of 1,200.00, taken off, then voided: from the start day the list
  shows only the payment, -500.00, as the ledger does. A void after the start is sealed keeps its own day, as its entry does.
- **Other pages.** "Who owes us", "What we owe" and statements use the same reader. Their figures change only for a bill brought in
  and taken back before the seal, and then towards the books. For every ordinary document the new line in `openItemsAt` skips
  nothing that was not skipped already: its applications have ended by the day of its void.
- **Name search.** All pages are read, up to 20; beyond that, or if a page fails, the row is refused in words.
- **Workflows.** Only the carry-in leaves out the "becomes" notice; Issue, Void, payment and credit still give it.
- **One of three refused:** 2 of 3 stand (+20.00), the whole paste again is refused by row, the one left makes +30.00.
- The bare "Carry in" button is gone from an invoice's page; the link shows only to who may use it; 50 rows are measured.
- **Controls:** all 183 in every manifest that point at a changed file or belong to the lane match exactly once. The five new
  claims go red on the assertion they name.

## Smaller points
1. A workflow on "a NEW invoice" does start for each bill brought in, because the draft is made the ordinary way. The approver
   reads this at switch-on; someone who adds such a workflow later does not. Closed in the real sign-in today.
2. The number is cleaned by the page only. A caller of the operation itself could still store `INV  71` next to `INV 71`. The
   assistant is kept from it and I found no page that does so. Before any other door opens, clean it in the executor too.
3. Where the person may not see the customers' names, the row now says "the list was not read to its end ... Try again". Trying
   again cannot help; the reason is the missing right.
4. The void after a part payment has a unit test for the list only, none that compares it with the ledger.
5. The record `docs/execution/packets/MOVE-IN-1.md` was not updated in this round: what counts as the same number, the
   void's day and the workflow rule are missing there. The note to the lane asked for the first.
6. Left from round 1: a correction of an opening count (point 8) and a supplier's bill entered later (point 11).

## Not verified
- No test, control or page was run, so test results and the time for 50 bills are the lane's to show.

# Round 1, at ff94c208d (verdict then: REVISE)
MOVE-IN-1: open bills and opening stock from an old system. Base 50bda0f31. By reading only; no test was run.
The posting, the stock route and the restated SQL are sound. Two defects must be repaired first; both are small.

## Blocking in round 1 (both repaired, see Round 2)

### B1. The same bill, its number written with other inner spaces, is brought in a second time
- `apps/web/src/opening-bills.ts:202`: `foldedNumber` is `trim().toLowerCase()`. The unique index below it folds only
  letter case (`db/migrations/0155_open_item_carry_in.sql:42`, `:64`). Names on the next line of the same file are
  folded with `\s+` and NFC; numbers are not.
- Example: `INV 71`, Customer A, 1,200.00 stands. The person pastes again from another source, where the number is
  `INV  71` (two spaces) or has a no-break space, which looks identical on the page. Neither the page nor the index
  sees a match, so a second bill is entered: receivables 2,400.00 instead of 1,200.00, 3900 at -2,400.00, and the
  customer is asked for twice the money. The old system's total does not help: it is optional, and the total of
  that paste agrees with itself. The brief names this case ("other spaces or capitals"). Only capitals are held.
- Smallest repair: one cleaning of the number when a row is read (NFC, `\s+` to one space, trim), used for what is
  STORED and for what is compared, so the index holds it for two people at once too. A test with two spaces, one with U+00A0.
  `INV-71` against `INV71` should stay two numbers (Rule J: no guessing).

### B2. After a wrong bill is voided, the page says the books disagree when they do not
- `apps/web/src/surface-runtime.ts:7200-7235` (`soFar`) compares "who owes us" with the ledger on the start day.
  `packages/postgres-provider/src/open-accounts.ts:325, 382` ends a voided bill on the day the Void was PRESSED. The void of
  a bill brought in is booked on the day before the books start (0155, `day := period.books_start - 1`), so the ledger
  of that day drops it and the list of that day keeps it for ever.
- Example, the lane's own (`test/postgres/opening-bills.test.ts`, "a wrong one is voided and its number is free"): 1,540.00
  stands, INV-90 (40.00) is voided and entered again at 45.00. The books hold 1,545.00, which is right. The page adds up
  1,585.00 and says "CAD 1,585.00 is owed in all, but the receivable account holds 1,545.00", and sends the person to
  "Who owes us" for that day, which lists INV-90 twice (40.00 and 45.00). Statements over that day show it too.
- Voiding is the advised way to correct a row, so nearly every company meets this, on the one page meant to prove the
  move-in. Someone who believes it will "repair" books that are right. No money is booked wrongly.
- The list is older code, but until this lane nobody could offer bills brought in from Customize, so the lane opens it.
- Smallest repair: in `readDays`/`historyOf`, a bill brought in and released before the seal (`released_at` in
  `open_item_carry_ins`) ends on the day of its mirror entry (its accounting date), not on the day of the press.
  Assert the "holds the same" sentence after void and re-entry; both tests that void a bill check only the ledger there.

## Smaller points
1. `surface-runtime.ts:7258-7272`: the name search returns one page and `hasMore` is ignored. Where a search matches more
   than one page (about 100), a second customer of exactly that name may be off the page, and the bill goes to the other one
   without "more than one is called"; or a right name is said not to exist. Rare. Repair: if `hasMore`, refuse the
   row in words. Please take it along with B1.
2. `packages/canonical-model/src/engine-transition-moves.ts:128-131`: "a carry-in moves no state across a transition" is not
   what `#carryIn` does; it records draft to open. A workflow on "becomes Open" could start for each old bill (closed in the
   real sign-in today). Declare the move, or say in the approver's sentence that such workflows run. I did not trace a start.
3. `packages/compiler/src/projections.ts:3280 ff.`: the assistant is still told carry-in is "notYetExecutable". Safe, but untrue now.
4. More than 50 bills: the old system's total can only be compared per paste of 50. After a partly refused press the total
   typed before no longer fits the rest; the page should say to clear it.
5. A credit left over in the old system (-300.00, (300.00)) is refused as "cannot be read". Say that credits are not brought in here.
6. `1,200` is read as 1,200.00. That is right for this format and shown in the review; `1.200` and `1.200,00` are refused.
7. The list shows the link "Open bills at the start day" also to people who then get a refusal, and after the start is closed.
8. A correction of an opening count goes the ordinary way: its difference goes to "Stock differences" today, not to 3900.
   It is shown before the press; one sentence on the page would help. Reverse is the exact mirror and is right.
9. Fifty rows with their confirmations may come near the 64 KB limit of a form (`app-server.ts:3038`), above which the form
   arrives empty. By estimate about 55 KB with long demo confirmations. A test with 50 rows would settle it.
10. No test pastes several rows of which one is refused at the press and then pastes the rest again.
11. A supplier's bill later entered the ordinary way under the same supplier number is not recognised as the one brought in.

## Checked and sound (by reading)
- Entry for a bill: 1100 or 2000 against 3900 only, right side, day before the start; refused when sealed, closed, not started
  or of an unusable currency. No revenue or tax line, no order link, so not in "Billed so far" or 28-day billing.
- Twice: the same form sent again adds nothing; two people at once, the second is told; capitals are held; two suppliers may
  share a number. Each bill is its own transaction, and what is refused can be pasted again.
- The yes is bound to record, number and amount. A sum other than the old total enters nothing. Dates only as
  2026-01-31; blank, more than two decimals, negatives refused by row. Archived, unknown and double names refused (but see point 1).
- Opening stock: 1200 against 3900, same day, "Stock differences" untouched, cost required, negative impossible, zero only
  when said. An item that already moved is refused, also between two people. Later receipts average on it. Reverse mirrors it.
- The five restated functions (last text 0299) differ only by the opening branch; no guard lost. Ordinary counts take the old
  route. New SQL is revoked from PUBLIC with a fixed search path; three functions are granted to the runtime.
- Closed in the real sign-in: `declareOpenItemCarryIn` stays behind its own review; `openingStock` opens only through
  the installer. Company B's release digests are unchanged. The approver reads accounts, day, no sale or tax, and who may.
- Controls: every `original` in the changed manifests matches once; none elsewhere still targets the 0299 text.

## For the join
- Migration 0304: whoever restates `stock_check_fresh`, `stock_books_reconcile_movements`, `stock_book_difference`,
  `stock_finish_difference` or `stock_difference_read` must start from 0304, not 0299.
- Shared files: `surface-runtime.ts`, `staff-review-kinds.ts`, `company-rule-pins`, schema snapshot, package.json lists,
  postgres shards 487/488, the `CLASSIFIED` count.
- The branch tip is now feafea539, one later commit that changes only a test; it is not part of this verdict.

Verdict: REVISE
9f646aab289f2eb7a08110bc0b89934ff221f5f2

Round 1. Read: the packet's own commits fcb21a244, 29e686285, 8f1117d00, 4b52eb284, 9f646aab2 and the hand edits of the merge
a53489774. DEPOSIT-HOLD-1 (45e4ef55e) has its own review (ACCEPT) and was not read again. By reading only; nothing was run.
In short: no wrong amount, posting, grant or company crossing found. One defect, in the packet's only product change: the
warning is missing on moves made from a board, and the record says it is there. The fix is small.

## Blocking defect

**B1 (medium, silent). A record closed or cancelled from a board gives no word about the money it holds.**
- Where: `apps/web/src/board.ts:536-556` (`boardTask`, action `choose`) and `apps/web/src/surface-runtime.ts:4410`.
- Why: the board draws its own review page ("Close moves Order 1 from Open to Closed", button "Confirm Close") and makes the
  confirmation grant itself. Its Confirm then arrives with a grant already in it, so the test at `surface-runtime.ts:4410`
  ("no grant yet") is false and `renderConfirmationTransition`, the only place that prints the warning, is never reached.
  `board.ts` does not mention held money, and this packet did not change that file.
- Reachable by clicking: a board of an owner-built record type is an ordinary Customize change (`addBoardViewRevision`), its
  offered moves are the plain lifecycle moves, and every one of those needs a confirmation. Moves with a linked step are safe:
  the board sends those to the record page.
- Scenario: receipt CAD 300, all held for Order 1. The owner adds a board for orders, opens the card, picks "Closed · Close",
  presses Review move, then Confirm Close. Order 1 is closed. No page in that path names the CAD 300.00 still owed back; it
  stays in 2500 until somebody opens the closed order or asks about the balance. The same press on the record page warns.
- The books stay right, so this is not a wrong amount. It blocks because the brief asks for exactly this warning before a close
  or cancel, the loss is silent, and three texts say it is covered: the record's "Not verified" ("a move made from a board uses
  the same reader but was not clicked": it does not use it), the record's Decisions ("on every move of the record"), and
  the code comments on `heldMoneyWarning` ("any move") and `moveHeldMoneyWarning` ("the list or board a move starts from").
- Fix expected: give `boardTask` the same warning (for example a callback from `surface-runtime.ts` that calls
  `moveHeldMoneyWarning` with the board's company and the card's record) and print it, escaped, with the same `data-held-money`
  mark above "Confirm ..." in the `choose` page. No new read or grant is needed. Then correct the record.
- Test that would catch it: a board over a record type with a hold. Post `open`, then `choose` for the closing move, and expect
  "Still booked as held for this record and owed back: CAD 300.00" in the reply; after release and void expect no
  `data-held-money`. `test/postgres/board-policy.test.ts` already has the open/choose/confirm steps. Add one expected-red
  control that drops the warning from the board page.

## Non-blocking notes

- N1. The same gap, less likely to close a record: a move that runs a registered capability with its own review (`showIssue`,
  `surface-runtime.ts:4065`: stock, cost and recognition reviews) passes no warning, and row buttons made for a line's own
  lifecycle run their move with no confirmation page. Cover `showIssue` with the same call, or say so in the record.
- N2. Archiving a record is not a move and does not warn. Worth a line in the follow-ups.
- N3. After release but before void the warning still says "first release the money from the receipt". That part is done by then;
  the record page has the better sentence ("Void the hold to correct the books").
- N4. The warning is read when the review page is drawn, not again at Confirm. A hold issued in between is not named.
- N5. "Back to record" goes back to the page the press came from; from a list that is the list.
- N6. A person who may not read holds reads "could not be shown" on every move of every such record, held money or not. It
  follows note N4 of DEPOSIT-HOLD-1 and errs on the safe side.
- N7. No test covers the warning on a move with a linked step (`surface-runtime.ts:4310`). The record says so; the code is right.

## What I checked and found right

- The amount: the warning counts held plus released-not-voided, which is what the liability carries; whole cents as integers,
  each currency on its own. An unreadable, partial or too long list gives "could not be shown", never a smaller sum or silence.
- Access and company: read through the person's own list query with the company of the page; no new query, permission or grant.
  Text is escaped. It never refuses, so nobody is locked out, and a failed read cannot stop the move.
- The merge by hand keeps the base's three sentences and row statuses; the `heldTotal` split changes no figure.
- The journey: each business step is a press or a typed field in the page. Apart from the two named hosting debts I found no
  SQL write, direct request or fixture record. The database is read once, at the end, after the pages. The figures add up:
  300 = 80.05 + 219.95; receivable 0, liability 0, Bank -219.95, Undeposited 300.00, Revenue 80.05.
- The two "refused" steps look for the page's sentence and that no review page came, and the trial balance is read after them.
- No migration, permission or grant in its own commits; no industry word in its runtime code; no tax, income or currency ruling.
- Release and void staying two confirmations is explained and matches the brief ("if it needs a new one, list it").

## Controls

- All five are genuine by reading. Each `original` occurs once here and in a trial join with BATCH-252, and so do the other
  entries that point at the same files. The two review controls say truthfully that they remove the review step only.
- `close-hides-held-money` proves the sentence, not that a page prints it. The journey proves that for the record page; nothing
  does for the board (B1).

## Join notes (trial join with origin/packet/BATCH-252 at 322a6f4b9)

- Conflicts: `package.json`, `scripts/run-matrix.sh`, `test/helpers/owner-clicks-designs.ts`. In the last one keep the batch's
  `saveAndSend` (already exported, with a fourth optional argument); this packet's three-argument calls fit it.
- Shard 189 is taken there by `staff-upgrade-settles`; 189 to 195 are in use. `surface-runtime.ts` merges by itself.
- The fix for B1 touches `board.ts`, which no other text of this packet touches.

## Not verified

- Nothing was executed: not the journey, the five controls, the typecheck or the 455 s and 239 MB figures. B1 is from the code
  path, not from a browser.
- Whether the journey fits its shard's time on GitHub's runners (estimate 600 s).

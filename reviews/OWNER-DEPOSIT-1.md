Verdict: ACCEPT
235307bf873ff5a0b9bfb66a2a7751a06a922260

Round 2. Read: the four commits after 9f646aab289f2eb7a08110bc0b89934ff221f5f2 (a5a6253f8, 56ef61609, 79a84f3e1, 235307bf8), the
move paths around them, and a trial join with packet/BATCH-253 at 64b706de5. By reading only; nothing was run.
In short: B1 is closed at its cause, its new test fails without the fix, and the fix blocks or skips no refusal. No blocking defect.
Moves in four other places still say nothing about held money. The record names them, as the ruling allows.

## B1 (a move from a board gave no warning): closed

- Cause: the board draws its own review page. `boardTask` (`board.ts:436`) now takes the warning as a required argument and prints it,
  escaped, above Confirm on the `choose` page (`:550-553`). It comes from the same `heldWarning` as the record page
  (`surface-runtime.ts:3930`), so sentence and sum cannot differ between the two. A caller that forgets it does not typecheck.
- Right record and company: the card's record ID was read in the board's company before the warning is asked, and both sides
  take the same first company from the address. The board's list carries no holds itself; the helper takes them from the
  record page's definition in the release, not from what this person may open, so it is not lost in silence for lack of a right.
- Test: `board-held-money` posts open, choose and confirm: CAD 300.00 named for Close and Cancel while held, still named after
  release, nothing after void, and Close then goes through. On the old code the first check fails, with the message the control declares.
- Control `board-hides-held-money` is genuine: it removes only the board's call; the text occurs once, here and in the trial join.

## Every way a record can move or close

| Way | Warning |
| --- | --- |
| Record page, plain move | yes (`surface-runtime.ts:4432`), clicked in the journey |
| Record page, move with a linked step | yes, for the record pressed (`:4312`); no test |
| Record page, operation with its own review | yes, new (`:4098`); no test |
| Board, plain move | yes, new; tested by posted forms, not clicked |
| Board, move with a linked step | the card links to the record page, which warns |
| List rows, Today, bulk bar | cannot move a record: they only link, or select rows |
| Tasks and pop-up buttons on an owner-built record | cannot move it: the generated ones book, clock, bill or take stock |
| A line's row buttons | move the line only, and money cannot be held for a line |
| The second record a linked move also moves | **no**, named in the record |
| The assistant's plan | **no**, named in the record |
| The approver's page | **no**, named; the person who then makes the move is warned |
| Archiving | **no**, named (not a move) |

Money can be held only for owner-built records that are not lines, invoices, receipts or stock slips (`heldRecordTargets`), so the
shipped "Place order" Task and "Save and place" are out of reach.

## The amount and who sees it

- Unchanged sum: issued holds, held plus released-not-voided, whole cents, each currency on its own; drafts and void holds are left out. An
  unreadable, partial or odd list gives "could not be shown", never a smaller sum and never silence.
- Read through the person's own list query in that company. No new query, permission, grant or migration. A person who may not
  read holds sees no figure.
- The new words after release ("first void the hold, whose money is already released") are true; with one hold held and another
  released, it asks for both steps, which is also true.

## Nothing that refused before is skipped

- Board: ticket, permission, changed-card and state checks all run before the warning; `confirm` is untouched. The grant is made as
  before. A failed read of the holds becomes the "could not be shown" sentence and cannot stop the move.
- Own review: the warning is asked only after `prepareIssueConfirmation` succeeded, so each refusal keeps its own page.
- Moving `heldWarning` higher in the function changes no other path.

## Non-blocking notes

- N1. The assistant and the linked second record are the two silent ways that matter: a person can approve a plan, or press a move
  on one record, that closes another record still holding money. Books stay right. Worth a small packet soon, not only a follow-up line.
- N2. `showIssue` warns on every reviewed operation, not only moves; the plain path tests `operation.transition`. The words
  "If this closes or cancels it" keep it true; at worst it is noise.
- N3. No test for the warning on a linked-step move or on an operation's own review. One dropped argument there would go unseen.
- N4. Still read when the page is drawn, not at Confirm (record's follow-up). Same on the board.
- N5. The comment above `heldMoneyWarning` has one over-long line; cosmetic.
- N6. A signed-in owner cannot publish a board today; the board is not in the staff review's list, here or in BATCH-253. So B1 was
  reachable only through the local application, as the record now says.

## What an integrator must watch (trial join with BATCH-253 at 64b706de5)

- Conflicts in four files: `.github/workflows/ci.yml`, `package.json`, `scripts/run-matrix.sh`, `test/helpers/owner-clicks-designs.ts`.
  Regenerate the first three with `regen-shared`. In the last keep the batch's `saveAndSend` (fourth optional argument).
- `board.ts` and `surface-runtime.ts` merge by themselves, and the result is right by reading: one `heldWarning`, above the board branch,
  passed in all four places. After the merge check that `boardTask(context, submission, heldWarning)` is still there and that
  `heldWarning` is defined once. If a later piece takes "its side" of that block whole, the warning goes away; the typecheck catches it
  for the board, but NOT for the last optional argument of `renderConfirmationTransition`.
- Shard 189 is `starter-install` (720 s) in the batch, and `owner-clicks-deposit` (600 s) also says 189: together too long for one shard. Give the
  journey a free one. 200 (`board-held-money`) is free in the batch and on every packet branch I could see.
- The batch adds a page that asks for approval of a move (`renderMoveApproval`). It does not name held money. The mover is still warned
  on the confirmation after approval. Add it to the record's list, or pass it the same sentence.
- Run after the join: `board-held-money`, `owner-clicks-deposit` (its shared helpers changed much in the batch), `staff-held-money`,
  `board-policy`, unit `customer-credit-hold`, and all six controls. All six `original` texts occur once in the joined tree, and so do
  those of the other controls on `board.ts` and `surface-runtime.ts` (34 entries checked).
- LINKED-STEP-MOVE-2 and SIGNED-MOVE-1 are not in the batch yet. Both make records move from somewhere other than their own page: check
  them for this warning when they join.

## Not verified

- Nothing was executed: not the new test, the six controls, the typecheck or the times and sizes in the record.
- The board page and the two new sentences were not seen in a browser. The joined tree was read, not built.

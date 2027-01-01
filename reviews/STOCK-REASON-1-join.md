Verdict: REVISE
42b3ab011ed2a0b623f13f146ac6050cd43b9479

For the owner: joining this with batch 307 lost nothing and opened nothing. What the page tells you about a company you add is true. One safety test about stock went blind in the last change; the program itself is right, and the cure is one word in two places of a test.

Read by git only, nothing run: the merge 9fee2d996c and every commit after it. Batch 307 itself was not read.

## Musts
- **M1. The control `stock-add-unasked-is-not-read` cannot turn red any more.** It proves that a reason sent for a box that was not drawn never reaches the stock document. Its two tests (`test/postgres/stock-add.test.ts`, lines 350 and 689) send `THEFT`. No list of the design offers `THEFT` (`app.authored.json` has DAMAGED, FOUND, LOST, COUNT_ERROR, SCRAP, OPENING, RELOCATION). Since 5d5274e18 `listedReason` drops what is not on the list. So with the control's replacement in place the reason is still empty, the paper says "Added", and both tests stay green. 42b3ab011 made the text of the control fit again, not its proof.
  - **Cure:** send `SCRAP` in both places, and look for `SCRAP` instead of `THEFT` in line 380. Not FOUND, DAMAGED or LOST: the helper `notSaidBefore` knows those, and the named message would not come. With `SCRAP` it expects "? SCRAP", finds "Scrap", and says "the document holds what the review did not say", as the control names.
  - Run the control once and see both tests red. Only this difference has to be read again.

## Shoulds
- **S1.** `stock-add-books.test.ts`, line 78, sends `THEFT` too, where nothing is asked. `SCRAP` there as well, for the same reason.
- **S2.** "How a new company begins" in `composition-root.ts` (beside `adjustmentReasonRequirement`), in the comment of `0512` and under "The trap" in the record is now true of a customer's first company alone. The page and the first line of the record say it right.
- **S3.** The record still says that `calendar-set-opens-no-other-act` names `0499`; it names `0513`.

## What was compared and holds
- **`staff_act_opened` (0513)** against the newest text before it (0500): the same, with `addStock` and `takeOffStock` added. All four names of 307 are there, each still needs its own opening, and the check for other closed parts stands. `STAFF_ACTS_OPENABLE` has the same six in the same order. No migration between them or after states it again. Nothing opens by the migration.
- **`provision_inventory_scope` (0512)**: the newest text before it is 0073; 0479 only names it. 0512 takes out the one comparison and stops if the text is another. Every other setting is still compared.
- **Rights:** the picture of the database differs from 307 by the check on `stock_part_switches`, those two functions, and the two new functions with their right for `north_star_runtime` alone. No other grant.
- **The other places settled by hand:** the forms, the titles, the set of buttons, the installer's page, `withinPress` beside `mayJoinRecordWrite`, and the front page of Customize with 307's upgrade panel and step back. Both sides are there.
- **The page is true:** 0502 copies this setting from the oldest row. The switch and the start leave `updated_at` alone, so that stays the first company. A write that makes a company and the switch wait for each other on the live version.
- **After the merge:** the columns are the same ones, read by another helper, and the rest of f563e0c1d is names. A reason that no list offers is refused in words, also at the yes. The new refusal sentences name the right boxes.
- **The other changed tests are no weaker:** the company without its stock row is made by taking the row away, since 0502 makes one; the second company in `stock-reason-versions` gets its row from the real write; a new test shows a company beginning as the first. The moved controls of CALENDAR-SET-1, OPEN-FOUR-1 and STOCK-REASON-1 name lines that stand once and can still turn red.
- **RULE ZERO:** nothing new is drawn or named by these commits.

## Not checked
- Any run. `packet/BATCH-307-cure` has one commit more (bec1ce1b09, one test) that is not in this branch. 0512 and 0513 get other numbers at the join of 309: the controls that name them have to follow.

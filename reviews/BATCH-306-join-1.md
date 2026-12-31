Verdict: ACCEPT
149348a4a6be83ff954638a21a0965f541259653

The join BATCH-306 against BATCH-305 at d2b7d34e66, by git only; no suite was run. I read d722f4ba7e whole, as the handoff says. The branch then took the cures of 305 in, so I read that difference too (three files: one line for the secret scan, two named savepoints, one line of a record) and give the verdict for the newer commit. The pieces have accepted reads of their own; I read what the join made of them. The gates of the record were not filled in yet and are not covered.

## Musts
None.

## Shoulds, nothing waits for them
1. **A company that the ledger has never seen still reads of books at a step that books by a rule.** `platform.books_first_day_of` (0504) ends early where no row of `ledger_companies` lacks a first day. A new company has no such row until something of it touches the books; `posting_rule_step` makes one, but the refusal takes it back. So in a business whose first company has books, a second company (which works at once since COMPANY-2), or a business where no company ever had a row, gets no answer, and the program then speaks as if there were books: a missing account, rate or date is told before the first day, in words of the books. Whoever may set the books up reads "Ask who set it up." instead of how to begin. Nothing is booked or opened by it. `books_first_day` beside it has thought of this case. Cure: take the early end off, or let it hold only where every live company has a row with a first day; test a second company with no row. Until then the record's sentence "a company without a first day of its books reads nothing of books" is not true for it. By reading, not pressed.
2. **The two pieces about approving meet in one place that no test walks: the owner, when stuck, says yes to a version that was answered.** `staff-owner-answers` stops before the verifier records it, and its comment says the verifier refuses every answered version. Since ANSWERS-SIGNED-1 that is no longer so. Let it go on until the version is live, and correct the comment. This belongs before answers open; today they are shut.

## What was looked at
1. **The merges.** I made all eight again with git. Beside new numbers, lists, shards and counts, the hand changed only the records, one line break in `customization-service.ts`, the paragraph of `staff-signin.md` and two files of controls where a conflict was settled. In that paragraph both sentences stand: the owner when stuck, and the verifier that makes the text again. No file and no line of a piece or of 305 is gone.
2. **The migrations.** 0503 to 0506 are byte for byte the texts of their pieces.
   - Stated whole: `staff_release_target`, `staff_own_approval` and `staff_upgrade_made_by` were last stated in 0481, `staff_storage_plan_waits` in 0223. Nothing between changes them, in place either, so nobody's line is lost.
   - Changed in place by 0506: four functions, none of them touched by 0498 to 0505. The migration stops if a text is not found once.
   - 0506 asks `program_guard_tables` after its table, and no later migration makes one.
3. **The picture of the database.** 20 functions new, one gone, eight changed. Each is the same as in the picture of its own piece. One table, two columns. No login has a right on the table. Six functions may be called by a login: four by the pages, two by the login that records approvals. That is the owner's list exactly; no new login, role or clock.
4. **The two pieces about approving, together.**
   - An owner when stuck goes through the same verifier, which makes the text again from the rows; the exception adds no word to that text, so the two cannot disagree. `staff-owner-when-stuck` goes that way until it is live.
   - Whoever gave the answers counts as a maker, at the review and at the approval row.
   - The new "not recorded, and why" can only say no. It is written after the approval was rolled back, waits for the same session row, and leaves a receipt that is there alone. So it can neither undo a yes nor cover the older word "waits for another approver".
   - Terms that change in between raise a plain database error, which is not taken for "refused for good": safe, and told late, as the record says.
5. **305 beside the new text.** Nothing in 305 after the base of ANSWERS-SIGNED-1 changes how a review is worded or approved, so the verifier leaves nothing out.
6. **ADOPT-1 beside the standing yes.** 0498 does not change the three checks that 0506 changes. No page, button, assistant or program names the two new functions.
7. **What was closed.** Both triggers `upgrade_answers_closed` stand. The one thing that opens is the owner's approval when stuck; the owner's words and the worst it could do are in the record.
8. **Controls.** All 10,355 texts that a control changes stand exactly once in their file. The files and test names of the new and renumbered ones are there. The one that is gone, `oo-1-adopt-confirmed`, watched a way that no longer exists; `oo-1-amount-confirmed` stands in its place.
9. **Shards.** 1 to 907, each once in `ci.yml`, `package.json` and `run-matrix.sh`. All eight new database tests name a shard.
10. **What the joiner wrote.** The answers for the six tables of the standing yes hold against 0498: a record that was merged away is archived, so the act is left to a person; the counters, the stops and the checked versions name no record. The record of 305 is the one of 255bfba8b5, to the letter.
11. **The cures of 305.** The line for the secret scan names one line of one commit, an invented number in a test. The two savepoints are what they are said to be.

## Rule zero
Kept. No migration, page or program names a type of record, a trade or a page.

## For the owner
The list in the record is complete. Two things are felt from the first day: an owner may approve our new version where everybody who can approve made changes in it, and a yes that cannot be recorded says so. Answers and older papers stay shut.

## Not checked
Nothing was run: no suite, no control, not the picture of the database against a real one, no browser.

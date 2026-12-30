Verdict: ACCEPT
15749a4f5b280b82e0a1f873904e0a0d7a0f688e

BOOKS-PARTS-1, the end of slice 2. Read by git only; nothing was run here. Every "green" below is the lane's own word, and the batch's full run is the proof.

## Musts
None.

## Shoulds
Should 1 costs a red nightly run if it is left, so do it in the join at the latest.

1. **Three older controls no longer turn red.** Slice 2 moved or removed the tests that caught them. The quick check only looks whether the source text is still there, so it stays green.
   - `test/evidence/ACCOUNTING-WIRING-2.expected-red.json`, `bank-review-pages-one-state` (money). It takes away the refusal at `packages/postgres-provider/src/bank-completion-review.ts:506`: a later page of a reconciliation is not shown when the items changed since page 1. The check for it is gone from `bank-reconciliation.test.ts`, so no test holds this guard now. Cure: a test in which the items change between page 1 and page 2, named in the control.
   - `test/evidence/SIGNIN-CARE-1.expected-red.json`, `care-close-says-why`. It changes the Task's branch (`apps/web/src/surface-composition.ts:9362`), but `staff-reversal-by-hand.test.ts` now closes by the button, whose words come from `closeWaitsFor` (`packages/postgres-provider/src/company-act-step.ts:106`). Cure: point the control there.
   - `test/evidence/LEARN-1-S2.expected-red.json`, `learn-tour-sends-to-record-without-one`. Its named test was deleted from `test/unit/learn-tour.test.ts`; the rule in `apps/web/src/guide-tour.ts:104` still stands. Cure: bring the test back with a Task that still exists (archiving a company), or take the control off.
2. **One refusal names a way out that is shut.** A place on a page holds 32 buttons (`popup-actions.ts:51`) and the older page needs 24. A company of before with nine or more own buttons there reads "Take buttons off it, or choose another page" (`packages/customization/src/engine-part-plan.ts:179`). While its new version waits, both are refused (`customization-service.ts:3909`). Nothing is lost or half changed, but it cannot go on by itself. Cure: also let a change through that only takes buttons off that page, with a test of nine own buttons. Due before the first company of before is upgraded, so with the review that opens the kind.
3. **Tell the owner plainly:** until the kind is opened, a NEW company in the real sign-in has none of the 24 acts of the books: no books start, accounts, month close, bank or stock accounts. Today it has them all. Adding the buttons one by one is closed too. The record says only that it "cannot add the books by itself".
4. **The bank review asks for a box that is not there.** Shown by the button it still says "type page 2 for the next" and "Type page 1 to start the review again" (`bank-completion-review.ts`). The button has no page box and shows all pages. Wording only.
5. **No control takes the upgrade guard away** (`actsThatGoSentence`, `packages/customization/src/acts-that-go.ts:80`). `books-parts-older` should turn red without it, but nobody has shown that. Add one.

## The shoulds of the last read: all in
- All 24 acts and the four statements, before, while waiting, after, and gone back once: `books-parts-older.test.ts`, for an unchanged and a changed company. On the new version each act stands exactly once and the old Tasks are gone.
- A part whose due work nobody can tell: a test fails when a source in `clock.due` has no reader. At run time such a source would still be passed over silently; the test is what holds it.
- The acts that stand twice between "Keep these buttons" and the new version: said in the form and in the record, and tested.
- The record: gates, status and the owner's block are filled in.

## Checked and found right
1. **Upgrade.** The old page's Tasks could never be renamed, moved or removed by a company, so nothing of its own is lost there; its other changes are replayed. "Keep" lets through only the waiting parts on exactly their page. It writes no permission. A company that cannot be carried is refused whole, in words.
2. **Taking a part off.** It says what stays, what waits and what goes on by the clock, with number and sum, the latter only to who may see journals. A due reversal is still booked.
3. **An act that is not placed** is refused by the page, by its address and to the assistant, and is absent from the assistant's list. One that is placed asks its own right again at the press. This code is unchanged since it was accepted.
4. **The real sign-in.** `declareEnginePart` is closed there, and so is adding an engine's button alone. What the record says is true; should 3 completes it.
5. **RULE ZERO.** No screen or general engine names a part, page or act of the books. The names stand in the engine's own module, in the ready-made set and in examples of the change kind.
6. **Release and lists.** The names of the three release files match their contents. The older release is unchanged and the new one follows it. The CI lists hold the same 859 PostgreSQL suites as before: none missing, none twice.
7. **The packet's own eight controls.** Each finds its source text exactly once and its test exists.
8. **Old buttons in tests.** I found no test left that presses an old Task without the helper that translates it.
9. **Published texts.** No names of people, other products or private projects in the changed files.

**Not proven here:** the lane ran 119 PostgreSQL files, and on the last code only its own five again. About 320 files can reach these acts.

## For the owner's list
New rights, logins, SQL functions, tables, migrations: none. Still closed: the kind `declareEnginePart`. Two consequences in the real sign-in until it is opened: a company of before stands still, and a new company has no books (should 3).

## For the joiner
- **Heads.** Everything that stands on this packet takes 15749a4f5b; none has it now.
  - BOOKS-EASE-1 (3200504ea0): one conflict, `test/postgres/books-parts-older.test.ts`. Take this packet's version; it reads the names from the catalogue, so new labels work. That lane's own open musts stay its own.
  - BOOKS-START-1 (44dcc6d9f3): conflicts in `ci.yml` and `test/helpers/staff-kind-fields.json`. Keep both sides, write the lists by program. Its own open must stays its own.
  - CURRENCY-1 (9c7834d61c) stands on 6d55fb11a6 too: conflicts in `ci.yml` and the pins of `rows-pages-replay.test.ts`.
  - BATCH-290 (589bc600bc) and BATCH-291 (238eff9b80) hold nothing of this packet yet: 30 and 33 files conflict.
- **Release: two entries, not one.** Batches 290 and 291 made the one shipped release anew. Keep theirs as the older entry and append the one with parts as the next. If it is made anew as a single one, no older design with the Tasks is left and `books-parts-older` has nothing to upgrade from.
- **Words of batch 290.** It changed the text of the Task "Set up stock accounting", which is gone here. Carry that text into `setUpStockBooks` in `books-acts.ts`; do not lose it with the conflict in `workspace.ts`. Its new sentences that send people to "the company page" must use `buttonNamed` or `whereButton`.
- **Conflicts that need thought, not a program:** `step-button.ts`, `ai-draft.ts`, `apply/shared.ts`, `patch.ts`, `targets.ts`, `workspace.ts`, `release-repository.ts`, `request-runtime-view-service.ts`, `step-engines.ts`. Pins, digests, part pairs, kinds, reachability, unit times and CI lists: by program.
- **Numbers.** Suite 859 is taken in 290 (up to 872) and 291 (up to 877), also by the two lanes above; give new ones from 878. Reader 293 and assistant reader 6 are free.
- **Before the full run,** run these alone: the five `books-parts` files, `first-stock` and `first-stock-moved` of batch 290 (stock set-up on a design with parts), `customization-upgrade`, `learn-guide`, and the three controls of should 1.
- The record names `owner-clicks-purchase` as red before this packet and `owner-clicks-part-purchase` as stopping at the same line. Not checked here.

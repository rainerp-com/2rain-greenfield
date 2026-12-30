Verdict: ACCEPT
3d2bd0e1d5c8d8a7e96d9183803f2dadd2993e43

Read with git only: `git diff 06f115299b 3d2bd0e1d5` against the six pieces and against 291 to 293. Nothing was run. The accept is for the join as it stands before 294; the merge of 294 is judged separately.

## Musts
None.

## Shoulds
1. **The order of two reader numbers was turned round.** `packages/canonical-model/src/popup-actions.ts:48-51` and `:1272`. In BOOKS-EASE-1 a full page was 293 and a question picked from a list 294, so `engineButtonReader` could answer "picked" first and stop. Now full page is 313 and picked is 312, and the function still answers "picked" first. Case: a page with 25 buttons in one place, one of them with a question picked from a list, is recorded for reader 312 although it needs 313. It harms nobody today, because no version of the program knows 312 without 313. Cure, in the final numbering: full page below picked, or let the function return the highest number that applies. Add one test: a full page with a picked question.
2. **A list of a part that is not placed is still offered for a first page or a page of the company's own, and leaves them without a word.** The join closed this for numbers in the menu (`menu-count.ts`, `countChoices`) and for "ready before". `firstPageChoices` and `ownPageChoices` (used in `customization/src/change-kinds/declare-first-page.ts:107,153`) do not ask `unplacedThings`. Case: the page "Office" shows the list Journals; somebody takes the part "Books" off; the compile passes, the list is gone from "Office" (`shownPart` in `surface-runtime.ts` returns null), and the words before the yes do not name "Office". Nothing wrong is shown and it comes back with the part. Cure: leave out what is not placed from the choices, and name the pages that lose a part in the sentences of `declare-engine-part.ts` (by `restsOnPage`). First pages had this in the accepted piece already; pages of the company's own came in with the base.
3. **The money test of the join goes one way only.** `test/postgres/batch-295-cost-on-one-job.test.ts` puts the rates straight into the table and never takes back. Add one case where hour rate and wear meet and the thing goes back (own equipment back to stock, or a finish undone), with the rate put in by its own door.
4. **Record.** Still to be written: final migration and reader numbers, Status, which suites were not run here, and that `labour_rate_about` is dropped.

## Answers to 1 to 6

**1. Functions stated by more than one: none lost.**
- 0426 to 0429 are byte for byte the migrations of the pieces, and none states a function of another.
- They state 17 older functions anew.
  - 0428, by word replacement, 9: `fixed_asset_preview`, `fixed_asset_depreciate`, `fixed_asset_dispose`, `fixed_asset_review`, `fixed_asset_register_rows`, `fixed_asset_register`, `ledger_apply_fixed_asset_register`, `own_equipment_plan`, `own_equipment_book`.
  - 0429, whole, 8: `cost_hours_keep`, `cost_hours_of`, `cost_now`, `labour_cost_for_record`, `labour_rate_facts`, `labour_rate_said`, `labour_rate_apply`, `labour_rates_for_record`.
- No migration from 0408 to 0425 (291 to 293) creates, replaces or word-replaces any of the 17, so the text each piece was read against is still the last one.
- `staff_member_closed_part` and `staff_part_waits` are stated by none of the four. The last texts of the base (0415; 0416 with 0419) stand whole.

**2. Money: right as far as reading shows.**
- No new way to post. Wear, own equipment and cost go through the posting functions that were there, with their check of debit and credit and of the closed month.
- A change of wear touches only months that are not booked.
- The close: the lists are asked before the yes and again in the press, and the database refuses at commit a close whose lists were not asked. The yes covers exactly the open rows that were shown; another row meanwhile is refused.
- By hand: 2 h x 40 + 1 h x 25 + 345 = 450.00. Falling 60 % over 24 months: 12 x 22.50 + 12 x 15.00 = 450.00.
- COST-LATER-1 is not "a cost that comes later". It is "a hidden cost stays hidden" and books nothing. So only COST-RATE-1 and WEAR-1 meet on one record: the rate goes into the cost of the thing once, wear is worked out from that cost. A rate put right afterwards moves neither. Taking back: read only, see should 3.

**3. Rights: exactly what the pieces brought.**
- No role, no login, no right on a table for any login. Five new tables that no login reaches, three columns, 30 inner functions nobody may call.
- The runtime login may call exactly five new functions: `ledger_account_list`, `ledger_intercompany_steps`, `ledger_bought_things`, `ready_before_keep`, `ready_before_past`. The owner's table names the same five and is right.
- `ready_before_past` does not itself ask for the right to the records; its block does (accepted with the piece).
- Real sign-in: `declareEnginePart` and `declareReadyBefore` are closed as whole kinds in `STAFF_KINDS_AFTER_OWN_REVIEW`, so they need no row in the three lists for parts. The new parts of a button hold only for `kind=engineAction`, which is closed already. The wider `by` of the hour rate is in a closed kind. Nothing that was closed is open.

**4. Texts joined by hand: no line of protection or behaviour lost.** Lines of a piece that are not in the tip are all explained: new numbers; labels of BOOKS-PARTS-1 that BOOKS-EASE-1 replaced; shorter purposes for the first call; lists made anew by program; two buttons with one effect made one; the first words of the stock accounts carried to `books-acts.ts`; texts of Tasks that are buttons now.

**5. Numbers: provisional.** Migrations 0426 to 0429; readers surface 312 and 313, operation 313 and 314, agent 6. All but agent 6 collide with 294, see below. No function is stated by both batches.

**6. Controls, first call, record.**
- Every control's original text stands exactly once in its file; no missing file, no name twice. The three older controls named in the last read of BOOKS-PARTS-1 are cured. The join's own two controls quote lines that stand.
- First call: the record says 68 bytes are left of 16,384. I could not count it.
- The record's counts of functions, tables, columns and numbers agree with the difference. Gaps: should 4.

## For the merge of 294
Seen at e57bcda86d (after 0a51e8a756 only its record changed).
1. **Migrations** 0426 to 0429 become 0434 to 0437, with every control and comment that names one (WEAR-1, MADE-COST-1, LABOUR-COST-2, COST-RATE-1, CLOSE-LIST-1, BOOKS-EASE-1; `expected-red-live-target.test.ts`; "(0426)" in `accounts-source-read.ts`) and the records.
2. **Readers.** 294 has surface 312 (amount words) and 313 (file layout), and operation 313 to 316. So here: full page 314 and picked question 315, in this order (should 1); rate by any field 317 and ready before 318. Agent 6 stays.
3. **Functions.** None is stated by both. 294 states `bank_*`, `ledger_own_money`, `ledger_entry_planned`, `ledger_mirrors_complete`, `connection_*`, `outside_*`, `staff_member_closed_part` (last in 0432) and `staff_part_waits` (word replacement in 0429 and 0432). Nothing in 0434 to 0437 may state the last two again.
4. **The close waits for `bank_source_not_matched`**, which 294 states anew. Run `ready-before`, `ready-before-clicks` and `ready-before-doors` with both together.
5. **The bank's acts are buttons here** (`books-acts.ts`, `books-act-asks.ts`). Whatever 294 changed in their Tasks, forms, reviews or words has to be carried there, or it is lost without a conflict. In `step-engines.ts`, `step-button.ts`, `component-registry.ts` and `surface-composition.ts` keep `waits`, `past`, `ticked` and `letters`.
6. **Hidden costs.** 294's memory of choices and "a field changed" may keep a copy of an amount. Say for each in the list of COST-LATER-1 (`WRITING_KINDS`, test `design-writes`) whether it does.
7. **Menu numbers.** The last cure of 293 (89f8447c15) comes in with 294: keep both sides in `menu-count.test.ts`.
8. **By program, not by hand:** count of tables, database picture, count of controls, recorded pages, pairs of parts, pins. The first call has 68 bytes before 294's kinds: shorten purposes, never the limit.

## What I could not check
- Anything that needs a run: tests, controls, compile, the size of the first call.
- The pieces themselves (accepted), and the generated releases and recorded pages line by line.
- 294 beyond its migrations, readers, functions and a dry merge.
- Commits after 3d2bd0e1d5 on the branch: two, and they carry only messages for the lane, no change to a file.

Verdict: ACCEPT
9fd170163989d2717d9d38e78e2289b4d668007a

Second read of OUTSIDE-1-A5: the difference 50a86e6b38 to 9fd1701639, with git only. Nothing was run. "Read" means read in the code, not measured.

In short: the must is gone, in the database and in the program. The cures open nothing, widen no right, and make no second record.

## Musts
None.

## The must of the last read: gone
- **Database.** `staff_part_waits` stands whole in 0420. Compared line by line with 0416: nothing lost, the row of 0419 (`approvalSteps`) is in, and the rest is only added. The five new parts wait in a set, whatever is opened.
- **Program.** `onNoForm` has the same five.
- **So that it does not come back.** `closed-in-sets.ts` walks every closed part of every kind that a ready form writes, through the program (`closed-parts-kept`) and through `staff_change_admitted`, with nothing and with everything opened. What stays open in a set stands on two short lists, each with its reason.

## Did a cure bring a new fault?
- **Fifteen older parts now wait inside a set too.** That could have closed a ready form that works today. I looked for each part in the makers of the ready forms (linked document, booked record with contract and price rule, boxes on a type, refund): none writes one. The approval with "stages where Take works" does write `beforeApproval`, but on another kind (`extendLifecycle`), which the new line does not name. A set opened by name was refused for these parts already.
- **A press sent again.** An answer without a partner no longer refuses; the first partner is put in its place only so that the input can be read (`becomes`, third argument). It cannot reach a record: this happens only when the receipt of that very press is there, and then the create answers from the receipt. Were the receipt gone in between, the check under the lock refuses, because no reading of the lines was kept. So nothing is made twice, and nothing with a wrong answer.
- **Lines left behind** are no longer counted on a retry. The retry then says nothing of them, which is right: today's lines are not those of the press.
- **One look-up of a line table** (`linesOf`) in place of three. All three questions still ask for customer, environment, company and "not archived". No record of another company can be reached.
- **The approver's text.** "From into which field" comes only with one of the new parts. A button of before keeps its words; one such sentence is pinned in full.
- **Reader rung.** Now also asked for a date with a time on a button that makes one for each line or linked record, or has its own line. Main refuses such a button, so no live design changes its number.
- **No new function, table, login, right, grant or setting.** Two functions changed; both only close more.

## Tests and controls
- `button-lists-edges` proves what I missed last time: a line added and taken away between the readings; an older button refused once, then pressed again; a retry after the answers changed; one bad record among the linked ones; a list of steps that goes on, and one that fails; taken back and pressed again; the hour that comes twice; a person with the button and no right on the lines; money, units and stock in two lists. All on made-up types.
- The two new controls each take out `moreLines` in one place. The walk then names exactly that part: red for its own reason.
- All 23 controls that now point at 0420, the moved `dfs-line-company-dropped` and the others of this piece find their text exactly once.
- `as-closed-sql` now changes a plain function text, so leaving the list of controls nobody can classify is right.

## Is the record true?
Yes, as far as reading can tell: two changed functions, fifteen older parts (counted), twenty names red before the cure (the fifteen and the five). It says honestly that nobody could get through before, and which controls were not run again.

## Shoulds
1. **The retry has a test but no control.** The record says the test is red without its cure; no line in `OUTSIDE-1-A5.expected-red.json` proves it later. One control on the third argument of `becomes` would. Not worth a round.
2. **The hint in the test of closed parts** should also say that a new kind of a ready form belongs in the walk (`SHAPED` in `closed-in-sets.ts` is written by hand). Only when the file is open anyway.

## What I could not check
Nothing was run: no test, control, browser or CI. That the forms' own journeys stay green after the fifteen older parts is the record's word (40 PostgreSQL files) and my reading of the makers. The full run at the join proves it.

## For the joiner
Main is b8ffbb94cf (batch 292). Looked at too: BATCH-293 at b43708edd1, BATCH-294 at cd771c2988, BATCH-295 at 0ba1cfa805. These three still move; look again on the day.

**1. The migration: the one place where the join can open something.**
- 0420 is taken on main (`count_speed`). BATCH-293 goes to 0425; BATCH-294 and BATCH-295 both start at 0426, and BATCH-294 goes to 0433. Take the number after the last one that lands before this piece.
- This piece states **both** functions whole. BATCH-294 changes both: `staff_member_closed_part` whole in 0428, 0429 and 0432; `staff_part_waits` in place in 0429 (`declareMatching` with `byItself`, `guardMove` with `bankMatched`) and 0432 (`words` on a paper, `guardMove` with `unchangedFor`, `saveListView` with `fileLayout` or `fileOnce`).
- If this piece lands after BATCH-294 with today's text, **those parts open again without a word from git**: there is no conflict, and the last text wins. Build both functions from the text on that day, and add only: in `staff_member_closed_part` the five rows; in `staff_part_waits` the block for `declareDocumentGeneration` and the block of older parts.
- `staff_part_waits` stands whole in no file after a change in place. Take 0416, the row of 0419, then the rows of 0429 and 0432 (or read it from a migrated database).
- If this piece lands before BATCH-294: its two changes in place look for the line "LINK-DAYS-1: a customer link that stays open for days." once. It is there once, so they go through. But the whole texts in 0428, 0429 and 0432 then need the five rows of this piece.
- Afterwards compare the two functions in the schema picture with both sides: every row of each must be there. The new walk finds a lost row only for kinds that ready forms write; `declareMatching` and `saveListView` are not among them.

**2. The program's list** (`staff-review-kinds.ts`) goes together by itself with main. With BATCH-294 check that `onNoForm` keeps both its rows and these, and that `words` stands in `STAFF_PARTS_CLOSED` and in `onNoForm`; the walk asks for it. As they stand today git joins this file rightly by itself.

**3. The reader number.** 309 is taken on main (`MENU_COUNT_SURFACE_READER`). Taken after it: 310 to 312 in BATCH-293, up to 316 in BATCH-294, up to 314 in BATCH-295. Give `DOCGEN_LISTS_SURFACE_READER` the next free one; git shows no conflict here either. It also stands in `line-host.test.ts` and `reader-rungs.ts`.

**4. Controls.** 23 point at 0420 and go with the new number, and `a5-chosen-lines-closed` and the other rows of `staff_member_closed_part` with them. BATCH-294 moves many of the same ones to 0432, so they conflict; each must point at the migration that has the **last** text, else it changes a text that is stated again later and never turns red. The new rows of 0429 and 0432 lose their own controls' target if this piece states the function after them: move those too.

**5. Conflicts git does show with main:** `.github/workflows/ci.yml`, `package.json`, `scripts/run-matrix.sh`, `test/architecture/expected-red-live-target.test.ts`, `test/fixtures/company-rule-pins.json`, `test/helpers/reachability-producers.ts`. With BATCH-294 also the schema picture and about twenty control files; with BATCH-295 also `packages/compiler/src/projections.ts`.
- `CLASSIFIED` is a count: make it again (2,825 here, 2,830 on main). Keep `as-closed-sql` off the unclassified list only if its text stands in a plain function in the end.
- The suite `postgres-878` holds other files on main and in the batches: give the four files of this piece a suite with room.
- Make again: the pins of company rules, the assistant's guidance and schema, the schema picture.

**6. Meets by meaning, without a conflict.** The lines of a record that a button makes now come as `tables` with rows by table, no longer as one table (`RaisedCreateLines` in `module-runtime-interpreter.ts`). BATCH-294 changes that file a lot. After the join look once at `insertCreatedLines` and what is done after it, that anything new there is done for every list and not for the first alone. The type check finds the old shape, not a missing list. As the two stand today, git joins this file by itself and both places that read the lines of a raised record go through `raisedByTable`.

**7. Run at the join:** `closed-parts-kept`, `closed-parts-in-sets`, `staff-review-kinds`, `staff-open-kinds`, `button-lists`, `button-lists-edges`, `button-lists-clicks`, `docgen-raise`, and the controls that moved.

**For the pieces that build on this one (A6, B5):** `raisedTable` now says it at the function: whoever lets the lists of a live button be edited must first give the mark in the once-store another name, or the next press makes a second record.

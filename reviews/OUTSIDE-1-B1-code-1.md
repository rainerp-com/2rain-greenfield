Verdict: REVISE
2f2aa2b3622199753d812f18103fb73ff6f657ae

Read with git only, from main f8fca1f721. Nothing was run. RULE ZERO is kept. Rights, both locks and the one list are good. Three small things are wrong: one answer that no booking keeps, and two ways past "only the words the company chose".

## Musts

**M1. The page says "yes" for a time that has begun or is over. The booking always refuses it.**
- Case: it is 30 December 2026, 15:00. Amber was never booked. Asked from 30 December 09:00 until 31 December 09:00, or from 1 June 2020 until 2 June 2020: the count gives available 1, fits true, and the page says "Yes". Booking those same times is refused: `booking.startInPast` for the first, `booking.elapsedInterval` for the second (`db/migrations/0053_booking_authority.sql:80-86`). A pool does the same. A kind says "yes" when the time has begun, and "no" when it is wholly over (0352, `booking_kind_answer`).
- Where: `packages/postgres-provider/src/booking-free-read.ts:85`. The check is there, with the right reason above it, but behind `planned &&`: only for things with working hours.
- Cure: take `planned &&` away, so every kind of thing reads "ask us" there. Better, compare with the count's own `asOf` (the database's clock) than with `Date.now()`. Test with a thing without hours: one time that has begun, one that is over. (A booking by whole days may start today; there "ask us" is only careful, not wrong.)

**M2. The engine's own answer stands in the page's source, beside the company's words.**
- Case: a kind of which 3 are free, highest number 4. The company writes "Ask us" on purpose for both "no" and "not sure". On the screen 4 and 5 read the same. In the source, 4 gives `data-try-answer="no"` and 5 gives `data-try-answer="unsure"`. So the reader learns that 4 were counted and are not there, which the company chose not to say.
- Where: `apps/web/src/try-it.ts:127`; the word leaves the door at `packages/postgres-provider/src/engine-questions.ts:70` and `:300-301`. No style and no script uses it, only tests (`try-it.test.ts:137`, `try-it-clicks.test.ts:73`, `:147`).
- Cure: the attribute without a value, and `as` out of `QuestionShown.said`. The tests compare the words. One test with two equal sentences: the answer part is the same to the byte for "no" and "not sure".

**M3. Free text of an engine passes the one door as a "problem".**
- Case: a second engine answers `{ problem: { ask: 'howMany', says: 'Only 2 left' } }`. The page prints "Only 2 left" at the box. The record says a number, a name or a reason an engine gives instead of yes or no "is told as 'ask us'"; the file's header says the same. The control `outside-b1-bare-number` and the babbling test engine only cover `lines`, so for this way the check is empty. Today's only engine sends one harmless sentence; this is the door that B2 widens and C7 stands on.
- Where: `engine-questions.ts:255-258`; `engine-source-reads.ts:238`.
- Cure: an engine may name only the box, never the words; the sentence comes from the catalogue's row. Or the row says "until comes after from" and `wrong()` checks it before any record is read, and `problem` leaves `EngineAnswered`. Test and control with the babbling engine in this way too. The second cure also ends a small difference: today turned dates give a problem for a thing one may read and "ask us" for one that may not be read.

## Shoulds

1. **Broken numbers.** 0.5 of Amber: 1 >= 0.5, "yes". 1.5 of a pool counted in whole pieces, 3 free: "yes". `booking_apply` refuses both (`booking.invalidQuantity`). Answer "ask us" where the number is not whole for a single thing or a kind, or has more places than the pool keeps. (`booking-free-read.ts`, `howMany`.)
2. **A kind shared by all companies that holds things of one company.** The question counts for the kind's own company, which is none, so only shared things count (0352, `booking_kind_answer(..., d.company_id, NULL)` and `booking_kind_suits`). Case: 2 things, both of company A, both free: the page of A says "no", an order of A gets one. The ordinary availability list has the same weakness. Say it in the record, or answer "ask us" for a shared kind.
3. **"May not be read" is proved too narrowly.** The test and the control `record-not-theirs` give a thing of another type, or of another company. Add a person who lacks the right to read the type, or is kept to their own records.
4. **The question rests only on the availability query** (`booking-free-question.ts:95`). Somebody with that right and without the right to read the type gets a form that always says "ask us", and each look writes a denial. Rest it on the read of the type as well.
5. **The form's `groups`** (`packages/customization/src/change-kinds/builder.ts`): emptying Question 1 of 3 moves the others up; the placed "question 3" is then said to be empty although it is filled. Keep the places, as `texts` does.
6. **A date at the edge of the calendar** (until late on 31 December 9999) gives "a part of this page could not be read" and not "ask us": `refuses` (`booking-free-read.ts:46`) does not know that error.
7. **Clocks and calendars, for the record.** An hour the clocks skip or pass twice is settled by the page (ADR-0083); the booking refuses it as `booking.unresolvedBoundary`. And the page reads a time in the company's calendar, the booking in the installation's. No company can have another calendar today, so nothing goes wrong now; take the engine's zone, or write it down as what must change first.
8. **A hold that ran out but was not swept yet** still counts for things with working hours, so "no" until the sweep while a booking is accepted. An older weakness of the engine; one line in the record.
9. **"Never how many" is not whole** in the words for the approver. Up to the highest number, asking 1, 2, 3, 4 finds it. The default of 1 is right; where a company sets more, the form should say so in one sentence.

## Checked and good

- One closed list, `engineQuestions`. Neither the block, the page nor the script names an engine or a type. No second list and no private wire.
- A hidden thing and one that is not there: the same sentence, the same way through, the engine not asked. The log holds the question's ID and the error's name only. The highest number is not in the source.
- The same as the engine for: single things, pools (never counted: "ask us"), kinds, a count that was given up, working hours, lines of one thing added up, more than the highest number (engine not asked), more than 400 days. A kind set to "only warn" says "no" while the booking goes through with a warning; sensible.
- Held goods of 291: a hold stops goods from going out, not from being booked. Page and booking both say yes, and the hand-over is refused while the hold lasts. Worth one line to the owner.
- Nothing is saved, held or booked by asking. **How often is not limited**: up to 4 questions of 10 lines on each reading, and each reading of the page asks again. Fine for staff, not for C7.
- Migration 0420 is 0415's text with one row more, and one line put into `staff_part_waits` with a guard that stops if it does not find its place once. `search_path` kept; no table, function, right or login. Closed alone and in a set, in the program (`untilOwnReview`, `onNoForm`) and in the database.
- All 8 controls find their text exactly once, and each reason is its own. The record is true but for the sentence named in M3. The owner's list is true and complete.

## What I could not check

- No test was run and no page was looked at. The times are the lane's, in its sandbox.
- Whether the time of an answer tells the number. For a kind the count looks for its number by halves, so its time depends on how many are free. Not measured.
- The full run on GitHub, and the joined tree.

## Conditions for C7

1. M1 to M3 cured, and "ask us" for every refusal, problem, failure and time-out. The staff page's "could not be read" (`data-own-failed`) must not be told apart outside.
2. Things a guest may ask about come from the shown view, never from `recordChoices` (names, search, 50 at a time). A thing not shown there now answers like one that is not there. Not the staff words "Something you cannot open".
3. One fixed answer time and length. Hidden, above the highest number and really counted differ in time today.
4. Limits by guest, by address and by company; a few numbers for each thing in a day; days that overlap count as the same. A page that reads itself again counts too.
5. The same thing by its name, through its kind, and on two pages with different highest numbers is one thing for these limits. If a line gets days of its own, lines are added up by thing: lines with other days are not added up now.
6. What is asked stays out of the address and the logs (today the form is an address).
7. Its own kind of part: `try` is for staff only, by the readers' list and by the schema. Keep that.
8. Asked for nobody signed in, with no person's rights borrowed.
9. The owner reads two sentences first: up to the highest number the size can be found by asking; and asking day by day shows how busy a thing is.

## For the joiner

**Numbers**
- Migration: 0420 is taken on main, 0421 to 0425 in 293, 0426 to 0433 in 294, 0426 to 0429 also in 295; A5 brings its own `0420_button_lists_closed`. B1 takes the next free after all of them, and after A5.
- Reader: 309 is taken on main (`MENU_COUNT`), and A5 uses 309 too. 293 has 310 to 312, 294 312 to 316, 295 312 to 314. `TRY_IT_SURFACE_READER` takes the next free.
- Shard `postgres-878` is taken on main; 294 and 295 go up to 891. `CLASSIFIED` is counted again (B1 2823, main 2830, A5 2825, 293 2843, 295 2859, 294 2889). Keep the pin `outside-b1-closed-set`.

**The trap: `staff_member_closed_part`**
- B1 states it whole, from 0415. A5 adds five rows and 294 states it anew (0428, 0429, 0432). As it stands, B1 would silently open what they closed. Start from the last text in the joined tree and add the one row `('declareFirstPage','$.**.asks')`, or put only that row in with a guard. Then compare the function after all migrations, row by row, with every side's.
- `staff_part_waits`: A5 states it whole; 294 (0429, 0432) and B1 each put a line in. The order must be A5, then 294's, then B1. A5's file must never run after a line put in, or that line is lost. B1's anchor (the `addRatePlanVersion` line with `prepared`) stands once in A5's text.
- The 21 older evidence files and B1's own two entries point at the last migration that states the function. A5 changes nearly all the same files. B1's unit test uses `lastFunctionText`, which wants a whole statement: with only a row put in, change that test.
- `staff-review-kinds.ts`: keep both sides of `onNoForm`, `untilOwnReview` and `STAFF_PARTS_CLOSED`. A5's walk (`closed-in-sets.ts`) does not reach `declareFirstPage`, which is on no staff form; keep B1's own tests of both locks.

**Conflicts in the text**
- With main 292: `ci.yml`, `package.json`, `run-matrix.sh`, `expected-red-live-target.test.ts`, `company-rule-pins.json`, `reachability-producers.ts`.
- With A5: evidence files, `company-rule-pins.json`, `reachability-producers.ts`.
- With 295 also: `step-button.ts`, `surface-runtime.ts`, `engine-sources.ts`, `engines-in-use.ts`, `own-page.ts`, `page-parts.ts`, `reader-rungs.ts`, `step-catalog.ts`, `projections.ts`, `apply/own-page.ts`, `declare-first-page.ts`, `first-page-words.ts`, `composed-application-runtime.ts`.

**Conflicts in the meaning**
- B1 moved `StepAsk` and `StepAskLines` to `asked-shape.ts`. Carry over what the others added to the old place: `optional` (293 to 295), `several` (294 and 295), `secret` and `file` (294), `from` and `written` (295). Else they are lost without a red line in the text.
- `step-button.ts`: 295 gave `control` a fifth value, `lists`; B1 gave it `BoxNames`. Keep both. With 295 a long choice is sent as letters (`SEARCH` + id) and found by the server. Try it draws with the same box, so check that a thing among more than a short menu can still be chosen in it, under Try it's own names; two parts on one page need lists with different IDs.
- 295 lets a question be picked from a source (`from`). A question of `engineQuestions` must not gain that way past `recordChoices` unseen.
- `page-parts.ts`: 293 to 295 add `known`, and a page at the side. Keep `try` out of `ListedPagePart`, and decide if `try` may stand on a page at the side (safest: no).
- `own-page-client.ts`: the live parts of 293 read a page again by themselves. Each time asks the engine again; measure it on a page with a question that is filled in.
- `general-blocks.baseline.json`: B1's headings may need their line and proof.
- Make again: pins, schema picture, `staff-kind-fields.json`, the general block lists, and the size of the assistant's first call (limit 16,384 bytes; B1 makes the words of `declareFirstPage` longer).

**Run after the join**: `try-it`, `try-it-count`, `try-it-clicks`, `closed-parts-in-sets`, `closed-parts-kept`, `staff-open-kinds`, `staff-open-sets`, `own-pages*`, `outside-door`, `migrations`, the step buttons' tests, and B1's 8 controls.

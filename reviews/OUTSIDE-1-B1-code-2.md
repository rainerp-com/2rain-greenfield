Verdict: ACCEPT
11e59466a6d58db1138ac04f742cd6340ddfa2eb

Read with git only: the difference from 2f2aa2b362, and the text around it. Nothing was run.

## Musts

None. The three of the first read are cured by their cause:

- **M1, a time that has begun or is over.** `freeOf` asks it first, for every kind of thing, against the count's own clock (`asOf`). The booking goes by the same clock and refuses the same times. Tested with a thing without hours (begun an hour ago, over in 2020, in one hour: "yes"), with a kind and with hours. The control `time-begun` puts `planned &&` back and turns red with "yes".
- **M2, which answer it was.** `as` no longer leaves the door; the attribute has no value. "No" and "not sure" with one sentence give the same page to the byte, but for the time of asking; the count test shows the same for 4 (counted) and 5 (not asked). The control `which-answer` is red for that. No class, order, script or log tells it. Time: see "What I could not check".
- **M3, an engine's own words.** An engine names a box only; the sentence is `refused` of that box in the catalogue. Another box, or one without a sentence, reads "ask us". The made-up engine babbles both ways in the test; the control `words-of-an-engine` is red with its text.

All 11 controls find their text exactly once.

**Shoulds of the first read.** 1, 3, 4, 5, 6 and 9 are done, each with a test: broken numbers, also as two halves; a person without the right on the type, and one kept to their own; the question rests on both rights, and no denial is written; an emptied question keeps its place; the edge of the calendar; the sentence about finding the number, in the form and for the approver, only where more than 1 may be asked. 2, 7 and 8 stand truly under Limits.

**New faults looked for, none found.** A time without hours that begins this very minute: at 15:00:30, asking from 15:00 reads "ask us", and the booking refuses it too; from 15:01 it reads as counted. The zone does not matter: both sides are instants by then. The number of places is safe: the count writes what is free with the places the pool keeps, so 1.5 of a pool kept in hundredths is still answered.

## Shoulds

1. **For whoever opens "A page of your own" one day.** The form always sends `asks`, also as an empty list, where a design has a type that can be booked. Both locks look for the word only (`$.**.asks`, `carries`), so there a page that asks nothing would stay closed too. No harm today: the whole kind waits. Then: look for a question inside (`$.**.asks[*].question`), in the database and in the program. Put it in the record's limits.

## What I could not check

- No test was run. The lane says its 8 controls over changed files, 10 PostgreSQL files and 1,200 unit tests are green; the full run is GitHub's.
- **Time as a channel.** Above the highest number, and for a hidden thing, the engine is not asked, so those answers come sooner. For a kind the count looks for its number by halves. Not measured. For staff it does not matter; for C7 it does (condition 3).

## Conditions for C7 (complete)

1. Every refusal, problem, failure and time-out reads "ask us". The staff page's "could not be read" (`data-own-failed`) must not be told apart outside.
2. Things a guest may ask about come from the shown view, never from `recordChoices`. One not shown there now answers like one that is not there. Not the staff words "Something you cannot open".
3. One fixed answer time and length: hidden, above the highest number, begun, and really counted.
4. "Until comes after From" is checked before any thing is read. Now a thing one may read gives that sentence and a hidden one gives "ask us", so turned dates tell whether a thing is there.
5. Limits by guest, by address and by company; a few numbers for each thing in a day; days that overlap count as the same. A page that reads itself again counts too.
6. The same thing by its name, through its kind, and on two pages with different highest numbers is one thing for these limits. If a line gets days of its own, lines are added up by thing.
7. What is asked stays out of the address and the logs (now the form is an address).
8. Its own kind of part: `try` is for staff only, by the readers' list and by the schema. Keep that.
9. Asked for nobody signed in, with no person's rights borrowed.
10. The three limits in the record are settled or said to the company: a kind shared by all companies, the calendar of the booking, a hold that ran out.
11. The owner reads two sentences first: up to the highest number the size can be found by asking; and asking day by day shows how busy a thing is.

## For the joiner (batch 297, on BATCH-294 0a51e8a756, after A5 in 296, beside DOOR-1 and OUTSIDE-1-C5)

**Numbers**
- Migration: B1's `0420` takes the next free after 0433 (294), 295's, and all of 296. DOOR-1 (`0404`) and C5 (`0413` to `0415`) must be numbered anew in this batch too. B1 goes after A5.
- Reader: 309 is taken; 294 goes up to 316 (311 is the page at the side, 314 and 315 are taken too). `TRY_IT_SURFACE_READER` takes the next free after 295 and 296, with `reader-rungs.ts` and `line-host.test.ts`.
- Shards: 294 and 295 go up to 891; take new ones. `CLASSIFIED` is 2889 on 294: count again. B1 has three controls more than at the first read. Keep the pin `outside-b1-closed-set`.

**The trap: `staff_member_closed_part`**
- B1 states it whole from 0415. 294 states it anew in 0428, 0429 and 0432; A5 adds five rows. Joined as it stands, B1 would silently open what they closed. Start from the last text of the joined tree and add the one row `('declareFirstPage','$.**.asks')`. Compare the function after all migrations, row by row, with every side's.
- `staff_part_waits`: 294 (0429, 0432) and B1 put lines in; A5 states it whole from 0416 and 0419. Batch 296 must have settled A5 against 294 first: check that 294's lines are still in it. Then B1's line, after all of them. Its anchor (`addRatePlanVersion` with `prepared`) must stand there once, or the migration stops by itself.
- 21 older evidence files conflict, with 294 and with A5. They, and B1's `closed-kind` and `closed-set`, point at the last migration that states the text. B1's unit test uses `lastFunctionText`, which wants a whole statement.
- `staff-review-kinds.ts`: keep every side's lines in `STAFF_PARTS_CLOSED`, `untilOwnReview` and `onNoForm`; DOOR-1 changes it too. A5's walk (`closed-in-sets.ts`) does not reach `declareFirstPage`: keep B1's own tests of both locks.

**Conflicts in the text**
- With 294: `ci.yml`, `package.json`, `run-matrix.sh`, `schema.snapshot.json`, `step-button.ts`, `surface-runtime.ts`, `engine-sources.ts`, `own-page.ts`, `page-parts.ts`, `reader-rungs.ts`, `step-catalog.ts`, `projections.ts`, `apply/own-page.ts`, `declare-first-page.ts`, `first-page-words.ts`, `composed-application-runtime.ts`, `engine-source-reads.ts`, `expected-red-live-target.test.ts`, `company-rule-pins.json`, `reachability-producers.ts`, `line-host.test.ts`, the evidence files.
- With DOOR-1 and C5 mostly the same shared files; with DOOR-1 also `engine-sources.ts`, `step-catalog.ts`, `step-button.ts`, `staff-review-kinds.ts`. With 295 also `engines-in-use.ts`.

**How to solve them**
- `step-catalog.ts`: B1 moved `StepAskType`, `StepAsk` and `StepAskLines` to `asked-shape.ts`. Carry over what the others added at the old place: `secret`, `file`, `several`, `optional`, the longer note at `after` (294); `from`, `written` (295). Do not leave a second copy in `step-catalog.ts`.
- `step-button.ts`: keep B1's `BoxNames` in `control`, with 294's `described` and 295's `lists`. A question must never have a `secret` or a `file`: let the catalogue refuse them as it refuses `private`. With 295 a long choice is sent as letters: check that a thing among many can still be chosen in Try it, under its own names, and that two parts on one page have lists with different IDs.
- `engine-source-reads.ts`: keep both `answer` (B1) and `tells` (294). `engine-sources.ts`: keep both `questions` and `formed`.
- `page-parts.ts`: keep `try` and `known` in `PAGE_PART_READERS`, the schemas and `staffPartSchema`; `try` stays out of `ListedPagePart`.
- `surface-runtime.ts`: three ways for the ID of a part: question, surface, source.
- `apply/own-page.ts` and `declare-first-page.ts`: 294's page at the side does not go through B1's questions. Safest: no question on a panel; do not offer `asks` there, and refuse them in words. "Holds nothing" together with a question must be refused as with a text. An emptied question is `null`: ask for `ask !== null`, not for the length.
- `first-page-words.ts`: put B1's `try` sentence, with "finds how many there are", inside 294's `inOrder`.
- `own-page-client.ts`: 294 reads a page again after each change (`northstar-changed`). A filled-in question asks its engine again each time. Keep B1's own `submit` branch, and measure one such page.
- Make again: pins, schema picture, `staff-kind-fields.json`, the lists of general blocks, the size of the assistant's first call (limit 16,384 bytes; both sides make the words of `declareFirstPage` longer).

**Run after the join**: `try-it`, `try-it-count`, `try-it-clicks`, `closed-parts-in-sets`, `closed-parts-kept`, `staff-open-kinds`, `staff-open-sets`, `own-pages*`, the tests of the page at the side, `outside-door`, `migrations`, the step buttons' tests, and B1's 11 controls.

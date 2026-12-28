# TIME-RULES-1 — What a company may ask of clocked time: one choice for any record type a clock runs on

Status: CODE FINAL (cures accepted at cab3499d7; gates green in lane but for what needs a real Docker, named below)
CI tier: pull request
Branch `packet/TIME-RULES-1` from `packet/BATCH-283` 462244ce2, with b3fdd18bcb merged. Critical: hours reach bills and wages. No PR, no full run.
**ONE NEW GRANT, FOR THE OWNER'S YES BEFORE THE MERGE QUEUE:** `GRANT EXECUTE ON FUNCTION platform.time_periods(uuid,text,uuid,date,date) TO north_star_runtime` (0397). It reads the hours of a period; inside it asks the type's own right to correct time, in that company, and refuses who sees only their own records. No new right, role or table grant.

**RULE ZERO.** Blocks: the clock of a record type (Clock in, Clock out, its Time list), Tasks, the button block (`STEP_CATALOG`), the list of a record's time (`engine-sources.ts`). A company makes, words, changes and takes off all of it in Customize ("What the clock asks") without us. Proof on a type no code names: "Glaze firings".
**Why a new kind of change** (`declareClockAsks`) and no wider one: "Where a clock may start" is offered only for types with stages, "How a clock starts" only for work that belongs to a record and for the day, "Time rules" speak for the whole business and name no type. One form, every choice in it, any mix.

## What existed, and what was missing
A clock, its corrections (by name, with a reason), a day beside the job, hours in cost, bills and totals (`0133`, `0303`, `0359`). Every reader of hours takes `seconds` of an entry. Missing: a question at the end, a break, a reason, a closed period.
**The approvals that exist** (`move-approval`) approve the move of ONE record; they hold no hours of a person over days. The right "Correct ... time" carries point 4 as the brief says it, so **no right and no role is new**; the one grant stands above.

## What is built (`clock-asks.ts`, migration `0397_time_rules.sql`)
| Point | How |
|---|---|
| 1 What was done | Fields of the type (text, choice, files) are asked by Clock out in the words they have now: the compiler puts them on the Task, nothing is stored twice. The answer is kept with the time (`time_entry_words`, append-only), never on the record. A picture is one this person added in that field since the clock began; who cannot add one there now (no right, field or file space full, papers only) is not held. Left empty: refused, the clock runs on, the page and the top bar name what is missing with a way to the record. Ended by somebody else, or by who may no longer open the record: "To be filled in", a column of the list; the button "Fill in" answers it and changes no hour and no bill |
| 2 A break | Two Tasks (start, end) and a rule in hours, together or alone. One trigger takes it out of `seconds` for every writer, so cost, bill, total and wage know nothing of it. The longer of the two, never the sum. The rule a time first ended under is kept with it (`break_rule`), so a later correction never goes by another one. Shown on the entry. "Count the break" puts it back, with a reason, as a correction |
| 3 A reason | First clock of a person's day later than a named time; the clock that passes the planned hours. Asked in the top bar and at Clock out, kept with the entry, a column. It never stops the work |
| 4 An approved period | List button "Approve hours": a week, two weeks or a month from the day the company names, once it is over; everybody or chosen people; hours, never money. One trigger refuses every later version of an entry on such a day and says who and when. "Take an approval of hours back" asks the period, then whose, and a reason; every one that stands is offered; both stay readable. Issued bills hold their hours as before |

## Decisions, one line each
- A break counts for each clocked time by itself: "after 5.00 hours" is longer than five hours, not five sharp. Several short clocks of a day are not put together; the company is told so before it says yes.
- Late is asked of the first clock of that person's day in that company, not of every next job. Over the plan is asked once, of the clock that passes it.
- Filling in is no new version of the time, so a draft bill stays good and an approval is not in the way.
- A clock still running from the period leaves that person out, by name. The period has to be over.
- Who is kept to their own records of a type approves nobody's hours there: a period is everybody's.
- Whoever may correct time may approve their own hours too: the owner names those people. For the owner to rule on, if it should be somebody else.
- A rule taken off keeps the way to take an approval back.
- Kept closed for the real sign-in with its neighbours (`STAFF_KINDS_AFTER_OWN_REVIEW`) until its review.

## Code review: REVISE at 871f01b6a, the cures ACCEPTED at cab3499d7 (tests and record only since)
- **B1 pictures**: `time_picture_possible` asks beforehand what an upload is asked. The clock ends and the time says "To be filled in"; who can add one is still asked. Room is counted for a picture of 10 MB (or the field's own limit). Tested with real uploads.
- **B2 approvals**: standing ones are never cut and come first, by period; of those taken back the last 200, and the page says how many there are. Tested with 651 that stand and 260 taken back.
- **B3 the rule**: 08:00 to 16:00 (7.50), rule taken off, corrected to 16:15: 7.75; a stricter rule later: 7.75 too. An entry from before 0397 has no rule and keeps what it had.
- Filed ones done: own records asked in SQL for reading, approving and taking back; the page says that new times drop a break; a running break is ended from the top bar where breaks were taken off; a week in the way of a month is named and its taking back offered, filled in (`instead` in `step-engines.ts`, for every act of the catalogue; BUTTON-ACTS-2 works in that file, the edit is small).
- Found here: what Clock out says could pass the 240 characters of a page with long field names, and then no page of the app opened. It is fitted now.

## Controls (`test/evidence/TIME-RULES-1.expected-red.json`, 8)
`time-rules-break-costs-nothing`, `-one-break`, `-break-is-not-due`, `-approved-stays`, `-approved-as-read`, `-one-company`, `-own-records` (now aimed at SQL), `-break-kept` (new). The last two and `-one-break`, whose text changed, were run red and restored here on the final code. Same meaning, aimed at the bodies in 0397: 43 older ones in BATCH-263, CLOCK-FIX-1, CLOCKS-1, HAPPENED-1, SMALL-GAPS-271, TIME-CLOCK-1, TIME-NOTES-1; all name live text.

## Gates (on the merged tree)
- PostgreSQL, sandbox, on the merged code: `time-rules-cures` 5 of 5 (new), `time-rules` 7, `time-rules-approved` 5. Older, green: `time-clock` 30, `clock-corrections` 16, `time-totals` 15, `merge-running-time` 13, `time-billing` 12, `labour-cost` 10, `clocks-repair` 8, `clock-stages` 7, `clock-over` 7, `workflow-happened-clock` 6, `clocks-fabrication` 5, `merge-clocked-time` 5, `clock-open-work` 3, `clock-fix-clicks`, `record-parts-clicks`, `task-journal-labour` 1 each; for the buttons `step-buttons-clicks` 8 (red once on an overloaded machine, green alone), `step-edges` 13, `step-late` 10, `step-list` 8, `step-field` 7.
- Every unit and architecture file was run. Red here: `dependency-boundaries` 17 to 19, `repository-hygiene` 9, `test-lock-observability` 2 tests; they ask a real Docker or a user who is not root. The orchestrator runs these.
- That run found two gaps, cured in tests: the list of shell buttons (`learn-tour`), and `time.asks` was never tried with every other part (`part-pairs`, now both ways round, none refused).
- Types (both projects), eslint, prettier, `regen-shared --check`, schema snapshot (394 migrations): clean.
- **Not run here**: the other PostgreSQL files, the 41 older controls that only moved and the 5 of this lane whose text did not change (red and restored before the cures), a click through Customize in a browser.

## For the join
- **SOURCES-MORE-1** lists time over all records (`time-source.ts`, `0381`): its rows want `time_told` (break, answers, to be filled in, approved), and its days must take `break_seconds` off. Until then "to be filled in" stands in the Time list of each record.
- **BUTTON-ACTS-2** raises three buttons in a place to 16. Until then a type that asks everything has Correct, Remove and Fill in beside a time; "Count the break" waits under "Actions without a button".
- Readers 281 (actions) and 280 (pages) and migration 0397 as joined in BATCH-286.

## Filed
- An action that also clocks its person out is refused as a whole where that clock asks something: clock out first.
- "Fill in" stands beside every time of such a type; where nothing is open it says so.
- With less than 10 MB of file space left (or less than the field's own limit) a small picture is no longer asked for.
- A merge treats a time that is all break as time to bill (`require_record_archivable`): refused, never lost.

## Where this stands
Code, cures and gates are final and pushed; nothing is left for the lane. Open for the owner: yes or no to the grant above, before the merge queue; and whether somebody may approve their own hours (as built: yes).

## Test it yourself
1. Customize, "What the clock asks", a record type with a clock: tick a text field, "People start and end a break", after 5.00 take 0.50, 07:00, a week from a Monday. Publish.
2. Clock in, press Clock out with nothing filled in: the clock runs on and the page says what is missing. Fill it in.
3. Start and end a break: the Time list shows it, the hours and the bill are without it.
4. As somebody named for "Correct ... time": open the list, Approve hours, last week, Everybody, read, yes. Try to correct a time of that week: it says who approved it and when. Take the approval back with a reason.

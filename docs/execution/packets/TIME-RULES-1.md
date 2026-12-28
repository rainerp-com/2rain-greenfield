# TIME-RULES-1 — What a company may ask of clocked time: one choice for any record type a clock runs on

Status: CODE FINAL, for its one code review
CI tier: pull request
Branch `packet/TIME-RULES-1` from `packet/BATCH-283` 462244ce2. Critical: hours reach bills and wages. No PR, no full run.

**RULE ZERO.** Blocks: the clock of a record type (Clock in, Clock out, its Time list), Tasks, the button block (`STEP_CATALOG`), the list of a record's time (`engine-sources.ts`). A company makes, words, changes and takes off all of it in Customize ("What the clock asks") without us. Proof on a type no code names: "Glaze firings".
**Why a new kind of change** (`declareClockAsks`) and no wider one: "Where a clock may start" is offered only for types with stages, "How a clock starts" only for work that belongs to a record and for the day, "Time rules" speak for the whole business and name no type. One form, every choice in it, any mix.

## What existed, and what was missing
A clock, its corrections (by name, with a reason), a day beside the job, hours in cost, bills and totals (`0133`, `0303`, `0359`). Every reader of hours takes `seconds` of an entry. Missing: a question at the end, a break, a reason, a closed period.
**The approvals that exist** (`move-approval`) approve the move of ONE record; they hold no hours of a person over days. The right "Correct ... time" carries point 4 as the brief says it, so **no right, role or grant is new**.

## What is built (`clock-asks.ts`, migration `0394_time_rules.sql`)
| Point | How |
|---|---|
| 1 What was done | Fields of the type (text, choice, files) are asked by Clock out in the words they have now: the compiler puts them on the Task, nothing is stored twice. The answer is kept with the time (`time_entry_words`, append-only), never on the record. A picture is one this person added in that field since the clock began. Left empty: refused, the clock runs on, the page and the top bar name what is missing with a way to the record. Ended by somebody else, or by who may no longer open the record: "To be filled in", a column of the list; the button "Fill in" answers it and changes no hour and no bill |
| 2 A break | Two Tasks (start, end) and a rule in hours, together or alone. One trigger takes it out of `seconds` for every writer, so cost, bill, total and wage know nothing of it. The longer of the two, never the sum. Shown on the entry. "Count the break" puts it back, with a reason, as a correction |
| 3 A reason | First clock of a person's day later than a named time; the clock that passes the planned hours. Asked in the top bar and at Clock out, kept with the entry, a column. It never stops the work |
| 4 An approved period | List button "Approve hours": a week, two weeks or a month from the day the company names, once it is over; everybody or chosen people; hours, never money. One trigger refuses every later version of an entry on such a day and says who and when. "Take an approval of hours back" needs a reason; both stay readable. Issued bills hold their hours as before |

## Decisions, one line each
- A break counts for each clocked time by itself: "after 5.00 hours" is longer than five hours, not five sharp. Several short clocks of a day are not put together; the company is told so before it says yes.
- Late is asked of the first clock of that person's day in that company, not of every next job. Over the plan is asked once, of the clock that passes it.
- Filling in is no new version of the time, so a draft bill stays good and an approval is not in the way.
- A clock still running from the period leaves that person out, by name. The period has to be over.
- Who is kept to their own records of a type approves nobody's hours there: a period is everybody's.
- Whoever may correct time may approve their own hours too: the owner names those people. For the owner to rule on, if it should be somebody else.
- A rule taken off keeps the way to take an approval back.
- Kept closed for the real sign-in with its neighbours (`STAFF_KINDS_AFTER_OWN_REVIEW`) until its review.

## Controls (`test/evidence/TIME-RULES-1.expected-red.json`, 7, each red and restored here)
`time-rules-break-costs-nothing`, `-one-break`, `-break-is-not-due`, `-approved-stays`, `-approved-as-read`, `-one-company`, `-own-records`. Same meaning, aimed at the bodies in 0394: 43 older ones in BATCH-263, CLOCK-FIX-1, CLOCKS-1, HAPPENED-1, SMALL-GAPS-271, TIME-CLOCK-1, TIME-NOTES-1. All name live text; only the two whose text changed were run (`clock-fix-same-press-twice`, `time-list-reads-heads`).

## Gates
- PostgreSQL, sandbox: `time-rules` 7 of 7, `time-rules-approved` 5 of 5, both on the last code. Older, unchanged and green after the migration: `time-clock` 30, `clock-corrections` 16, `time-totals` 15, `merge-running-time` 13, `time-billing` 12, `labour-cost` 10, `clocks-repair` 8, `clock-stages` 7, `clock-over` 7, `workflow-happened-clock` 6, `clocks-fabrication` 5, `merge-clocked-time` 5, `clock-open-work` 3, `clock-fix-clicks`, `record-parts-clicks`, `task-journal-labour` 1 each.
- `clock-asks` (unit) 7 of 7. 360 architecture and unit files that name what changed: green, but `dependency-boundaries` 17 to 19, `repository-hygiene` 9 and `test-lock-observability` 8, which need a real Docker and are red on 462244ce2 too.
- Types (both projects), eslint, prettier, `regen-shared --check`, language coverage, schema snapshot: clean. The release bytes of a company that chose nothing are the same (`company-rule`).
- **Not run here**: the other unit files, the other PostgreSQL files, the 41 older controls that only moved, a click through Customize in a browser (the form is tested as the form and the assistant propose it).

## For the join
- **SOURCES-MORE-1** lists time over all records (`time-source.ts`, `0381`): its rows want `time_told` (break, answers, to be filled in, approved), and its days must take `break_seconds` off. Until then "to be filled in" stands in the Time list of each record.
- **BUTTON-ACTS-2** raises three buttons in a place to 16. Until then a type that asks everything has Correct, Remove and Fill in beside a time; "Count the break" waits under "Actions without a button".
- Reader 290 (two families) and migration 0394 are provisional.

## Filed
- An action that also clocks its person out is refused as a whole where that clock asks something: clock out first.
- "Fill in" stands beside every time of such a type; where nothing is open it says so.
- A merge treats a time that is all break as time to bill (`require_record_archivable`): refused, never lost.

## Where this stands
The code is final and pushed. BATCH-283 is not on main yet, so main is not merged. Next: the one independent code review.

## Test it yourself
1. Customize, "What the clock asks", a record type with a clock: tick a text field, "People start and end a break", after 5.00 take 0.50, 07:00, a week from a Monday. Publish.
2. Clock in, press Clock out with nothing filled in: the clock runs on and the page says what is missing. Fill it in.
3. Start and end a break: the Time list shows it, the hours and the bill are without it.
4. As somebody named for "Correct ... time": open the list, Approve hours, last week, Everybody, read, yes. Try to correct a time of that week: it says who approved it and when. Take the approval back with a reason.

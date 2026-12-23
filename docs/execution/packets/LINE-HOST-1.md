# LINE-HOST-1 — people clock in and keep a log on one line of a record, and the record shows the hours of its lines

Status: PARTIAL ((a), (b) and (c) built on 262, gates run in lane; (d) rides batch 263)
CI tier: pending full
Branch `packet/LINE-HOST-1` from `packet/BATCH-261` b6ec2c682; the first lane merged `packet/BATCH-262` 4b62de237 (all four pieces). Critical by subject (hours that go missing are money not billed). No migration, permission kind, role, grant, Customize change kind, AI exception or dependency. Query reader 192 (provisional: above 191, the highest of any family). PostgreSQL shards of its own (provisional).

## Start
- **Exists:** a line has its own company, page, one-record read and rights (`apply/line-table.ts`). The clock and the log read only the type they are given (`0256`, `0134`). A total of clocked time and a total of those totals add seconds, round once and are Hidden as a whole (TIME-TOTALS-1).
- **Found by clicking, before anything was built:** no way led to a line. The table of lines printed text and no link at all (a table with a clock, booking or stock on its record), or only "Select" (a plain one). The page, opened by its address, worked: the clock, the log and "Hold Tool" were on it, its heading was the line's number, and nothing led back to the record.
- **Missing:** the way in, two `isLine` refusals, one sentence in `line-totals.ts`.
- **Slice:** (a) the way in, (b) one host question, (c) the hours of the lines. (d) waits for batch 262 and HAS-NOW-1.

## Claims
1. **"Open line".** Every row of an owner-built line table opens the line's own page, and that page leads back to its record by name. The page makes both links from the stored relation: no stored design changes. The link shows only when the page is read under the same right as the list that showed the row; the record is named only to a person who may read it. A booking on a line can now be reached.
2. **One question.** `blockHost(definition, entityId)` (`canonical-model/block-host.ts`) says what a block needs and who the parent is, from the stored relation, never from a name. The clock and the log ask it; their two copies are gone. `addTimeEntries` and `addWorkLog` take a line as they take a record.
3. **Hours of the lines.** A total of clocked time over the lines is allowed, and no other total of totals over lines. It uses the reader and the SQL that exist: seconds added, rounded once, each entry by the type it was clocked on.
4. **Hidden, never smaller.** Without the right to the lines' time, without the right to read the lines, or with a line of another company, the total and every sum that reads it are withheld.
5. **Customize says it.** Beside a new clock on lines, and to the approver: whether the record shows the hours, can show them or never can (below), an automation on the record does not hear these clocks (one on the lines does), and the time has no pay rate and is not billed. "Hours of its lines" is offered only where it can work and is not there yet; it is never added by itself.
6. **Refused in words, whichever came first:** pay rates and billing of time on a line. The billing form says why these lines are not in it; so does the approver's text when a record with clocked lines starts to bill its time or gets pay rates.
7. **Nobody is locked in.** Clocking out works on an archived line of an archived record.

## Decisions
- The link reads "Open line", not "Open": the three-in-one journey stopped at a purchase order whose own action is called Open, with two controls of one name.
- The note beside the total says "removed lines are not counted": a line taken off the record leaves its total, as a linked record does today. Its entries are kept.
- The top bar and "My time" call a record by its declared name field; a line was called by its number.
- "Merge duplicate" is not shown on a line's page: the merge refuses a line anyway ("a line belongs to its record").
- The assistant: `addTimeEntries` and `addWorkLog` stay two of the six frozen exceptions, for lines as for records that exist. It is told which lines are clocked and can draft their total (`addDerivedValue`).
- Locks: the clock locks the line only. Close and a clock-in on a line at one moment (two connections, the clock-in held at its server clock): neither waits, both are kept, and it reads as a clock-in after the close.
- Edited outside the topic, small: `surface-composition.ts` (the row link, one heading, one note), `component-registry.ts` (trail, merge link), `document-generation.ts` (one sentence), `time-clock.ts` of the provider (names).

## Review round 1 (REVISE at 777385ff4)
- **B1a.** Lines the server writes itself (`directlyWrittenEntityIds`, the binder's own list): the owner, the approver and the assistant read that these hours cannot be added up on the record, and nothing is offered. The clock itself stays allowed; each line shows its own time.
- **B1b.** "The Job shows the hours" is said only when that total stands on a page or in a list (`totalPlaces`). If it stands nowhere, the sentence names the form that places it, and no second total is drafted. The same when clock and total go live together.
- **S1** stored fields count as taken names (then "Clocked hours", "Hours clocked", "Actual hours 2"). **S2** the three forms say "Lines (lines of Customer invoices)". **S3** a type whose quantities others count is not offered a clock or a log, and refuses both in plain words. The compiler refused it before, whichever came first, so no recorded change is refused anew (tested). **S4** the offer states the line maximum the other totals of these lines state.
- **S5** who removes a line reads, on its page and in the record's form, how many hours leave the record's total, without a figure when they may not see the time. **S7** an automation on the lines starts on a clock-out of a line (PostgreSQL).
- **S6** "Merge duplicate" is hidden by the design, no longer by what the reader may open. A person who may not read the record has no way back to it, as intended; a record with live lines cannot be archived. **S8** done: uses of the time are compared by identity, not counted.
- Every promise is followed to its end: for each type of lines of the three-in-one company the test does what the sentence says.
- **Found by the first lane's new click, a fault in batch 262 for records and lines alike:** an action with "Clock in" or "Clock out" in its list was refused ("Time could not be recorded") when the clocked record has a total of clocked time, because the clock read that record back inside the action's write. The clock no longer reads it back there (`time-clock.ts` of the provider). STEPS-1's "Clock in" on a line is allowed, with that test.

## Left, listed
- **(d)** is batch 263's, see Join notes. Until then a record with a lifecycle closes while somebody is clocked in on a line, as it does today for its own clock.
- The record's Time LIST with the entries of its lines; costs, approval and prices on a line; a line as the target of a linked step; an automation on the record that hears its lines' clocks.
- Merging two records leaves the duplicate's lines, and so their hours, with the duplicate, as before.

## Join notes for batch 263
- **The same fault in the other engine buttons, not cured here:** "Bill lines", "Make a ..." and slips also read their source record back (`readBackDefinition` in `docgen-*.ts` and others). As a step of a list, on a record with a total of clocked time, they should be refused in the same way ("Clocked totals require the authorized snapshot"). Read, not run. Example: Close a job that also bills its lines, on a job that shows hours. Red first there.
- J1: query reader 192 is above STEPS-2's 191; look again when STEPS-2, HAS-NOW-1 or QUANTITY-1 take numbers. J6: shards 300 and 301.
- J2, the dangerous one: `booking_move_open` and FACTS-1's clock fact count clocks on the record only. "Only when nobody is clocked in" passes while somebody is clocked in on a line. Count the lines, with a test.
- J3, J4: `record_has_now` walks the lines; its sentence must say on which line, to who may read it; `mustGiveBack` keeps `one.part` out for bookings only. A control for the finish is owed.
- J5: a line as the target of a step over a link: one test, or refuse it. J7: read by hand `surface-composition.ts`, `customize-screen.ts`, `targets.ts`, `render.ts`, provider `time-clock.ts`, the counts in `block-pairs.ts`. J8: QUANTITY-1 also edits `line-totals.ts`.

## Gates
Node 22.22.2, sandbox PostgreSQL 16 through `fake-docker.sh`, Chrome of the machine.
- **On the final code (9f5796695):** typecheck, production build, eslint and prettier on touched files, `regen-shared --check`, `expected-red validate` (6183 entries): clean. PostgreSQL: `line-host` 9/9, `line-host-clicks` 1/1 (as the unmutated run of its control). Unit and `apps/web/test`, 367 files in three parts: 4,369 tests, 4,364 passed, 5 failed (below). Architecture: 422 tests, 414 passed, 8 failed (below).
- **On 827e07650 or 25145c90f (review round 1's code):** `line-host-automation` 1/1, `three-in-one-line-hours` 1/1, `time-clock` 30/30, `workflow-happened-clock` 6/6, `time-totals` 15/15, `work-log` 21/21, `step-edges` 12/12, `step-actions` all.
- **On the first join with 262 (43f2dae72):** `owner-clicks-purchase`, `three-in-one-repair-billed`, `owner-clicks-return-credit`: green. On 261 only: `labour-cost`, `time-billing`, `time-billing-invoice-type`, `merge-clocked-time`, `merge-running-time`, `line-rows`, `three-in-one-repair`: green.
- **Controls, all 12 red and restored:** `line-host-` `every-line-adds`, `round-once`, `counted-once`, `time-right`, `line-right`, `company-wall`, `older-runtime`, `step-clock-reads-no-total`; `line-hours-` `never-promised`, `shown-where-it-stands`, `unbilled-said`, `leaving-said`.
- **Red, and not from this packet:** the five unit failures are the same on batch 262's join 4b62de237 alone: `billing-followups`, `billing-many-bindings`, `ready-to-bill` (an import cycle: "Cannot access 'MOST_PERIODS' before initialization"; green on 261) and two tests of `record-wait-truth` (one design is refused though it can end, one accepted though fewer can finish). Architecture: two inventory tests, because 262 lists `approved-linked-step` and `record-move-after` in two unit parts; six that need a real `docker ps` or a lease that cannot be written, as STEPS-1 lists them.
- Not run: full CI, the browser suites. The compile time budget file was run alone: green.

## After the review (ACCEPT at 25145c90f)
- **Found by the whole unit suite, a fault of round 1:** a type that takes no clock (purchase orders, goods receipts) broke its own "Add to this record type" offers, because drafting the clock threw. It is refused when the change is applied, and the page says why (9f5796695, tested).
- R1 cured without a test of its own (a total narrowed by a filter or a window promises nothing about a removed line). R2 cured: "When it is live, place it". R5: the control `line-host-step-clock-reads-no-total`. `document-editor.ts` reaches the removal words through the surface registry.
- "A record with live lines cannot be archived" is proved in `line-host` (refused: "record has active dependent records").
- Open, listed: R3, the refusal is about the clock also when the clock was first; R4, a removal through the assistant does not say that hours leave.
- The review's four points for batch 263 stand in its text and in BATCH-263-NOTES.md: the sentence `notAsked`, the read-back of the other buttons, a test that Close waits for a clock on a line, the race of the two.

## Test it yourself
1. Customize: a "Job" with a line table "Tasks". Add Time entries: the list says "Tasks (lines of Job)". The preview says that the hours are not shown on the Job yet. Make it live.
2. "Hours of its lines, Job: Tasks": untick both places and draft it. The approver reads that no page and no list shows it. Use "Show a total that is live already" to place it.
3. Open a job, "Open line" on a task, clock in, clock out. The job shows "Hours on tasks".
4. On that task open "More": beside Archive stands how many hours leave the job. Remove the line in the job's form instead: Save draft says the same before you confirm.
5. Add Time entries to the lines of an invoice type: the preview says that these hours cannot be added up, and no total is offered.

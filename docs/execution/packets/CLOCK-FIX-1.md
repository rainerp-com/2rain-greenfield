# CLOCK-FIX-1 — correct clocked time, where a clock may start, and a clock for the whole day

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Branch `packet/CLOCK-FIX-1` from `origin/main` `28e63b0b0`. Critical: hours are billed and costed.
Trades that use it: repair shops, fabrication, service calls, deliveries. No trade word is in the code.

## The owner's answer (notes a76b0fcd5 and 47bc51cef on this branch), and how it is built
The question was who may correct another person's time. **Yes to option A, by name.**
1. One new right per record type, "Correct Jobs time". It comes only with the change "Correct time"; the approver reads it by name and who will hold it.
2. Only people the owner names get it. It is marked "by name only", so no role with every right receives it. The owner's seat holds every permission row, so the operation leaves that role out as well, in the release, the gateway and the database (a workspace without an owner seat can still take the change); the compiler refuses a design without either mark. **Today nobody can give a role to themselves (0118), so an owner who is alone cannot correct time yet;** with two owners each names the other. The approver's text says so. Nothing is built around it; the owner is asked. In the local demo, the owner's stand-in does not have it either.
3. It allows correct, add and remove on that record type, in the companies it is held in, with a reason. No pay rates, costs, invoices or approval.
4. Ending one's own forgotten clock without the right (option C) is not built.
5. Taken away, it stops at the next press, also on an open page.
6. All three changes stay closed in the real sign-in until their own full review (`STAFF_KINDS_AFTER_OWN_REVIEW`).

## Slice 1: correct, add, remove
- **An entry is never rewritten.** Each correction is a new version with a reason and who made it; the page lists every version. A removed entry counts nowhere. A running clock can be ended by correcting it.
- **Refused in words:** no reason; a time that does not exist or comes twice that night; To before From; a time still to come; over other time of the same person, a running clock too; a day whose books are closed, the day it leaves and the day it comes to; an entry somebody changed since; an assistant.
- **One rule for invoiced time:** due = its hours now at the rate and rounding it was billed at, less what stands on live invoice lines, plus what live credits of the button gave back. Nothing is ever marked "billed".
- **At 64.00 an hour:** 2:00 is 128.00. Corrected to 1:30, the draft cannot be issued until the button is pressed again: 96.00. Issued at 128.00 the invoice stays, and "Draft a credit for corrected time" drafts 32.00, once. Then 1:45: 16.00 on the next bill, once. Then removed: 16.00 back on that invoice and 96.00 on the first; both are issued, and nothing is due.
- **Voids (2:30 on A 128.00 and B 32.00):** A voided, 128.00 is due again and B stays; B voided, 32.00; both, 160.00. A difference whose invoices changed since it was drafted is refused at Issue.
- **Whose money:** a difference belongs to the customer and currency it was invoiced in. If the record names another now, nothing is drafted: the press names the days, that customer and the amount, to bill by hand (built: words, not a draft for the first customer).
- What somebody credited by hand, on either invoice, lessens what is given back (20.00 by hand, 12.00 by the button) and is never billed again. A person issues every credit; one whose time changed again cannot be issued.
- Times are read in the zone the page showed: an entry's own calendar for a correction. For added time the form names the company's zone, and asks again if that changed before the yes.
- Where time is billed only once approved, corrected hours wait for a new approval. The page says at which stage the record is before the yes ("This Job is Closed, so it is finished now"), also for time that is added.

## Slice 2: at which stages a clock may start
- The owner ticks stages of the record, or of the record whose line it is. A stage where the work is over is not offered and does not compile: nothing leads on and it is not marked in progress, or only a cancelling action leads there.
- The database asks under the record's lock, after the receipt: a stale page, an action's step and a direct call are refused alike, and a repeated press gets its first answer. The page says why instead of offering the button. **Clocking out never asks.**

## Slice 3: a day clock beside the job clock
- "Clock the whole day" puts Start the day, End the day and a Time list on a record type of the owner's own ("Work day"). One day and one job may run at once; two days or two jobs never.
- A day is not offered on a bill, for pay rates or in a total, and none of those compile. It uses the two rights every time block makes; its approver text says so.
- My time shows each day, its time on jobs and its time on no job. 08:00 to 16:30 is 8:30; jobs 08:15 to 10:15 and 11:00 to 14:30 are 5:30; on no job 3:00. A night shift stays one day. If an entry inside the day is withheld from the viewer or too old to be looked at, the page says "Not worked out", never a wrong number.

## Numbers and shared files
- **Migration 0294** (reserved: 0296; numbers must follow each other on a branch, so the join renumbers). It restates `time_apply` (last 0271), `time_entries_for_record` and `time_my_open_entries` (last 0228) whole. The runtime may call two new functions: `time_corrections_for_record` (gate of the Time list) and `time_entries_moved` (tells, in the caller's whole tenant, only whether an entry is still at a revision). No new table.
- Reader 209, operation and page. No new ledger account, no tax, nothing posts or sends by itself.
- 28 controls of TIME-CLOCK-1, TIME-NOTES-1, HAPPENED-1 and BATCH-263 point at the restated functions in 0294; three carry a line more of text, none asserts less. `time-billing` held a line that asked to be changed when corrections arrive; it is.
- **Nothing shared changes:** the shipped application, customers A and B of `company-rule`, and two apps that already clock, cost and bill time (`time-billing-fixture`, `line-host-fixture`) compile to the same bytes on `origin/main` and here. `company-rule-pins.json`: both texts printed and compared; new are only three empty offers, the three kinds and their names.

## Controls
37, all prefixed `clock-fix-`; every one went red here for its declared words. The repository's runner ran 9 (the seven unit ones, `stage-asked`, `stage-of-the-record`), each restored. The other 28 need a database and ran in groups on copies of the tree, each breaking another test of the file, to save hours. Run before round 2, with text that has not changed since: `issue-compares-time`, `removed-counts-nowhere`, `no-overlap`, `closed-month`, `only-this-record`, `page-asks-the-right` and the ones on two presses, two people, the assistant and two days or jobs. Two older ones follow moved code (`block-pairs-new-kind-unanswered`, run red; `htb-hours-billed-twice`, not run). GitHub should run all of these and the 28 re-pointed ones.

## Gates
PostgreSQL 16, Node 22.22.2, the machine's Chromium; passed/failed, on the code of round 2.
- **PostgreSQL:** `clock-corrections` 14/0, `clock-stages` 7/0, `clock-fix-clicks` 1/0 (three changes made live on their Customize forms, a day, a job, a correction, a right taken away, a closed job, a rollback), `time-clock` 30/0, `time-billing` 12/0, `time-billing-invoice-type` 1/0, `labour-cost` 10/0, `merge-clocked-time` 2/0, `credit-ahead-press` 10/0, `-issue` 1/0, `-amounts` 9/0, `-by-hand` 7/0. Before round 2: `line-host` 11/0, `line-host-clicks` 1/0, `workflow-happened-clock` 6/0, `time-totals` 15/0.
- **Unit parts 1 to 5:** 984/0, 1075/0, 967/0, 1215/0, 1076/2; the two (the list of page buttons, the anchors for a new kind) are cured and run again, 14/0. Pair list 851/0: no new combination is refused. Walkthroughs 493/1; the one (the replay case of the day clock) is cured and run again. Compiler 237/0, agent 110/0, integration 476/0.
- **Architecture** 423/6: the six need a real Docker or a user other than root, as in BATCH-268.
- Typecheck, eslint, prettier, `regen-shared --check`, `check:schema`, expected-red `validate`: green. Form and assistant give the same change for all three kinds (unit, scripted model).

## Not verified
Full CI; the join with main, which moved on (RUN-FASTER-1) after this branch was cut; every other PostgreSQL file; the compile-perf, locale and contracts suites; no real model was called. That a company's zone changes between looking at Add time and the yes is built, not tested. Speed of the extra check at Issue was not measured. An older program refusing the release was tested by its reader floor, not by running an old build.

## Limits
- Time can be added only for days on which the person's sign-in was already linked to their worker.
- A wall-clock hour that comes twice (clocks going back) cannot be typed; choose a time beside it.
- An invoice line drafted before this packet keeps no rate; a correction of its time is named, and settled by hand.
- A credit given by hand is never billed again, also when the time is later put back.
- "Person" in Add time lists every account; one without a sign-in at that time is refused.
- The note on the page names what was billed too much before credits given by hand; the button counts them.
- If the credit button is chosen later, it is added by the same form.

## Test it yourself
1. Customize, "Correct time", choose Jobs, and the credit note if you have one. Approve, make it live. Nobody can correct yet, you neither.
2. On the Staff page, make a role that names "Correct Jobs time" and give it to another person. (The Staff page stays closed for this in the real sign-in until the review.)
3. As that person open a job, "Correct" beside an entry, change To, give a reason, read old and new, confirm. The old entry stays under the list.
4. Issue an invoice, correct the time to less, press the billing button: it says how much too much. Press "Draft a credit for corrected time" twice: one credit.
5. Customize, "Where a clock may start": tick Open. Close a job: no Clock in, and the page says why. A clock still running there can be stopped.
6. Add a record type "Work day", then "Clock the whole day". Start the day, clock in on a job, clock out, end the day. My time shows the three figures.

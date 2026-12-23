Verdict: REVISE
53b9c7f71c1a9fae16c2c8d80b3814676caa2781

First round. Read: `git diff 1c2619665..53b9c7f71` (60 files). Run: the packet's own binder and words with node, and a port of its meter check and use count against a plain model (20,000 generated histories each way). No database, no test run.

## Blocking

**B1. A second reading on the day a meter is changed is counted wrong, and nobody is told.**
`meter-readings.ts:79` (order of a day: ordinary, then new meter, then with a reason), `:291-298` (the check), `due-again-read.ts:127-131` (the count).
The check compares with the LAST reading of that day (the new meter's 0), so an ordinary 3 passes. The count then puts that 3 BEFORE the 0, next to the old meter's 500: 3 - 500 = -497.
- Day 1: 100. Day 9: 500. Day 10: new meter 0, then a return reads 3. Day 20: 40. True use 440; the page says -57. Due every 250: shown "Not due yet, 307 left", really 190 over.
- Old meter 500, new meter 0, service finished at 3, all on one day: right after the service the page says 497 used, "Overdue".
- Generated: one reading a day, 0 wrong of 20,000. Several a day, no typing error anywhere: 3,510 wrong of 20,000, 2,794 of them too low; the check refused none.
The record's decision ("later readings of that same day count from the next day's reading") describes something milder than what happens: the count goes down by the whole old meter.
Fix: check a reading against its neighbours at its OWN place in the one order, same day included; and give an ordinary reading after a new meter on the same day a right place (or refuse it and say what to do). Test: both histories above, and the generated one.

**B2. A wrong reading on the finished job itself makes the thing "Not due yet" for far too long.**
`due-again-read.ts:190-207`. Service finished at 900 (typed wrong, really 90). Next reading 120: the page asks why, the person writes "typed wrong last time". Use since the service is 120 - 900 = -780, so: "Not due yet, at 1150 Hours, 1030 left". It is due at 340. The person did exactly what the refusal asked.
The record's table proves only a slip BETWEEN the service and now.
Fix: use below zero cannot be told: status "Not known", with a sentence that names the finished record whose reading is higher and says to correct it there. The same covers a "Last hours" typed too high on the plan line. Test: this case, by hand.

**B3. Saving the edit page of an old reading asks for a reason although the reading was not touched.**
`meter-readings.ts:151-159` treats a field as touched when it is IN the patch. The edit page posts every box of the form (`surface-runtime.ts`, `fieldInput`, `formFieldMutation`: any filled box is `set`) and nothing on the way to the check drops unchanged values. The packet's test sends only `name`, straight to the service, so it does not see this. Claim 1's last sentence is untrue on the pages.
- 500 in the morning and 510 in the evening of one day, both stored without a question. Open the 500 record, correct its name, Save: refused, "The last reading of Hours is higher than this one: 510".
- Records stored before the block went live ("already stored records are not changed"): a Job with hours but no day, or an old drop, can no longer be saved from its page for any reason until somebody fills in a day or an invented reason. A page that works today stops.
Fix: compare day, value (as numbers), link, new-meter and reason with the stored row and leave when none changed. Test: through the page (or a patch with every field), both cases.

**B4. Two rules done by the same record type clear each other.**
`due-again.ts` `bindDueAgain` accepts them (run: no refusal), and the packet offers "several per thing". Machine: "Oil change" every 250 hours and "Yearly inspection" every 12 months, both done by a Job that is Done. One oil job finishes: the inspection nobody made reads "Not due yet, in 12 months". The test design already has the milder form: the machine's "Yearly check" counts every Job about that machine, also one made for a greasing plan line.
The form does not warn; the approver reads "the latest Job that links to it and is Done" twice and must see the trap.
Fix: refuse a second rule on one record type with the same link and an overlapping done stage, with the way out in words (one plan line for each kind of work, or a record type or link of its own). Where a rule on the thing itself is done by a type that also does plan lines about it, say in the approver's sentence that ANY such record counts. Test: both orders, form and compiler.

**B5. The note beside a booking says nothing although the due DATE falls inside the booking.**
`surface-runtime.ts` `dueBeforeBookingsEnd`: `show: ['overdue','soon','later']`. A plan line of 6 months or 250 hours without a usable reading has a date but status `unknown`, so it is dropped, and `more` does not count it either. Due in 30 days, booked for 45: no note. That is the case claim 4 promises to say.
Fix: add `'unknown'` (the `until` filter already leaves only rows with a date in range), and when the answer is withheld or failed say one line instead of nothing (claim 7: "others read that something is not shown"; beside a booking they read nothing). Test: that plan line; and a person without the plan list.

## What held
- Days, months, 31 January, leap days, the company's day (`business_calendar_read`), a booking that ends at midnight, both clock changes: right. One reading a day over any number of new meters: right.
- One writer: page, import, assistant, button, linked move, set link, archive and restore all pass `prepareMutationOnClient`; the check runs on the write's own connection, no second connection under a lock. A type without a meter pays one array filter and never resolves a company.
- Two people on one meter: record row, then meter key; nobody holding the meter key waits for another record row. Two meters written in different order in one transaction can deadlock; the database ends one, and ordinary writes are retried.
- Button: read under the per-record key, so two presses make one. Cancelled lets go.
- Due reads: every list asked whole, names-only and narrowed readers are refused, one company in every table, the right asked again after the read.
- No design without the blocks changes bytes; the older runtime is refused by the operation floor. The reason for two new kinds is true: no kind holds an interval, a meter or a last-done source.

## The signed-in Builder (question 7)
The claim is exact, but the record names one gate of three. (a) `STAFF_REVIEWABLE` in `customization-service.ts:548` lists neither kind; a change set does not help, since it must match one of five known forms. (b) `WITHOUT_STORAGE_REVIEWABLE` at `:567`. (c) the database's `staff_reviewable_without_storage` (0235), so a migration. Also the form on the staff screens.
Smallest safe change: both kinds in all three, exact keys only (as `requireApproval` has), and the worker rebuilds the change from the live design's own offers (as `matchesMoveApproval`). It would admit: a design that makes some saves ask for a reason for everybody who writes that type, makes one button wait, and shows Due to people who may already open every list. No permission, posting, stock or stage. It widens what a review admits: the owner's or orchestrator's word first.

## Controls
All 11 texts occur once and remove what they claim. `due-every-list-asked` removes only the readings' lists; nothing proves the lists of the follow-up and of the record it is about. Missing: the later reading that becomes lower; no day and future day; restore; a cancelled follow-up lets go; the same day (B1); use below zero (B2); the booking note (B5); the two-rule refusal (B4).

## Not blocking
- 500 entered after 510 of the same day is refused although it fits before it (goes with B1).
- A finished job without a day, or with a future day, is not counted and nothing says so.
- An interval of 0, or above 9999, in the record's own field is dropped; with a use beside it the time part vanishes without a word.
- A cancelled stage that can be reopened counts as open: the button waits for ever ("not finished yet").
- A rule's identity is the first 40 plain letters of its name: two long names, or two names in a non-Latin script, are one rule, and the second replaces the first ("Changes ..."). Same for meter names.
- With two rules behind one button only the first is asked (`docgen-capability-executor.ts`, `find`).
- After a new meter with a starting value above a later stored reading, that drop passes unasked and is subtracted.
- Speed: measured with 3 readings a machine. The step `upto` pairs every plan with every earlier reading of its machine: 10,000 plans over a year of daily readings is some 3.6 million rows and will end in "took too long". For one record and for each booking the finished and open jobs of the whole company are read. One read for each booked role, a few on a page: acceptable. Measure once with 300 readings a machine.
- A unit booked on an order's LINE: the note is on the line's page, not on the order. List it.

## Join notes
- BATCH-258 (6a683b6d7, tried in memory): conflicts in `ci.yml`, `package.json`, `reachability-producers.ts` (regenerate), imports only in `surface-runtime.ts`, `docgen-capability-executor.ts`, `document-posting-engines.ts`, one comment in `learn-tour.test.ts` (count the buttons again), and `surface-composition.test.ts` (inherited, not this packet's).
- Operation reader 157: taken by UNIT-EXCHANGE-1 too, and by 258 as a surface reader. 258 holds up to 161; take 162 or higher, above UNIT-EXCHANGE-1. The control `due-older-runtime-refused` expects the text "157": change it with the number. Shards 235 to 237 become 266 or higher (258 holds 265; UNIT-EXCHANGE-1 wants 258 and 259 as well).
- GREEN-TAG-1: a Return that opens a check in one transaction meets the meter check inside it; a lower reading then refuses the whole Return, in words. Test it once, with one connection (`pool-of-one`). A check with a reading is a source of the meter only if the owner says so.
- BOOKING-EDGES-1: its "warn" rule is where "overdue unit booked or handed out" belongs; do not join before its round 5. The note reads `composition.bookings`; keep `resourceId`, `agreed.end` and `titles`.
- UNIT-EXCHANGE-1: after an exchange the note must follow the unit that is out now; check that the live booking names it.
- MERGE-RECORDS-1: finished records keep pointing at the duplicate and only the duplicate is archived. Its readings and finished jobs then do not count for the kept machine, and its plan lines stay due without a name. Either block a merge while a due rule or a reading names the duplicate, or say it in the preview. Decide at that join.

## Not verified
Nothing was run on PostgreSQL or in a browser: the 19 new tests, the 11 red controls, the timings, the deadlock and the B3 refusal are by reading; B1, B2 and B4 by the packet's own logic run in node (the SQL ported by hand). The two live-model drafting cases, a phone, full CI, `check:reachability`.

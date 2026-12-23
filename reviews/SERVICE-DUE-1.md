Verdict: REVISE
3e70da8ebcdc75bba01631e03831478370b0c2f8

Second round. Read: the packet's own commits after 53b9c7f71 (247025f4f, caac89a0c, 03880b630, 68905c3df, 3e4b4ec4b, 1d3e7d32e, e4a33305b, 5dec40138, 3e70da8eb), without what came in from BATCH-257. Run with node: a port by hand of `placedReadings`, `requireMeterReading` and the count, against two models of my own (below). No database, no test run, no browser.

The one order is right. What remains is small, but each of the three gives a wrong "Not due yet" or a silence where the ruling asks for "Not known" or a sentence.

## Blocking

**B1. A drop that nobody explained, stored before the block, still gives a wrong figure, and nobody is told.**
`due-again-read.ts:339-351` (only a drop WITH a reason contradicts a finished job) and `:357-366`; `meter-readings.ts:357` lets drops that were already there stand.
Every business that turns this on with readings already stored can have one: the yes/no "New meter" did not exist then.
- Job finished at 100 (day 1), 500 (day 9), the meter was changed, 3 (day 11), 40 (day 15). The page says "Not known" and names the job as wrong, which it is not. On day 20 the meter reads 140: now "40 used", with a rule of 250 hours "Not due yet, 210 left". Really 400 + 137 = 537: overdue by 287.
- Job typed 900 (really 90), then 120 without a reason, then 1000: "100 used", really 910. This is B2 of round 1, cured only for a drop that has its reason. The plan line's own first figure is cured for both.
The record lists it ("a drop without a reason is taken as a correction, as the approver reads"). The approver does not read that: the sentence (`due-again-offers.ts`) says only that stored records "count too".
Fix: since it was last done, a lower reading with neither a reason nor "new meter" makes the use not known, by the day, with the way out ("The reading of 11 June is lower than the one before it and does not say why. Say there that the meter is new, or why"). Marking it new works: the port then gives 537. Test: both cases, with rows stored before the block, before and after the meter passes the old figure.

**B2. A first date in the future on the record itself hides everything for years.**
`due-again-read.ts:276-281`: `GREATEST(start_day, f.day)`, with no look at today. Point 6 of the ruling is cured for the finished job, not for the plan line's own "Last done".
"Last done" typed 2032 for 2023, every 6 months or 250 hours, last hours 100. A job finished in 2025 at 300 and a reading of 700 do not count: "Not due yet", in 2032, 0 used. Really 400 used: overdue. No note says why.
Fix: a first date after today does not beat a finished record; and it is said, as `notCounted` is. Whether such a date alone reads "Not known" or "starts on ..." is free, but in words. Test: with and without a finished job.

**B3. The note beside a booking says nothing when the booked record has its meter on another record.**
`due-again-read.ts:174`: `COALESCE(about, own id) = ANY(subjects)`. For a rule on the booked type that names "the record it is about", only that other record is compared, never the booked one. `dueOnType` says yes, the read finds no row, and nothing is shown.
A truck is due again every 250 hours, about its engine, which has the hours. The truck is overdue and booked: its own page says so, the page of the hire says nothing. The comment in `due-again-answer.ts` ("is about, or is") promises both. It is the harm of round 1's B5.
Fix: `(about = ANY($4) OR own id = ANY($4))`. Test: that rule, overdue, booked.

## The five of round 1 and points 6 to 9
- B1 cured, in the general case, for everything written since the block. B2 cured for the first figure and for explained drops; see B1 above. B3 cured: values are compared with the stored row, numbers as numbers, blanks as nothing; the test sends every box. B4 cured: both orders, form and compiler share one check, the words name a way out that works. B5 cured for the case shown; see B3 above.
- Point 6 cured except the first date (B2). 7 measured; see speed. 8: all named controls are there. 9: 163 and 266 to 268.

## The models
1. Every way the stored readings can really have happened (all orders within each day that fit figures, reasons and new meters), against the one figure shown: 240,000 generated meters of up to 7 readings, up to 4 a day, jobs, changes and removals, accepted by the packet's own check. 0 wrong. Too careful (one possible answer, shown as not known): 4 of 100.
2. True histories with the true moment of every reading, two or more meters one after another, told in order, late, or with typing errors, corrected, archived and moved to another day on refusal: 3 x 60,000. The differences I looked at were a plan line's first figure on a day of change (my model's own setting), an error nothing later contradicts, or the day the refusal advised (first note below).
With a first figure on the plan line two rare gaps, both in the lines B1 changes: the old meter's last reading on the very day a used, higher meter starts does not contradict a too high first figure (`n.below < c.first_day`; 900 for 90, then 500 and new 600 on one day, then 1100: "100", really 910); and a first figure LOWER than an earlier reading is not noticed (300, then 100 for 310, then 350: "250", really 40; too early, never too late).

## Not blocking
- "Or the new meter a later one" can mislead. First reading ever 178, new meter 13 the same day, moved to the next day as advised; then a service on the true day at 28 on the new meter is stored as the old one's: 150 used, really 0. With an earlier reading it is refused. Advise the earlier day for the old meter first, and the later one only when no other reading of that day follows.
- A reason that stays after the wrong figure was corrected: 900 (now 90), then 120 with its reason; a second reading of that day, 125, is refused, and one already stored makes the day "cannot be put in order". The refusal says "has a lower reading", which is no longer so, and advises a false day. The real way out, clearing the reason, works and is not named. The same when the owner chose an ordinary notes field for the reason: two noted readings on one day are refused though both rise.
- The old meter's last and the new one's first on one day, the ordinary way to change a meter, need two days in the books. That is the ruling; tell the owner.
- Putting back an archived reading that is now lower says "Say why in Reason", which cannot be typed on an archived record.
- "Correct it there" names the finished record also when the later, lower figure is the wrong one. Say that one of the two is.
- The refusal names the last figure and day of the type being written without asking whether this person may open that list: somebody who may only add readings learns it (by reading; the record says so). Everything else on the page, the related record, the note and the button asks for every list, whole, and asks again after the read. Cheap to close: name the figure only when the list may be opened.
- Beside a booking all rules of the company are asked, not those of the booked type: a withheld rule on an unrelated type puts "1 other kinds of due work are not shown" on every booking. A unit whose use is not known and has no date is not mentioned there at all.
- Speed: the claim is not exact. `passed` joins every plan line with a first figure, and every reading with a reason or a new meter, to EVERY reading of its meter. 10,000 lines at 300 readings are 3,000,000 pairs whether they are on 10,000 machines or 1,000, so the measured figure stands for that size; 30,000 lines make 9,000,000. With a reason on every reading it is 300 x 300 for each machine, and the write check does the same under the meter's lock. It fails in words ("took too long"). Correct the sentence in the record and in `placedReadings`; it can be one pass with window functions.
- Two rules with different done stages that one record passes in turn (Done, then Closed) are still both cleared by it. The ruling asked for overlapping stages only.
- "Stands after every reading of its day" is not what the code does with a higher reading of that day (it counts it as later, which is right). Correct the words.

## Controls
29, each text occurs once, each named test exists, each removes what it claims (by reading). To add: one each for B1, B2 and B3.

## Join notes (BATCH-259 or 260)
- Tried against BATCH-259 at 9d1c2889b: conflicts in `ci.yml`, `package.json`, `run-matrix.sh`, `reachability-producers.ts` (regenerate), `component-registry.ts`, `surface-runtime.ts`, `document-posting-engines.ts`, `docgen-capability-executor.ts`, `learn-tour.test.ts` (count again).
- Reader 163 is free there (162 and 171 are taken). The control `due-older-runtime-refused` expects the text "163".
- Shards: 259 holds up to 265; BILL-LINES-STAGE-1 claims 265 and 266, so 266 to 268 clash with it; PART-FOR-JOB-1 has 269 to 272. GitHub's limit of 256 shards: they must be packed.
- `docgen-capability-executor.ts`: the wait for the open follow-up stays inside the per-record key and before the once-store.
- The note: `dueBeforeBookingsEnd` reads `bookings.slots`, `agreed.end`, `resourceId`, `titles`, and `slotBinding(view, slotId)`, which must stay exported. UNIT-EXCHANGE-1 keeps these and adds `exchanged` (its past units need no note): test that after an exchange the note names the unit that is out now. EARLY-OUT-1 moves the start only: no change. BOOKING-EDGES-1: its "warn" rule is where "overdue unit handed out" belongs; a unit still out after its agreed end has an end in the past, so the note then shows only what is overdue or near by use.
- MERGE-RECORDS-1 and GREEN-TAG-1: as in round 1.

## Not verified
Nothing was run on PostgreSQL or in a browser: the 27 PostgreSQL tests, the 29 red controls, the timings, the deadlock retry. My port of the SQL is by hand. B3 and the refusal's figure are by reading. No live model, no phone, no full CI, no `check:reachability`.

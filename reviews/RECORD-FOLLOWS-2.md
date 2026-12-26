Verdict: ACCEPT
eade228d11402c4ad37cafcd49303f1839a83770

Read against 2d55460efb8711cd79faec5167d9df578d25989a, by reading only. No test, database or browser was run for this review; the lane's own results are taken from its record.

## Blocking points

None.

## Filed

1. A job typed by hand followed the single rule of slice 1. Once the company adds the second button, it follows no longer, and the next change of the order's day plans a new job beside it. The brief asks for this, the person reads it before the yes, and the preview in Customize says so (`render.ts` 1448-1465). Somebody has to call off the old one by hand.
2. An order in a stage where it cannot be edited: "Change dates" moves the booking only, as before (`booking-dates-review.ts`, `locked`). The order keeps its dates, so the job keeps its day. The page says that the order's date stays, and not a word about the job.
3. A role without a Hand over: `bookedStep` finds no operation, so the unit is not among the rows locked first and `booking_apply` takes it later. Presses for one unit still queue at its bookings (`lock_record_allocations` comes first). No pair that waits for each other was found. ADR-0094 point 9 already names one older exception, a record shared by all companies with a date and time; not traced further here.
4. A company that changes its time zone after a date with a time was saved: the copied offset may not fit the new zone, and the press may then be refused in words. Not followed to the end; no wrong hour can come of it, because the hour and offset are copied and never worked out anew.
5. No test copies a time on the day the clocks change. By reading, the repeated hour keeps its own offset (`copied-moment.ts`, `date-time-storage.ts`).
6. A total over "what a button made" counts by record type, so with two buttons it counts both jobs. That is what its name says (`made-totals.ts`, `made-totals-read.ts`); there is no choice of one button.
7. The packet's own two: the words "two record types", and the sorting of the list.

## What was checked

1. **Two buttons, one type.** Which job belongs to which rule is asked of the store by the button (`record-follows-host.ts` `madeBy`, `followersOf`; the link alone counts only where the rule writes no choice). So the other button's job, one typed by hand, and one whose choice was corrected are never moved, called off or counted as made. An older record of the first button (`''`) stays that button's. Two buttons cannot stand beside each other unless both write another option of the same field (`document-generation.ts` `markProblem`, `besideProblem`); a button with lines, one per line or one per linked record is refused there. A button cannot be taken away and added again, so its ID, on which all this rests, does not change.
2. **Once.** Migration 0327: `docgen_raised_repeats` is 0274's text plus one case, after `'*'` and before the line case. An empty `source_table` falls through as before. The press asks under the source's key, the insert asks again, the unique index stands, and a restore uses the same rule. A second yes finds the receipt and does nothing.
3. **The other two functions of 0327** are the text of 0325 plus the closed parts `mark` and `moments`. All three have a pinned search_path; no grant, table, right or signature is new.
4. **Change dates as a press.** Order of the locks (`module-runtime-interpreter.ts` `#openFollows`, `record-follows-host.ts` `lockFollows`): press key, release, sorted keys and turns, the record's bookings, company, number series, then the rows, a line before its order. Held against Generate, the edit and removal of a line, the board, another change of dates, a list of steps and an approval: no crossing found. Two presses on one order queue at its key, two on one unit at its bookings. A change of dates locks no invoice line, so batch 274's order is not touched.
5. **All or nothing.** The booking, the order's own Edit and every job go through their ordinary doors in one transaction. Any refusal undoes all. A job that is itself booked for its day refuses the whole press by the existing rule. A job that has begun or is billed stays and is named.
6. **The yes.** The review runs the press and takes it back; the digest is over the full sentences, days and records, and the press compares it after doing the work. Something changed meanwhile gives a new review, not a silent change. A person who may not read a job gets the one neutral sentence, whatever would happen to it. An assistant or the API is refused in words where a job would change.
7. **Time.** Into a date: the day as it was typed. Into a date with a time: that hour and its offset. A date without a time into one with a time is refused, and both must keep the company's calendar.
8. **Company and tenant.** Every new read names tenant, environment and company, or goes through the functions that do. The company is that of the first record as stored.
9. **A company that chose nothing new** has no rule or an unmarked one: the old path, the old store value and the old reader; the new keys appear only where chosen.
10. **Generic.** Nothing reads a word such as out or back; the option, the dates and the actions are all named by the design.
11. **Speed.** Without a rule there is no new question. With one, one read per rule and first record on a press; nothing is added to a list or an ordinary page.
12. **Tests and control.** `record-pairs` (A, C, D, E, L, V) and `record-pairs-booked` (four cases, two presses at once among them) check the stored rows, not only the words. D sets the old row in the store by hand, which is the honest stand-in for an older record. The one control removes the owner from the reach of Change dates and goes red in all four booking cases for that reason. Permissions and company separation have no new rule here; they rest on the unchanged doors and on slice 1's tests.

## Owed by the lane

The full run, with `test/postgres/record-pairs.test.ts`, `test/postgres/record-pairs-booked.test.ts` and `test/postgres/hire-corrections-dates.test.ts`; the control `pairs-booking-leaves-nothing-behind`.

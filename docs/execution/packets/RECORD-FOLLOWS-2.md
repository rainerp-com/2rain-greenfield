# RECORD-FOLLOWS-2 — One list of jobs for delivery and collection: two rules on one record type

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51950247267
Branch `packet/RECORD-FOLLOWS-2` from 2d55460ef (batches 271 to 274 joined). Critical by content: records, bookings. No permission, grant, role, account or tax rule. Migration 0328 (0327 in the lane), operation reader 240, shards 595 and 596 (provisional). No question to the owner. Code review ACCEPT at `eade228d1`; joined in BATCH-275.

## Looked first
- **There already:** `recordFollowers` names an entry by its button, so two entries onto one type fit the stored form. The once-store keeps the button of every record it made (`operation_id`, 0160) and what the record answers for (`source_table`, 0274). "Change dates" (HIRE-CORRECT-1) moves a booking and the two dates of its record in one commit. A date with a time keeps the wall time it was typed as.
- **Missing:** a second button between the same two types was refused unless it copies lines of its own; the store took both for the same thing; which record follows was asked by the type, not by the button; no button could write a fixed choice or copy a date with a time; "Change dates" was refused where a follower would change.

## What a company sets up
1. The button's own form (`declareDocumentGeneration`, no new kind): *Every Job it makes gets [Direction: Back]*. Beside a button that is there already it is asked, with *and every one “Plan delivery” makes from now on gets [Direction: Out]* where that one writes nothing yet. Both name the same choice field and different choices. The first keeps its name, its right and what it made.
2. "A record that follows", once for each button, as before. The date may now have a time: *Starts* and *Ends* of the order itself.
So an order, or each thing on it, has one Out and one Back in one list and one calendar. An exchange is a record of the company's own with a day of its own, and two buttons and two rules of its own onto the same type.

## How it is told apart
Always by the button, never by the order of making, the day or the choice field: a person may correct the field, the job stays its rule's.
- `mark` on a button's `create` target: `{ fieldId, optionId }`. Such a button writes its own ID as what its record answers for.
- Migration 0328 restates `docgen_raised_repeats` from its last text (0274): where either of two is told apart like that, they are the same thing only when one button made both. What the first button made before stays that button's. It also restates `staff_member_closed_part` and `staff_part_waits` from 0325 with the two new parts, `mark` and `moments`. No row, right or signature changes.
- `followersOf` asks the store by the button (`docgen_raised_against`). A rule whose button writes a choice follows only what that button made; a job typed by hand never follows it. A single rule without one stays as reviewed.
- A thing that is taken off its order takes both of its jobs along, and stays where any other job names it, one typed by hand too.
- A button that makes the same type "for each linked record" answers for all, so it is refused beside two such buttons.

## A date with a time
Into a date: the day of the wall time it was typed as. Into a date with a time, both by the company's calendar: that time; the words then say the hour. A date without a time into one with a time is refused: no hour is made up. In the button's change these copies stand apart (`moments`), so the real sign-in can keep them closed. A day worked out from a date with a time stays refused.

## Doors that changed
- **Change dates** (`changeInterval` of a role whose dates follow the record) is itself the press now: first the locks (keys, the record's bookings, company, series, rows, the booked unit among them), then the booking, the record's own Edit and the jobs, in one commit. The review shows the sentences and the yes binds them; the booking's approval is bound to that commit, and the rehearsal needs none (0268). Assistant and API are refused in words when a job would change, as at every other door.
- Save, stages, restore, lines, the board: as in slice 1.

## Not in it
Hours typed only in Hold and kept on no date of the record. A stop of the charge before the return: its day is a booking's event, not its end. The press "Exchange" of a booking makes no record by itself. A button that copies lines writes no choice. A day worked out from a booked date.

## Controls (`test/evidence/RECORD-FOLLOWS-2.expected-red.json`)
`pairs-booking-leaves-nothing-behind`: bookings, the only one of the five areas it touches. Red with its four tests and restored. The 682 older controls on the changed files find their text once; 19 of them name functions that 0328 states again and point there now, and `clock-fix-credit-waits-in-worker` has its new text. Those were not run red again.

## Gates (Node 22.22.2, PostgreSQL 16 in the sandbox)
- Types, the production build, lint and format of the changed files, `regen-shared --check`, shards packed (596): green.
- PostgreSQL, own: `record-pairs` 7, `record-pairs-booked` 5: all pass.
- PostgreSQL, neighbours, all pass: record-follows 9, -people 5, -steps 5, -doors 5, -billed 1, -posting 1, -clicks 5 (Chromium); batch-274-line-leaves 4, -followed-plan 1; hire-dates 6; hire-corrections-dates 1; booked-stages-lock 6; many-makers 14, -linked 12; company-rule-two-buttons 1; made-totals 3; role-choices 12; staff-finished-goods-closed 1; customer-link-days 10.
- Unit, compiler and integration: every file ran, some before the last small commits; the files those touch ran again. All pass but `new-change-kind` (one of six), red at 2d55460ef too: its script looks for text that batch 274 moved.
- Architecture: red here are three of `dependency-boundaries` and one of `repository-hygiene` (they need Docker), two of `test-lock-observability` (a user who is not root), and two more of it, "each derived container-bearing entry point" and "the matrix downgrades only after its last": the first is red at 2d55460ef too, the second gives the same reason (`test:unit:core:4`) and was not run there.
- Database picture: three functions changed. This sandbox sorts functions of one name in another order than the file, so only those three texts were taken over; all rows are the same.
- Not run: the whole matrix, `check:language-coverage`, the other PostgreSQL files, a click through Customize's form in a browser (the form is tested by its posts), a live company that goes from one rule to two by an upgrade (its stored row is tested, D in `record-pairs`).
## Filed
- Two rules of one type both say "The two are two record types: each has a list of its own"; the sentence after it names the others in the same list.
- The list of the jobs is sorted by day and driver as every list is; nothing was built for it.

## Test it yourself
1. Customize: a type Job with a choice Direction (Out, Back), a Day and a Driver, linked to the order. On the order add "Plan delivery", which copies the first day, then a second button "Plan collection", which copies the last day, writes Back, and lets the first one write Out. Then "A record that follows", once for each. Publish.
2. Confirm an order from 3 to 10 June: you read that a Job (Out) and a Job (Back) are planned. Both stand in the list Jobs.
3. Change the last day to 12 June: only the Job (Back) moves. Start the Job (Out), take the order back: the Job (Back) is called off, the other stays and is named.
4. With a booked order, let the rules follow its Start and End and press "Change dates": the page names the job that moves before the one yes.

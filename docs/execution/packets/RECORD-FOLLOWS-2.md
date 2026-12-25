# RECORD-FOLLOWS-2 — One list of jobs for delivery and collection: two rules on one record type

Status: BUILDING
CI tier: pending full
Branch `packet/RECORD-FOLLOWS-2` from 2d55460ef (batches 271 to 274 joined). Critical by content: records, bookings. No permission, grant, role, account or tax rule. Migration 0327, operation reader 240 (provisional). No question to the owner.

## Looked first
- **There already:** `recordFollowers` names an entry by its button, so two entries onto one type fit the stored form. The once-store keeps the button of every record it made (`operation_id`, 0160) and what the record answers for (`source_table`, 0274). "Change dates" (HIRE-CORRECT-1) moves a booking and the two dates of its record in one commit. A date with a time keeps the wall time it was typed as.
- **Missing:** a second button between the same two types is refused unless it copies lines of its own; the store takes both for the same thing; which record follows is asked by the type, not by the button; no button can write a fixed choice; no button copies a date with a time; "Change dates" is refused where a follower would change.

## What a company sets up
1. The button's own form (`declareDocumentGeneration`, no new kind): *It writes [Back] into [Direction].* Beside a button that is there already it is asked, with *and “Plan delivery” writes [Out]* where that one writes nothing yet. Both name the same choice field and different choices.
2. "A record that follows", once for each button, as today. The date may now have a time: *Starts* and *Ends* of the order itself.
So an order has one Out and one Back in one list and one calendar. The exchange is a record of the company's own with a day of its own and two buttons and rules of its own onto the same type.

## How it is told apart
Always by the button, never by the order of making, the day or the choice field: a person may correct the field, the job stays its rule's.
- `mark` on a button's `create` target: `{ fieldId, optionId }`. Such a button writes its own ID as what its record answers for.
- Migration 0327 restates `north_star_internal.docgen_raised_repeats` from its last text (0274): where either of two is told apart like that, they are the same thing only when one button made both. Rows made before by the first button stay that button's. No row, right or signature changes.
- `followersOf` asks the store by the button (`docgen_raised_against`). Where two rules share a type, only what the button made follows; a job typed by hand never does. A single rule stays as reviewed.
- A button that makes the same type "for each linked record" answers for all, so it is refused beside two rules.

## A date with a time
- Into a date: the day of the wall time it was typed as. Into a date with a time: that wall time, both by the company's calendar. The words then say the hour too. A date without a time into one with a time is refused: no hour is made up.
- The button copies these too. Days worked out from a date with a time stay refused, because a booking may move them unseen.

## Doors that change
- **Change dates** (`changeInterval` of a role whose dates follow the record): it is the press now. First the locks of the follow (keys, the record's bookings, company, series, rows, the booked unit among them), then the booking, the record's own Edit and the deeds, in one commit; the review shows the sentences and the yes binds them. The booking engine joins that commit instead of opening its own, and its approval is bound to it.
- Save, stages, restore, lines, assistant, API, file: as in slice 1.
- Functions: `followersOf`, `followSources`, `lockFollows`, `#followedBy`, `#followReach`, `#editOwnerDates`, `BookingCapabilityExecutor.execute`, the docgen press, `raisedStanding`, `besideProblem`, `documentGenerationProblem`, `bindRecordFollowers`.

## Not in it
Hours typed only in Hold and kept on no date of the record; a charge that stops before the return (its day is a booking's event, not its end); the press "Exchange" of a booking makes no record by itself.

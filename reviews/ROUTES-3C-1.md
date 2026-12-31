Verdict: REVISE
9f66c93fd34167f832d63ac41207e74660279698

Read of the difference from 0a74f34d82, with the page of slice 3 as a design, the note FOR THE LANE (b052e5ae51) and the should of the last read. With git only; nothing was run. Two musts, both small, both in `packages/postgres-provider/src/place-plan-engines.ts`. No fault was found in what is written: all or nothing, the locks and the rights hold.

## Musts

**1. The undo that is promised before the yes does not bring back the order.**
- The review says: "Put each one back by its link and its number, as 'Where it is now' says. That brings back all of it." `place()` in `partsOf` prints `number ${stop.at}`. That is the turn it is reached in (1, 2, 3; `PlannedStop.at` is `index + 1`), not the number that stands in the record.
- Example: A 10, B 20, C 30 in one trip, and the plan takes B out. The page says "number 2". A person puts B back with 2, and B now goes before A (10). The trip runs in another order than before, and the person was told it was the old one. Numbers with gaps are ordinary: `ordersFor` keeps them, and taking a piece out leaves one.
- A piece that was in none and gets another number is shown as "in none" alone: its old number is told nowhere.
- The test does not see it: the piece it looks at has turn 2 and is second.
- **Cure:** print the stored number (`stops.get(id)!.order`) under the name of its field, also for a piece in none whose number changes. One test with the numbers 10, 20, 30: undo as the page says, and the old order stands again. The step catalog's `undo` says the same sentence and is right after that.

**2. A piece that may not be changed blocks the whole day, and is often not named.**
- The record says of this: "it is named, and nothing is written". `about()` adds the title only where the refusal has a sentence. `changeLink` has none for the reasons `stage`, `notAllowed`, `notFound`, `moved` and `rests` of the link gateway. Then the person reads only "It cannot be changed now. Nothing was changed."
- Example: one of 40 free pieces stands in a stage that closes its edit. The review itself is refused, at every press, and nobody can tell which of the 40 it is. The button is of no use for that day.
- **Cure:** in `about()`, always say which one, with a general sentence where there is none ("“X” may not be changed as it stands."). One test: a free piece in a closed stage is named in the refusal. Better still, see should 1.

## Shoulds

1. Leave a piece whose link or edit is closed by its stage out of the plan, as "Not placed" with why, instead of refusing the day. The stage is known before the search.
2. "Fit in" says "“Book the new times” sets back what the plan names". It books the time the trip needs. Something booked until 10:00 for a trip back at 09:00, made longer to 10:30, comes back as 09:00, not 10:00. Say "to the time the trip needs then", and name the time it has now, as is done for the others.
3. A piece that says no day and lacks its pin, its minutes or an amount is dropped without a word (`undated` in `reviewOf`). Say how many.
4. The review holds up to 20 trips and all their pieces for writing while it tries them (7.6 s measured). Whoever saves one of them meanwhile waits or is refused. Write it under "Limits".

## What was looked at and stands

- **RULE ZERO.** One general entry in the step catalog, one choice of five in the place plan that exists; no type, trade or page is named. The tests use a made-up type. Leaving out a change kind of its own is right: nothing else reads these choices.
- **The three points of the note.** (1) Every link and number goes through `doOnce`, and `closedTo` is asked for each trip that gets or loses something, once it is held. A piece that changes trips always brings both trips into the set. (2) The undo is said, but see must 1 and should 2. (3) An unnamed role moves along by the same date field, date by date, which is what the writer (`#settleSetDates`) asks for. A test and a control stand.
- **"Fit in" and "Book the new times"** through the changed function: same order of locks, the same comparison under them, the same last check. Only what puts or moves a piece asks `closedTo`, as before. No harm found.
- **Two at once, a change between, a stop in the middle, a press twice:** the plan is made anew at the yes and compared, compared again under the locks, and is one transaction; the first write (link, or else number) is what the second press is known by. Tested on the database. The record says openly which two have no control, and why.
- **Booked:** nothing booked is written. Each trip is planned to the earliest end of what it booked, and checked again after the writes.
- **Rights:** `planDayRests` adds the two new fields to all the plan rests on, for the button and the reading alike; tested and controlled. The right to change the link and to edit are both asked.
- **The thread** has no database, no environment and an end; it is built like the one of `file-rows.ts`. The build itself was not run in the lane: the full run will show it.
- **The controls** aim at the lines they name.

## The owner's list

No new right, function, login, role, table or migration, checked against the difference. New number of a reader: surfaces 416, provisional. Closed until the owner's yes: the button "Plan a day". One press can then change the trip and the turn of 40 pieces of work, after a person read the plan and said yes.

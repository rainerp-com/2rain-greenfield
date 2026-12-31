# ROUTES-3: trips and stops, planned with general blocks

Status: DESIGN (built: [ROUTES-3A](ROUTES-3A.md), [ROUTES-3B-1](ROUTES-3B-1.md), [ROUTES-3B-2](ROUTES-3B-2.md), [ROUTES-3C](ROUTES-3C.md); the pages of slices 2 and 3 stand at the end, as built)
CI tier: pull request

**Which blocks make this, and can a company build the same without us?** Its own record types with links, numbers, addresses and dates with a time; a work plan "at a place"; "What fits"; a list over an engine's rows; a rule on an action. Yes: all of it is said in Customize, by hand or through the assistant, and taken off there.
Design: [ROUTES-2-design](ROUTES-2-design.md). Engine: ROUTES-2A to 2D, merged unchanged. Base: main 0e3b8857d (batch 286).
"Trip" and "stop" below are our words for two record types a company names itself. No code, label or test helper names a trade.

## Grants and new rights
**One new right, NOT approved yet:** a set whose times can be changed mints “Change times of <the set>”, as Hold, Confirm and Cancel each have one. It is given by name only: no role has it until the company gives it to one, and nothing uses it while the part is closed. (Slice 3B-1.)
Otherwise none. No new login, function that a login may call, role, permission or table in slice 1. Migration 0404 (provisional) only writes one more line into the list of closed parts (`staff_member_closed_part`).
Slices 2 and 3 use the booking writer with the rights a person has today. If one needs more, it is listed here first and the slice stops until the owner answers.

## What main has now that the design did not know
| On main | What it changes |
|---|---|
| Readers of `engine-sources.ts` (SMART-LIST-1): lists, views, conditions, totals, cards, CSV, and a source as a part of a record's page | The list "for each stop" needs no page of ours. The plan is a source with a ready list that a company takes over and changes |
| Figures beside a record, with `rests`, `wholeQueryIds`, `own` and `hidden` | Who sees what is asked by the block from what the engine declares |
| Conditions on an action through `record-fact.ts`, refuse or warn, under the lock of the record | The Leave condition is one more fact, not a new kind of rule |
| Dates with a time (`addDateTimeField`) | Windows and leaving are real moments. The design's "times of day are missing" is solved for reading |
| Work plan with several places, own hours, "Use these dates" | It stays as it is. Slice 2 reads hours, days off and bookings the same way |
| Clocks that start workflows; workflow proposals | Not needed before slice 4 of the design |
| Totals of lines kept on a record | "Over all lines of the stop" is that block: the amount names the total. No adding up of our own |
| `companyListOf`, `titlesOf`, `linksOf` | Used again |

## Widened and new
| Block | | |
|---|---|---|
| `engine-sources.ts` | widened: provider `northstar.routes` | source `source.stops`, one row for each stop; two figures on the trip |
| `record-fact.ts`, `guardMove` | widened: condition `planHolds` | "All that the plan checks holds", refuse or warn |
| Work plan at a place | **new change kind** `declarePlacePlan` | see the reason below |
| What fits | **new change kind** `declareLoadLimits` | what stands on what, and one limit at a time |
| Order, windows, places, amounts | nothing | ordinary fields and ordinary edits |

**Why the work plan at a place is not a branch of `addWorkPlan`.** That change IS one page: its stored form is a surface with a digest and a chain of revisions, and it cannot be saved without the hours a piece needs, the diary of a machine and its working hours. A stop has none of the three. A type has at most one, while the design wants a place plan beside a shop plan. The place plan draws no page: it says what the engine reads, and lists draw it. So nothing is there twice. In Customize it stands as "Work plan: the work is at a place". A reader who disagrees: write FOR THE LANE; the engine, the source and the fact stay the same either way.

## What a company says
**Work plan at a place**, on the stop: the link to its trip; the number that gives the order; the address; from and until, and whether to begin or to finish within them; minutes there; on the trip: when it may leave, when it has to be back, the address it starts from, and where it ends (there again, or at the last stop); a speed in km an hour; the stages of a stop that do not count, such as cancelled.
**What fits**, on the same plan:
- *What a stop does:* one choice field, whose options mean brings, collects, or loads again at the start.
- *What it stands on:* a link of the trip (a vehicle, a trailer), and by which choice of the stop it stands there; from one end or reachable anywhere; minutes to move one thing aside, or not at all.
- *One limit:* its name; the amount on the stop, or on what the stop links to, the first filled in counts (the unit before its model); over which carriers; what counts already (empty weights); the most, on a carrier; all together or each piece; stop or warn; and where nobody gave the most: stop, or say "not checked".
A deck, a pulling limit, a combined weight, pallets and a height are that one form.

## What a person reads
The list, a row for each stop: trip, stop, order, driving minutes and km from the one before, arrives, begins, leaves, waits, late by, on board after it, latest leaving of the trip, holds (yes, no, not known) and why in words. Rows of the last days and all to come. On the trip: latest leaving, and holds.
Straight line between two pins, at the company's speed. The list says that these are estimates and no roads.
**Only pins a person set count.** Whether pins found by the map service may feed an estimate is question 1 of the design and open.
**Where something does not hold** the times are still told, as if one came late, and the row that fails says why and by how much. Where a place, a number or the leaving is missing: "not known", never zero, with what is missing.

## Refusals
In Customize: a link, field or stage that is not of these types; from and until the same field; a date without a time; a speed outside 1 to 200; the same limit twice; a limit over something the plan does not name; a change that changes nothing; a type every company shares. A plan that an action waits for cannot be taken off first.
At the action: "“Order 3, Mill Road” is reached at 10:15, 15 minutes too late." and the like, each with its row. A person who may not read what it rests on is told only that the plan does not hold, or is not known, without which, how much or where.

## Two people, undo, a changed design, rights, companies
- **Once only:** slice 1 writes nothing but what a person types. The condition is asked under the lock of the trip, and holds its stops and carriers still while it is asked (`FOR SHARE NOWAIT`; busy is said).
- **Undo:** ordinary edits, with their history. Taking the plan off takes its limits with it and leaves every record alone.
- **A changed design:** a field or link a plan names cannot be retired while it does; a list over a source that is gone idles, as with every engine.
- **Rights (as corrected by the design read, Must 1):** every time, "holds" and "why" rest on all they are worked out from, list by list and field by field. Who may not read one of them is told nothing of the plan, and never which part it was. A type with an address cannot be kept to one's own records at all (a rule of the platform), so "only my trips" cannot be said yet.
- **Companies:** one company, its zone, its records. A shared vehicle type is refused.

## Closed places
| Place | Says |
|---|---|
| `STAFF_KINDS_AFTER_OWN_REVIEW` | `declarePlacePlan` and `declareLoadLimits` wait |
| `STAFF_PARTS_CLOSED` and its list in the database | `guardMove`: `kind=planHolds` |
| Lists over an engine's rows | closed already (`saveListView`: `listLabel`) |

## Cost
Nothing is stored but the design. One read gives at most 5,000 stops of 1,000 trips; more is refused in words. 200 stops on one trip at most. On 10,000 records: measured in slice 1 and written here.

## Slices 2 and 3 in short
2: `fitInRoutes` beside the plan that stands, up to five places with their reason; one yes through the booking writer that is there, all roles from leaving to return, checked again under the locks. Loading places are a bookable type. 3: `planRoutes` in the worker, preferences in minutes, "keep". Each gets its own page of design here before its code.

## Left out
Map service, tracking, texts and calls, the customer's page, plans the AI uses by itself (owner's yes). Lines as single pieces with a size each. Collected at one stop and brought at another: the engine has it, the block follows in slice 2, where work is placed whole.

# The page of slice 2: fit in one, and use it (read: REVISE at 54eb0a1ce2, cured here, built without a second read)

**What a person does.** On a piece of work that is in no trip they press a button the company added ("Fit in"). They read up to five places in trips that are there: which trip, between which stops, leaving, back, what it adds in minutes, and why others do not fit. One choice shows the old and the new plan of that trip and what is booked; one yes writes all of it or nothing.

## Must 1: general blocks for every press
Entries of `STEP_CATALOG` with an engine half (`step-engines.ts`), behind buttons a company adds, words, moves and takes off (`addPopupActionRevision`, `engineAction`): **`fitIn`** on the work, **`bookNewTimes`** on the trip. The places are the choices of one ask; old and new plan are the part `changes`; the comparison is `stillAgreed`; a second press is `did`. No page of ours. New in Customize: `declarePlacePlan` says which link of the trip goes with which booking role.

## 3B-1, built: the booking writer, for every company's sets
1. **A fourth act, `changeInterval`:** all members at once, each to its own time. Same group, same locks in one order, each member's own right and stage limit, the free time asked without its own old time, one receipt. The record's own two dates are written once; roles that stand by one date get one time.
2. **A role books what a link names, when all are booked together** (its own Hold can still book another one). Where the company says so it is left out exactly while that link is empty. Read by the writer from the locked record, at hold, confirm and change; Cancel is always there. Fewer than two left: the one role is booked by its own hold and confirm.
3. **A trailer that joins** a booked trip: later.

## Must 2 and 3: one yes, in this order, in one outer transaction (`commitConfirmedSteps`)
1. The booking, if one has to change, through its own door: its lock order is the one everybody follows. Else the lock of the trip.
2. The trip, every stop that is written and the work `FOR UPDATE NOWAIT`, all else the plan reads `FOR SHARE NOWAIT`. The work must still be in no trip.
3. The plan is read anew and compared with what the person read. Not the same, or not "holds: yes": all goes back.
4. Each edit through its own ordinary door, with history and what follows.
**What is booked is compared with the trip**, by the list, "holds" and the Leave rule alike, and with EVERY live booking of the trip in a named role, not only with those of the set (a role's own Hold does not look at the link): another one than the link names, a link filled and nothing booked, booked and the link empty, begins earlier or ends later than booked. Each is "does not hold", in words. An ordinary edit stands; "Book the new times" puts the booking right, or says who is in the way as far as the person may read it. Longer than needed is said and only warns.

## Must 4: what is hidden stays hidden
A time or a name of another booking only for who may read it; else "not free then". Offers and reasons rest on `planRests` with the lines' lists, on the bookings of the trip, and on what "must match" reads. Trips left out: "some are not shown", with no count and no name. The order of the places uses minutes only.

## Must 5: cost
Nobody else moves, so it asks trip by trip: only trips whose time can meet the window of the work, the shortest detour first, one budget for all, and it gives way to other work between two places. It says "looked at 60 of 200" when it stops early. Measured: 200 trips of 10 stops, one of 60.

## Must 6: unknown is not offered
Work without a pin, minutes or an amount that a limit asks for gets no places, only what is missing. A trip that is not "holds: yes" gets no offer and is named with why. "Not checked" is said beside the offer. At the yes "not known" refuses like "no".

## After leaving, closed places, controls
After leaving: the stages in which a role may be moved, chosen by the company (`limitBookingStates`), decide. Closed until their own review, in both lists: the two parts of a set, the two entries (every `engineAction` is), the roles in a place plan.
Controls: two yes at once; a digest of before; a role left out though its link is filled; times changed without each member's right; a refused edit after the booking was changed; the work already in a trip; another vehicle than the booked one.

## Later, not now
A new trip, a trailer that joins, loading places, undo as a press (taking the stop out and "Book the new times" does it with the same checks).

# The page of slice 3: plan a day (3C, the last slice)

**What a person does.** On the list of the pieces of work they press a button the company added (“Plan a day”) and name a day. They read who would go where and in what order, beside how it stands now, what was not placed and why, and what was left as it is and why. One yes writes all of it or nothing.

**General blocks.** One entry of `STEP_CATALOG`, **`planDay`**, with an engine half, behind a button of a list that a company adds, words, moves and takes off. No page of ours. “What matters most” and “keep” are said in `declarePlacePlan`, which is widened: they are said of that one plan and nothing else reads them, so a change kind of their own (`declarePlanPreferences` of the design) would be a second place for one thing.

**What a company says, all of it optional:** the whole number that says how urgent (higher goes first; empty is 0); the yes/no that says “keep it where it is”; and in minutes: what one more trip on the road is worth, what a minute of waiting is worth beside a minute of driving, and what each minute is worth that the longest trip is longer than the shortest.

**What is planned.** The trips that may leave on that day, 20 at most; what is in them, 100 pieces at most; and what is in no trip and may be done on that day. More is refused in words. **One yes changes the trip of 40 pieces at most** (each is read and tried by itself, some 0.16 s, and a review may take 15 s): the most urgent first, then what shuts first, and the page says how many wait for the next press. Work that says no day at all is taken along only if all of it still fits; else the page says that none of it was.
- Left as they are, and named with why: a trip that has left or is out (`closedTo`), one with something not known, one that books something else than it names, one that goes back to load again (the search would have to make records for that). A piece in a trip that its stage lets nobody change stays as one that is kept does, with its number.
- **Order of what counts:** limits; the more urgent; what is in a trip already before what is not; then the least minutes. So something less urgent, or something for which its trip has no room as it stands, can come out: it is in no trip then, and the review names it with where it was.
- **Keep:** it stays in its trip and begins when it does now. A plan in which the check says otherwise is not proposed: that trip is then left as it is.
- **It changes only for a reason:** where the plan is not better than what stands by a minute at least, nothing is to be done; and nobody changes trip or turn for less than that.

**It stays inside what is booked, and changes no booking.** A trip that is booked is planned from its leaving until its booking ends, by all roles the plan names. One that books nothing yet: until it has to be back, else until the day ends; the review says that it is to be booked after. Longer is “Fit in” or “Book the new times”, one trip at a time. Why: new times for twenty trips at once would take the diaries of twenty sets in one transaction, and one that is not free would stop the whole day.

**Undo, said before the yes.**
- *Plan a day:* nothing booked and no date of a trip changed, so putting the pieces back by their links and numbers brings back all of it. The review shows where each one was.
- *Fit in* makes all longer that was booked together. “Book the new times” sets back what the plan names, and whoever follows the same dates of the trip. Who else was made longer is named in the review of “Fit in” with the time to set back, and “Book the new times” names who stays booked for longer than the trip.

**How it holds.** The search runs in a thread of its own, two at a time, counts steps and reads no clock: the same day gives the same plan. The answer stands nowhere: at the yes everything is read and planned anew, and another day than the one read is refused. Then `doOnce`, widened from one trip to several: trips, pieces and what they link to held in one order, `closedTo` asked of each trip that gets or loses something, all compared, every link and number through its ordinary door, and each trip checked once more. Every route is checked by `planTrip`, which the list uses, never by the search alone.

**Rights.** None new. As “Fit in”: all that the plan rests on, whole, and the two fields of this page; the right to edit and to change the link.
**Closed** as every button that starts an engine's action.
**Controls:** a trip that left between the look and the yes; a day that changed; one refused edit takes back all; who may not read “urgent” has no button.
**Not here:** a new trip, another round to load, another person than usual, “must match” (the booking obeys it), wishes in words.

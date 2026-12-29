# ROUTES-3: trips and stops, planned with general blocks

Status: DESIGN (slice 1 is built: [ROUTES-3A](ROUTES-3A.md); the page of slice 2 stands at the end and waits for its read)
CI tier: pull request

Slices: 3A built, 3B designed below, 3C after 3B.

**Which blocks make this, and can a company build the same without us?** Its own record types with links, numbers, addresses and dates with a time; a work plan "at a place"; "What fits"; a list over an engine's rows; a rule on an action. Yes: all of it is said in Customize, by hand or through the assistant, and taken off there.
Design: [ROUTES-2-design](ROUTES-2-design.md). Engine: ROUTES-2A to 2D, merged unchanged. Base: main 0e3b8857d (batch 286).
"Trip" and "stop" below are our words for two record types a company names itself. No code, label or test helper names a trade.

## Grants and new rights
None. No new login, function that a login may call, role, permission or table in slice 1. Migration 0404 (provisional) only writes one more line into the list of closed parts (`staff_member_closed_part`).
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

# The page of slice 2: fit in one, and use it (DESIGN READY ROUTES-3B)

Nothing of it is built; it waits for a read. **What a person does.** On a piece of work that is in no trip: "Fit in". They read up to five places: which trip or a new one, between which stops, leaving, back, what it adds in minutes, and why the others do not fit. One press shows the old and the new plan of that trip and what is booked; one yes writes all of it or nothing.

**What is booked, by roles the company has already.** The trip books its vehicle, trailer and person as any record books: roles with `addBookingSlotTasks`, and a set over them with `declareBookingSet`. The place plan only names which link of the trip goes with which role. No new kind of booking.

## The booking writer is widened, for every company's sets
Facts: a set knows hold, confirm and cancel; one member's times cannot be changed (`booking.groupOperationRequired`); a set takes all its roles or none (`booking.incompleteSlotSet`), at least two.
1. **A set changes its times.** A fourth act of a set, `changeInterval`, for all its members at once: same group, same lock of all diaries in one order, each member's own right and stage limit, the free time checked for each with its own old booking left out, one receipt. This is what a single booking has. Offered in Customize as "its dates can be changed" of any set, also where no trip is near. Not chosen: cancel, hold and confirm in one go. It would lose the booking's identity, its history and what is billed by it, and let go of the vehicle for a moment.
2. **A role may be left out.** A set says which roles are "only if chosen". On hold, such a role is left out exactly when its link on the record is empty, checked by the writer against the record, never taken from the request. What was held is pinned as today, so later acts want the same members. Fewer than two left: the one role is booked by its own hold and confirm, which is there today.
3. **A trailer that joins or leaves a booked trip** is no change of times: the old set is cancelled and a new one held and confirmed, in one transaction, and the person reads that.

Both are new texts of functions that exist (`booking_apply_kit`, called by `platform.booking_apply`). **New function a login may call: none. New right: none, new table: none.** Each act needs the rights it needs today: to change the booking, the trip and the stops, and to read the vehicle. A person who lacks one gets no press and reads why.

## One yes, in this order, in one transaction
1. The writer locks the diaries of vehicle, trailer and person, all in the one order it has; then the trip and those records (its own order today).
2. It changes or makes the booking. Somebody else has the time: refused, nothing is written.
3. Inside the same transaction, where a booking's dates are written onto its record today (`settle`), the plan is read anew: the trip, its stops, amounts, limits, all held still (`FOR SHARE NOWAIT`), and checked by `checkRoute`.
4. What comes out is compared with what the person read (a digest over stops, order, times, limits, amounts, bookings, their revisions). Not the same, or it does not hold: all goes back, and the page shows what stands now.
5. The stops and the trip are written by the ordinary edit (`invokeAll`), with history and what follows.
So two people who each add 5,000 to 4,000 under 10,000 meet at step 1; the second reads 9,000 at step 3 and is refused. The same key twice answers the same.

**A trip that is no record yet** is made first, in the same transaction, by the company's own create action.

## After the yes
- **An ordinary edit makes the trip longer than its booking.** The edit stands. The list and the trip then say: "It is booked until 14:00 and is back at 15:10." It counts as "does not hold", so the Leave rule stops it. One press, "Book the new times", with a yes, changes the set, or names who is in the way as far as the person may read it. A trip that became shorter says so too, and warns only.
- **Undo:** one press puts back the plan of before, as a new yes with the same checks: the set gets its old times, the stops their old order. Not when anything of it changed since: then it is a new plan. Never after leaving.
- **After leaving** (a member is in use) no yes of this kind; slice 4 of the design.

## What is offered
`fitInRoutes` beside the plan that stands: nobody else moves. "Must match" (`declareResourceEligibility`) goes into the search as "not suited", from the very rule the booking obeys, so nothing is offered that the booking refuses for that. Working hours, days off and other bookings bound each vehicle's day; one the person may not see: that vehicle is "not shown here", without a time. Collected and brought: both or neither.
**Loading places:** a loading place is a bookable type of the company with "how many at once" (it is there). The trip's role for it is booked from the start of loading to leaving, in the same set. The search reads what is taken as `taken`.

## Refusals, closed places, controls
In words: "Lorry 2 is taken from 09:00 by a booking you cannot see." "The plan changed while you read it. This is how it stands now." "“Trailer” is chosen on the trip and not in the set." Closed: the two parts of a set and "Use this plan" wait for their own review, in both lists.
Controls: two yes at once; a digest of before; a member left out though its link is filled; times changed without each member's right; a second company's vehicle; a refused edit after the booking was changed.

## Questions to the reader
1. May the fresh reading and the edits stand in the `settle` step of the booking press, or is the other way round wanted (edits first)? My advice: the booking first, because its lock order is the one everybody else follows.
2. The set acts are money-near for rentals (billing reads booked time). Should they land as a packet of their own before slice 2? My advice: yes, as ROUTES-3B-1.

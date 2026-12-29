# ROUTES-3: trips and stops, planned with general blocks

Status: DESIGN (note before slice 1; building goes on meanwhile)
CI tier: pull request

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
- **Rights:** the whole route decides each row. So stops, carriers and what they link to are `wholeQueryIds`: who is kept to their own stops gets nothing. Trips may be kept to one's own. Loads are a part of their own: who may read stops but not a vehicle gets times and no loads, and "Something not shown to you counts too".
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

Verdict: REVISE
2164580810656dcd61a843282b397183a6e20f5a

Design read of KIND-COUNT-1 on base cbb12a54e, with the first code 6f1013a75f6d13dc1d1ee19ecaca4fbb00e23e8a as far as it shows what the design means. Read by `git show`, `git grep` and `git diff` only; nothing was run. The direction is right: the engine of G19 is reused, one row is locked for the kind, the pick becomes a booking by name, nothing is cancelled by itself. The brief's example comes out: 1; 0 after the loss; 0 after the pick; 2 after the cancellation. Seven points must stand in the record before more code. Each is a wrong booking, or stock that leaves under a promise.

## Blocking

**B1. At a shortage the pick at the counter is refused or allowed by chance.** `booking_class_check` forgives the shortage per booking (`prior_answers`), and which booking counts as the short one follows from start, end and then the random booking number.
- Three pumps, 10 to 12 June: Alder has P-1 by name, Birk and Cedar each asked for one. P-3 is lost, so one is short. Birk comes first and P-2 is picked. If the engine had marked Cedar as short, it goes through. If it had marked Birk, his claim ends, Cedar is not forgiven, and "stop" refuses with `classCapacityTaken`. P-2 stands in the yard and Birk cannot have it. The shortage was 1 before and is 1 after.
- Cure: for `chooseUnit` compare the totals: refuse only when more are short after than before (as `booking_check_class_confirm` does), both exact. The review names who is short afterwards. Red test with both orders of the two numbers.

**B2. The page and the save do not ask the same count.** The save asks `booking_solve_eligible`. The page asks `booking_class_answer`, which puts the number to 0 as soon as anything in the kind is in conflict.
- Three pumps, Alder P-1 by name, Birk one by kind. Now P-1 itself is lost (the brief loses P-3, which nobody had booked). Usable P-2 and P-3, asked for 1: free 1, and the save takes one more. The page says 0. With 40 pumps, one lost while it is booked makes the page say 0 while 38 are free.
- The same when a late one has a next booking inside the days asked (two occupations of one thing), and when a thing that arrives on 20 June is booked by name for 10 June.
- Cure: the number free is what the solver would still accept; a conflict is said beside it and never replaces it. A test that asks page and save together for each of these.

**B3. A kind of more than 256 things, or 256 asked for in days that hang together, stops counting.** `place_limit` is 256. Fence panels are the brief's own example.
- 400 panels, nothing booked: the page's search tries 200, then 300, meets the limit and says 0 free. A request for 300 is refused with `classSearchLimit` under "stop". Under "warn" it is accepted, and so is one for 500, because `booking_class_warns` also passes an unknown answer.
- Also with 40 machines: 30 open requests of ten each whose days overlap in a chain are 300 places. From then on every booking of that kind in the chain is refused, by name too.
- Cure: run the quick assignment without the limit and keep the limit for the deep search only; or count things that are alike as groups. "Warn" may pass a known shortage, never an unknown one. State the largest kind and count that is served, with a timing. Tests: 400 and 300; 40 machines and 300 places.

**B4. "Not usable" is not counted per day, in both directions.**
- *Days off are not counted at all.* A thing's plan (`resourcePlan.timeOff`, 0197) refuses a booking by name on its days off; `booking_unit_occupancy` does not know it. Three pumps, P-1 by name, P-2 in repair 10 to 12 June as a day-off record. By kind two are accepted and confirmed; only P-3 can be handed over, P-2 is refused with `resourceTimeOff`. One customer stands there with nothing, and the short list is empty.
- *A stage that passes counts for ever.* With HIRE-RIGHT-1 a thing in "Checking" can be booked by name for later (`later`). For a kind it is out for all days. Three pumps came back at 09:00 and are in Checking: a request for one on 1 July says 0 and is refused. If one was asked for by kind for July before, P-1, P-2 and P-3 can all be booked by name for July over it, because the shortage was "there already".
- *One that is late counts for ever.* Three pumps due at 17:00, none back at 17:05: a request for December is refused, and every later booking by kind appears on the short list, each evening anew. The brief says that coming back a day late counts the day. 0059 says that an overrun does not invalidate a later commitment.
- Cure: one function gives the days on which a thing of the kind is taken: named bookings, days off, not arrived, a passing stage and lateness each to the end of the company's day (worked out anew at each read), other blocking stages without end. Solver, page, pick and short list ask it. If the lane keeps "late is taken for ever" for new bookings, the record says so with this example, and the short list leaves those out. The pick follows the rule of the Hold by name for a thing in Checking.

**B5. Stock leaves under a request by kind, and nobody is told.** The record does not say whether such a request holds stock. BOOKED-STOCK-1 protects only things booked by name (`booking_stock_booked`).
- Item X, 3 on hand, Alder P-1 by name, Birk one by kind. A sales order ships 2 X. The check sees 1 held and 1 left, and lets it go. P-2 and P-3 still count: free 1, short list empty. At the hand-over Birk's pump has no stock.
- With numbers it is the same: P-2 sold by its number on an order or slip stays in the count, since `stock_units_gone` says itself that a sold unit is not its business. Only a stage "Sold" takes it out, if somebody moves it.
- Cure: say it and build it. Recommended: what is asked for by kind and not chosen counts as held for the item and place where only things kept there can serve it; "stop" refuses the slip or the reservation, "warn" says it before the yes. A numbered thing that left stock by any slip and lies nowhere is not free. Same lock rule as BOOKED-STOCK-1 ("try again", never wait). At the least: the sale says how many are asked for by kind, and the short list knows a thing without stock.

**B6. The rules the company gave the role do not go with the asking.** `writeKind` makes a second role without them. The sentence mentions only the stages.
- *Stages.* The role books only in Agreed. A line in Draft can ask by kind and takes the last pump from a customer with a contract.
- *Giving back.* The role says "give the booking back before leaving Agreed". The compiler and Customize refuse that rule for a kind. A line with one asked for goes to Closed: by name it would be stopped, by kind it goes on. Free stays 1 instead of 2 until 12 June and Cedar's two are refused.
- *Shop.* The role must match the shop. North has 1, South has 2. A line of North asks for 3: accepted. At the pick only one is allowed; two are missing and the short list is empty.
- *Hours.* The role takes its hours from the line. By kind they are typed again, so the line's dates are not kept with the booking. Asked for 10 to 12, the line is then changed to 15 to 17: the count holds 10 to 12, shows 15 to 17 as free, and the pick books P-2 by name for 10 to 12 on a line that is priced for 15 to 17.
- Cure: the asking carries the role's stages, giving back, must-match and hours, when it is added and at each later change of the role; giving back is admitted for a kind with a pick (the state writer's read goes by role and already fits). The approver reads all four.

**B7. A request by kind cannot be made longer, shorter, larger or smaller, and two on one record without lines cannot be served.**
- The setting writes hold, confirm, cancel, choose, add and remove. The brief names the longer and shorter period as a door. Birk wants 10 to 14 instead of 10 to 12: cancel (free 2), then ask again; in between Cedar takes the last one and Birk has nothing. "Change dates" of the role moves only the booking by name.
- A job without lines asks for 2 jigs: accepted. The first pick stands on the job; the second is refused (`slotOccupied`, and there is no other line). One jig is kept from everybody until the end and nobody can hand it over.
- Cure: the engine has both commands for a kind; write "change dates" (the line's dates follow, as for the role) and "change how many", each asked under the kind's row. Where the record has no lines, either the role takes several by name or a count above 1 is refused at the Hold, in words.

## Every door
| Door | Asks the one count? |
|---|---|
| Hold, confirm, exchange, longer or shorter by name | yes, before and after, under the kind's row |
| Hold and confirm by kind, taking a thing out of the kind | yes |
| Page | another sum: B2 |
| Pick | yes, wrongly at a shortage: B1 |
| Longer, shorter, more, fewer by kind | door missing: B7 |
| Stage of the line | not asked, not given back: B6 |
| Late, days off, passing stage, not arrived | B4; not arrived is right |
| Lost, down, written off | seen at the next read, never refused: right |
| Sale, slip, reservation | not asked: B5 |
| Undo of a return (`correctActuals`) | not asked and not said. It is a fact, so it must not be refused; say that it can make a booking short |
| Merge, archive | a thing in a kind or with a live booking is refused: right. A kind that still has things is not: see Build in |
| Import, assistant, company rules | import refuses by kind; the other two go through the same gateway: right |

## What holds
- **Formula.** The whole period is looked at, not each day. Two things, X by name 10 to 11, Y by name 11 to 12, one asked for 10 to 12: one is free on each day, none for the period, and it is refused. The page marks this as `rotating`. Overlaps: two things, requests 1 to 5, 4 to 8, 7 to 10: a sum gives 3, they fit on 2, and 5 to 7 fits as well. Touching days fit. A lost thing that was booked is taken off once. The platform has no buffers and no bookings without an end; say so in one line.
- **Two at once.** By name and by kind meet on the kind's row, always locked in ascending key order and checked again after the wait; the snapshot is new after the lock. One gets it. The pick locks lines, then their order, then the owners by key, as ADR-0094 point 9 asks. I found no new cycle.
- **Taking a thing away** without the kind's lock: either order is a true one.
- **Rights.** A role kept to its own records cannot stand on a type that books, so the short list shows it nothing foreign. Another company's booking of a shared kind is neither named nor counted.
- **Money.** A request that is not picked is "not handed over" and bills nothing. From the pick on it is one booking by name on one line: nothing twice, nothing missed.
- **Closed** in the sign-in, in the worker and in SQL. A design without it keeps bytes and reader.

## Build in (no new read needed)
1. **Price before the pick.** A line that asks for two shows the price of one; the second is priced on its own line later (90.00 a day for 3 days: 270.00 shown, 540.00 billed). Say "for one of 2" on the line. Where the price goes by the thing or its kind (PRICE-KIND-1), say that it is known at the pick.
2. **The new right.** `kindAvailability` writes a permission "See ... availability"; the record says no new permission. It is the one every bookable type gets, so it may stay, but name it, say who has it on day one, and that a role without it sees no number.
3. **Speed of designs that have kinds already.** `booking_member_arrivals` reads the whole operation catalogue at every step of the solver, also for kinds without a date. Read it once for each command or page; measure a kind of 40 before and after.
4. **Short list.** It ends silently at 200 kinds: say so. For a kind that all companies share, `booking_may` asks a right without a company, so the people of one company get "nothing short": answer in the company they work in. Where the right is missing, say that it is not shown.
5. **"Warn" says it afterwards too.** The result of the press carries how many are short now and whose bookings.
6. **Asking switched off.** What was asked for can then only be cancelled, and things not yet arrived count again. Keep the pick and the date until the last request is over; the comment in the code says so, the code does not.
7. **One answer for each kind.** Changing "stop" or "warn" for one role changes it for all roles that ask for that kind: the approver reads which.
8. **A kind that still has things** is not archived or merged; otherwise they can join no other kind.
9. **Who belongs to a kind.** Forty imported machines need forty presses, and a machine whose own "Kind" field is changed stays in the old count. Say it on the form and list the things that belong to none; better, let the company choose the link that decides, moved under both kinds' rows.

## Red tests that are missing
B1 to B7 with the figures above. The brief's own that are not there yet: two at the same moment (by name against by kind, and two by kind) with real locks; two kinds with an exchange between them in both directions at once; several lines; a kind changed on a thing that is booked; two shops; two companies; a role that reads the number and no name; the second trade on PostgreSQL (jigs, count 2). Also: the pick onto a second line beside Generate, Issue and an edit of that line on an order with totals; a pick beside "report lost" of the same thing; "warn" from start to end; an undone return.

## Filed
- The record calls the solver "the one place that counts"; the page's own sum stands beside it until B2 is built.
- The label for a failed read of the new targets says "booking role down time".
- The test file covers the brief's example only so far; the record is at BUILDING, so this is expected.

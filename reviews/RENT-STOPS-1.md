Verdict: REVISE
225f8653a1bafc6b5f25297f87ae1f3453bbdc17

Design read, by reading only; nothing was run. Read against 0347, 0293, 0282, PAUSE-RENT-1, HIRE-CORRECT-1, RECORD-FOLLOWS-1 and -2, SEVERAL-UNITS-1, PRICE-DAYS-1.
The shape is right and stays: "collected" as a third reason of the same stretch, no price code, no table, no state, no stock movement. All prices read one union of stretches, so there is one meaning of when charging ends. No new role, permission, ledger role, account or tax rule comes in. Four points, each a few lines. All amounts: 30.00 a day, handed over 1 June 09:00.

## Blocking
**B1. A stop that is moved or taken back leaves the down time closed that it had ended.** Pressing Stop ends open down time (`booking_fulfil`: `booking_close_pause(f,'serviceInterrupted',...)`). Point 3 says a correction "touches nothing else".
Mixer 3 is down since 6 June 09:00. Stopped 8 June 09:00 for the wrong record, taken back 9 June. It never worked again and is home 12 June 09:00. Charged: 11 days less 2 = 9 days, 270.00. Right: 5 days, 150.00. 120.00 too much and no sentence says so. Moved to 10 June instead: 210.00, right is 150.00.
Cure: the down time which that very stop ended (same booking revision, same end) goes on again when the stop is taken back, and ends at the new time when it is moved; the review says it. If a collection ends down time too, the same there. HIRE-CORRECT-1 does this for a return already.

**B2. A planned stop that a collection took off does not come back with the correction.** `booking_stop_passed` knows only a stop that a RETURN took off: it asks for a `use` that ended in the same revision, and a collection writes none.
Stop planned for 12 June 09:00. "Collected" pressed by mistake on 9 June, taken back the same day. Home 15 June 09:00. Charged 14 days, 420.00. Right 11 days, 330.00. The job of 12 June loses its day as well. The same when the collection is corrected to 13 June: 360.00 instead of 330.00.
Cure: `booking_stop_passed` also knows a stop that a collection took off; taking the collection back, or moving it past that day, plans the stop again. The later return and its own correction use the same function.

**B3. The day "of the collection" makes a job to fetch what is on the truck already.** By point 4 a first record without a stop gets a day the moment it is collected; `followAct` then answers `make` (or `takeUp`).
Pump 14, nobody called; the driver brings it along on 9 June and presses "Collected". The page says "Collection for 9 June is planned", and a second truck goes. The same when a stop of 8 June is typed on 10 June, after the collection. Pressed from the job itself, the press would also change the day of the job it is in.
Cure: once it is collected or back, a rule with `stopOf` never makes a job and never takes one up. One that stands and is not started may get the day of the collection, or is named as still planned; the job whose own action records the collection is left alone.

**B4. The job is made with the record's date, not with the day of the stop.** The button copies fields of the first record (`date.from` to `date.to`), and the design rightly never copies the stop onto that record. `make` in `record-follows-press.ts` writes no day of its own; only `takeUp` and `move` do.
Line "Ends" 12 June, stopped 8 June 17:00: the page says "planned for 8 June", the job is made for 12 June. The stop is then corrected to 10 June: `otherDay`, so the job is left on 12 June. Without `date.from` the job has no day at all, or the press is refused where Day is required. The unit stands four days unbilled and unbookable.
Cure: under a `stopOf` rule the day is written in the same press after `make`, through the job's own Edit, as `takeUp` does it. The button pressed by hand (the page tells people to do so after a return) gives the same day. Customize no longer asks that the button copies the date there.

## Answers to the design's question
A plain date of the record may stay a plain date: one truth, one right. Condition: where the job got its day from that date and nothing is stopped, the same sentence says "It is charged until it is collected or back; press Stop the charge". Else "Stops on 8 June", fetched 9 June 10:00, bills 270.00 where the customer expects 240.00, and nobody is told. The agreed end counts only where the record keeps it in a date: say so in Customize.

## What the design forgets (each would be silent or found late; no new round, settle in the record)
1. **Several stretches.** "The stop" is the one that is open or that the return ended. One that ended with "Charge again" is none: its job is called off.
2. **A second stop after a job that was started or done.** Stop 8 June, driver sent home, job Done; charged again; stop 20 June. Today: "is started already, so it stays on 8 June", no new job, and the button refuses a second one. "Each stop makes one job" does not hold there. At least say "no Collection is planned for 20 June" and how to make one.
3. **Two rules on one stop.** Two entries that name the same role in `stopOf` and make the same type give two trucks for one pump. Refuse in Customize. Delivery and collection stay two rules.
4. **The records below a header** are picked with `date.from IS NOT NULL` (`sourceIds`), twice, for the locks and for the press. A line with a stop and no typed date is passed over without a word when its order changes stage. Ask for the stop there too.
5. **A role whose units are stock.** `booking_apply` refuses `correctActuals` with `booking.stockLinkedRole` unless it records `pauses` or `losses`; `document-posting.ts` (`correctsUse`) and `booking.ts` hold the same list. None is named under "Doors". Without them no fleet in stock can correct a stop. With them, `moments` must refuse everything but a pause of its two reasons, or the use moves without its stock.
6. **A stop heard of after the return.** Customer called on 8 June, home 10 June 11:00, entered on 11 June. "Whichever is entered first" says it works; today `booking.closed`, and a stop takes no `until`. 300.00 stays instead of 240.00 unless the return is taken back. Let it end at the return, under the correction right, or say that it is refused and the way.
7. **Who may press "Collected".** Cloned from Hand over it asks that right; a driver who holds only Return is refused on his own job. Name the existing right (Return fits best) and say it before the yes.
8. **The sentence after a bill.** Billed 28 days (840.00), then stopped back to 26 June 17:00 (780.00): while it is out the page says "The next bills are smaller: do not credit it". Once it is collected no later bill comes, so say the credit of 60.00 from then on.
9. **Told once.** `toldOnce` cuts down time only out of stops. Down, stopped and collected overlap, so the invoice line would add up more days than were left out. Stop first, then collection, then down time.
10. **Lists.** Point 5 of the brief also names the delivery and collection list and the late list. The design leaves both out.

## Hunted, and sound as designed
- Stop on 8 June 17:00, collected 9 June 10:00, home 10 June 11:00: 7 d 8 h, 240.00. Without the stop 270.00, without both 300.00.
- The later booking from 9 June: refused at its hand-over until the return, by the unit's own index; no stock moves.
- Future stop, 28-day bill between stop and return, reached price, months by the calendar: running total over charged time, nothing twice.
- Exchange between stop and collection keeps the stop; after the collection it is refused. A loss after the stop ends both; dated before the collection it must be refused with a sentence, for the design voids stops only.
- One of three units: each has its own line and booking, so one stops alone. If the rule stands on the order, its role must be the order's own.
- Recurring fees as the form writes them end with the stop. Days begin at the hand-over by the local clock; the 04:00 of the business day moves none.
- Locks: diaries, company, series, rows, then the owner's cursor is the order of Change dates and of Issue; I see no circle. The driver's job must take the diary of the FIRST record before its own row.
- A company without the choice: no new branch is reached. Shared units: the place may say no more than "held" says today to somebody who may not read the holder.

## Tests owed, with figures by hand
1. The three above (240.00, 270.00, 300.00), also with a stop at 8 June 08:00: 7 days, 210.00.
2. Out 11 June 09:00, 930.00 a month, stop 5 July 08:00, collected 7 July 10:00, home 8 July 11:00: 620.00 + 120.00 = 740.00; without the stop 830.00; without both 860.00. A week and a 28-day price with the stop before, on and after the edge.
3. Billed 29 June to day 28, stopped 26 June 17:00: 780.00, home 1 July, next press nothing. Then the stop corrected to 29 June 17:00: 29 days, 870.00, next bill 90.00, nothing issued changed.
4. Home, 240.00 issued as the last bill, then the stop taken back: next press bills 30.00 (collected 9 June) or says so.
5. B1 (150.00, twice) and B2 (330.00, twice), also after the return and after the return was taken back.
6. A rule to the agreed end, for a least time, on agreed dates or in advance beside "collected", refused in BOTH orders of adding.
7. Hours by readings: stop, collected and home overlap; the reading at the collection is not asked for inside the stop. Hours run after the stop are not charged, and the page says how many.
8. Clock change: out 24 October 09:00, stop 25 October 09:00 (25 hours) 30.00, 09:30 60.00. A stop at 00:30 on 9 June gives a job for 9 June, not for 8 June by UTC.
9. Jobs: made on the day of the stop by button, by a day to come and by correction; moved; called off; started and left; none after a collection (B3); B4 with the corrected day.
10. Each wrong order from both sides, in words; "Charge again" and exchange after the collection refused.
11. Two connections: driver's "Collected" beside the office's Stop, a correction, Generate and Issue. None ended by the database, both orders.
12. A design without the choice: bytes, page and bills the same. Company B reads neither moment nor place. Removing the choice while one is on the truck: still not charged, still held.
Controls (money, bookings, rights): B1, B2, order, charge after collection, `moments` touching a use, correction without the right.

## Filed
- An advance fee written out in a plan runs on during a stop: 40.00 every 28 days ahead, stopped 26 June, still 40.00 on 29 June. As today; the page should not say "nothing is charged" there.
- LOST-SAYS-1 also restates `booking_apply`; add it under "Meets".

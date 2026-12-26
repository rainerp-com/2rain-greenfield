Verdict: ACCEPT
239832c34d1dddab8f439d90dfea73463cfed54c

# PICK-LIST-1, Round 3
Read: only the difference from 6c980d24b, by reading; I ran no test. B2 is cured and I found no new blocking point.

## B2, point by point
| Asked | Now |
|---|---|
| First only for what is usable | **done**: each named lot counts for the smaller of what the slip names and what is left of it. OLD 3 (expired or gone), NEW 4: Job 1 takes 4 of NEW, Job 2 takes 0 of 3, short 3 |
| Named lots always looked up | **done**: they are handed to `onHand` as asked numbers, in the same spelling as the stock. Beyond 100 lots, one without a date is used only for the line that chose it, because which came first is not known |
| Said at the lot | **done**: "expired", "kept for something else" or "not here any more" |
| Two unit tests | **there**, with these figures, and one on PostgreSQL: B-NEW ends, 7 needed, 5 there, 2 short; Job 1 takes 4, Job 2 takes 1 of 3 |

Checked besides: a line with a hold of its own and an expired lot on its slip still gets its held pieces, from good lots; expired stock is taken off once; "choose the lot" no longer counts an unusable one. Holds of a line carry no lot number, so a line is never told that its own hold keeps the lot from it.

## Still owed before the join
- The gates on this head with counts. The record still says "running" for unit, compiler, integration and agent.
- The seven controls ran on 6c980d24b. This change touches none of what they break, so they need no new run.

## Filed
- Two slips that name the same lot: 3 there, each names 3. The younger one reads "3, not here any more", though they lie there for the older one. The figures are right; "chosen by an older line" would be the better word.
- The record: its "Filed" still says an expired chosen lot is shown without the word, and its "Review" stops at round 1.

## For the join into batch 277
Read on KIND-COUNT-1 at 1ed1bceef, LOST-UNIT-2 at b7f5b1c13 and BATCH-277 at 94e04a752. **Points 2 to 4 make the list wrong if they are missed. Nothing in the merge will conflict there, and no present test turns red.**

1. **Number.** Batch 277 already has migrations 0345 to 0349. `0345_pick_list_sources.sql` and `0345_kind_count.sql` both need a new one, each with the tests and controls that name the file. Regenerate `schema.snapshot.json`.
2. **Asked by kind, nobody picked.** The live answer gives the *kind* as `resourceId`, with a `quantity`. `unitsOut` in `pick-list-read.ts` takes every booking for one chosen unit and writes `take: '1'`. Two small pumps asked for would read "Small pump", 1, "Its kind has no link to a place".
   - Wanted: "2 small pump, not chosen yet", under "No place known".
   - Tell it by the role's Hold (`booking.kind` is `class`), never by a missing name. Take the number from `quantity`.
   - Partly picked: 3 asked, 1 picked reads "P-2" at its place and "2 small pump, not chosen yet". The pick lowers the asked number itself, so nothing is to be subtracted here.
   - A kind the reader may not open stays "Chosen, you may not see which" or a like sentence without its name; `pl1-hidden-unit-as-known` must still bite.
3. **Free stock beside what is asked by kind.** What the list takes off for bookings counts units booked by name only. With KIND-COUNT-1 the database also refuses a take that eats into what is asked by kind (`stock.askedByKind`). Example: 2 pumps on the shelf, both asked for by kind, an order line needs 1: the list would say "takes 1", Take refuses. Take the asked ones off too, or say at the item that some are asked for by kind.
4. **A lost unit.** A later hire that booked it keeps its booking, and the live answer marks it `unitLost`. The list does not read that mark and would send somebody to fetch the lost unit at its old place.
   - Wanted: the lost unit is never named as something to take. The hire must not vanish in silence (that was B1): "the booked one is lost, choose another", under "No place known".
   - The hire on which it was lost is right already: its booking has ended. So is the free stock: the database keeps a lost one for nobody (0347).
5. **Tests to add at the join**, in `pick-sheet-booked`: 2 asked and none picked; 3 asked and 1 picked; an order line beside pumps asked by kind; a lost unit with a later hire. The older one-type list uses the same read, so look at it once in each case.
6. **Shared files** that several packets change: `booking-binding-schema.ts` (keep both `quantity` and `unitLost`), `surface-composition.ts`, `surface-runtime.ts`, `customize-screen.ts`.

---

Round 2 verdict: REVISE
6c980d24b15299629abb9106dbd63a79947c3514

# PICK-LIST-1, Round 2
Read: the difference from 397b9bacc, by reading only; I ran no test. B1 is repaired and so are the build-ins. One of them (a chosen lot goes first, my own point 2) brought in a new wrong figure. A reread of that one change is enough; nothing else needs another round.

## Blocking
### B2. A chosen lot that is past its date, or gone, is served first
Where: `packages/canonical-model/src/pick-sheet.ts` 65-73; `pick-sheet-read.ts`, where `usable` leaves the expired lots out and `chosenLots` does not.

PAINT: lot OLD 3, whose date ended yesterday; lot NEW 4. Job 1 (older) needs 4. Job 2 needs 3, and its slip, prepared two days ago, names 3 of OLD. Free is 7 - 3 expired = 4.

| | The list now says | Right, and what 397b9bacc said |
|---|---|---|
| Job 1 | takes 1 of 4 (1 of NEW) | takes 4 (4 of NEW) |
| Job 2 | takes 3 (3 of OLD, chosen) | takes 0 of 3 |

The good stock is set aside for a line that names expired goods. The picker is sent to the expired lot without a word, and the older job is called short with 4 good ones on the shelf. The same happens when the named lot is no longer there because somebody else took it. Take still refuses the expired lot, so no stock is posted wrongly; the list is wrong.

Cure:
1. Put a line first only for as much of the named lot as is usable there: the smaller of the named quantity and what `shelf.lots` has left of that number, before it is given to others.
2. Hand the named numbers to `onHand` as `asked`, so that a lot beyond the first 100 is known too. Compare `total` with the listed rows only, not with the asked ones.
3. Say at the lot "expired" or "not here any more", in place of "chosen" alone.
4. One unit test with the figures above, one with the lot gone.

## B1 and the build-ins of round 1
| Point | Now |
|---|---|
| B1 unit without a place | **done**: on every shop's list under "No place known", with name, hire and reason; "Nothing is to be taken" no longer appears then |
| B1 reader without the right, or who may not open the unit | **done**: "Chosen, you may not see which", without name, type or place; its place is not even read |
| B1 two links to a place | **done**: the owner chooses the link; until then, and when that link leaves the design, "No place known" with the reason. A link of another type is refused |
| "ea" and "EA" | **done**: counted together, Take's warning stays |
| Stage without Take | **done**: said at the line and on the choice page |
| Over 60 hires | **done**: pages of 50; every hire of these days, and up to 500 of other days, the rest counted in words. The database asks both rights and the company for each record |
| One moment | **done**: the whole page reads in one snapshot; a press does not |
| Older lists | the one-type list uses the same read; what it left out in silence it now shows under "No place named" |
| 0345 | one more column, bounded; same questions to owner, company and closed word. The snapshot file agrees |

Lines without a place now also stand on every shop's list, as ruled.

## Tests
- **Now there:** unit without a place (by shop and for all), two links, 71 hires on one day, no right to one unit and to the whole type; a hold for the younger line; an expired lot; 500 lines with 50 items followed by lot; a second company with its own choice, order and stock; a person of the other company only.
- **Controls:** three new ones (stranger, hidden unit, unit without a place), each fails for its own reason by reading. The moved one of SHOP-STOCK-1 still breaks what it names.
- **Still owed:** the two unit tests of B2; the gates on the final head with counts, `pick-sheet-booked` among them. The record's counts are of the head before, and unit, compiler, integration and agent stand as "running".

## Filed
- The record is behind the code: it says 4 controls (there are 7), at most 60 records with booked units, and a second company that is only a row.
- Units the owner leaves off the list are not mentioned on it.
- The choice between two links is tested at the gateway, not clicked. No test shows the single snapshot.
- From round 1, unchanged: the type's name in a refusal, a new stage not on the list until ticked, a lot named by a slip outside the list.

---

Round 1 verdict: REVISE
397b9bacc222d50b6bc3407e9ee7d8bb82a7eb99

# PICK-LIST-1, Round 1
Read: the difference from cbb12a54e, by reading only; I ran no test. One blocking point, with a small cure. The sums for lines, the rights to lines and stock, company separation and the migration are right.

**The list has no press "take".** It reads and links to the record; the brief excludes a tick. So a double press, two people at once and part refused all stay with the record's own Take, which this branch does not change. No lock is taken, so ADR-0094 point 9 is not touched.

## Blocking
### B1. A booked unit without a readable place disappears, and the page says "Nothing is to be taken"
Where: `packages/postgres-provider/src/pick-sheet-read.ts` 788-793 and 805-807; `pick-list-read.ts` 553 and 557-575; `apps/web/src/daily-stock.ts` 653.

A line without a place is counted when one place is asked for (`noPlace`, 562). A booked unit is not: it goes into `units` with `placeId` null, and the loop over places then skips it. Nothing counts it.

| Monday, asked for one shop | The list says | True |
|---|---|---|
| Hire 9 booked Trailer 1, whose place is empty; no other lines | North: "Nothing is to be taken." South: the same | 1 trailer goes out, and neither shop's printed page has it |
| The same, Trailer 1 lies in Yard; the reader may read hires and stock, not trailers (a type that is not itself stock) | Yard: "Nothing is to be taken." Every place: "No place named: Trailer, **not chosen yet**" | Trailer 1 is chosen and lies in Yard |
| The trailer type has two links to a place (home, now at), so `placeOf` answers null | Not on the list, even for every place, and no word | 1 trailer goes out |

Row 2: `booking_live_resource` (0129) leaves the ID out only when the reader has no right to the unit, so "not chosen yet" is untrue there. This breaks the record's own point 3, "It never shows a part as the whole".

Cure:
1. With a place asked for, count units of these days without a place, as lines are counted, and say so. "Nothing is to be taken" only when that count is 0 too. Do the same for units of records with no day or an earlier day (791).
2. No ID, or a unit the reader cannot open: put the record's name in `unitsUnread`, or refuse the whole list as for lines. Do not say "not chosen yet".
3. A unit type without one clear place (553): show it under "No place named".
4. Tests: a unit with an empty place, asked by shop and for all; a reader without the right to the unit's type. One control for the second (permissions).

## Build in (no extra round for these)
1. **A line in "ea" where the item says "EA".** `other` (580) ignores upper and lower case; Take does not (`line-stock-draft.ts` 726). The list says "takes 4", Take refuses "Line 1 is in ea". The older list warned. Keep the sum, but set `inUnit` by Take's exact comparison.
2. **A chosen lot and the turn disagree** (`pick-sheet.ts` 61-96). A-NEW 2, B-NEW 3; Job 1 (older) needs 4, Job 2 needs 3 and its slip names 3 of B-NEW. The list says: Job 1 takes 4 (2 of A-NEW, choose the lot of the rest), Job 2 takes 1 of 3 (3 of B-NEW, chosen). The rest of Job 1 can only be Job 2's lot. Give a line its chosen lot first, then share out: Job 1 2 of 4, Job 2 3.
3. **A stage in which Take is not offered.** Counting it is the company's choice and right. But the page says "Take with the buttons of each record", and there is none yet. Say it at the line, or mark such stages on the choice page (`binding.host.takeIn`), also those after the taking, such as Done.
4. **More than 60 hires** (786, 796). Hires with an earlier day count too: with 200 old ones in a chosen stage, every Monday says that what 140 of them booked "could not be read here". Name only those of these days. A firm with 75 hires on one day misses 15 units (it is said); read them in further groups.
5. **Not one moment.** Lines, free stock and lots are read in separate transactions. If 4 of 5 filters are posted between the first two, the page says 7 needed, 1 there, 6 short. True is 3 needed, 1 there, 2 short. Read all in one snapshot, as record pages can.
6. **Company separation has one hole in the tests:** `pick_list_sources_on` also asks `stock_part_person(c)`. No test asks as a person who does not work in that company, and no control removes it. Add both. Let the second company have its own choice and stock, so that a whole list of B is compared, not only its empty choice.
7. **Missing on PostgreSQL:** a hold for the younger line, an expired lot, and 500 lines with followed items (each shelf with lots costs several reads, with no upper limit below 2,000).

## Filed
- A refusal names a record type the reader may not read ("made of “Repair orders”"). It tells no record and no figure.
- A person with only their own records loses the older list once the owner makes a choice; the brief asks for that.
- A timestamp's day is asked of the tenant's calendar, "today" of the company's. No door makes a company calendar yet, so they are the same. Use `business_day` with the company when one does.
- A new stage in the design is not on the list until the owner ticks it; nothing says so.
- A lot that a slip of a record outside the list names is still offered to others.
- A chosen lot past its date is shown without the word expired.
- Two doc comments stand before `withPickChoice` (`customize-screen.ts`).

## Looked for and found right
- **Sums:** 101 needs 4, 102 needs 3, 5 there: 4, then 1 of 3, 2 short. 3 of 4 taken leaves 1; returned is owed again unless it is not sent again; dropped-off goods are 0; a prepared slip still counts. What is held for a line is its own, the rest is nobody else's. The last piece goes to the older line. 2 boxes and 1 box are 36 pieces; an unknown unit stands apart as "Not known".
- **The older list:** its reads moved into `neededLines` unchanged; it still leaves out stages in which Take is not offered.
- **Rights:** own records only, no right to lines, slips, returns, reservations, balances or movements, and a hidden day, quantity or stage each give one sentence and no figure. No price, cost or customer is read. Only the owner chooses, asked by page and database.
- **Company:** every read of records, holds, balances and movements asks for the company; the table has row security, no grant, only new rows, and no robot stands behind one.
- **Design:** stages are named by the company; a cancelled, removed or changed one stops the list with a sentence, and a removed type can be taken off. Two trades are shown.
- **Closed:** both functions stand behind the word `pickList`; reading goes through `stock_parts_on`, which asks it too.
- **Late stock:** the sentence comes only for the one code, on both task paths; the limit stays.
- **Controls:** by reading, the four each fail for their own reason.

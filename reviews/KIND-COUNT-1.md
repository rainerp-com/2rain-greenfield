Verdict: ACCEPT
957d6ca5588714894a1893dee852f9809a151c2b

Third reread, of the difference from 782c504a3 only, by git reads; nothing was run, figures by hand. Nothing blocks. The join into batch 277 may take this head; the seven points "For the join into batch 277" in the read of 782c504a3 below stay binding for it.

## Checked and right
- **L1.** `booking_kind_unstocked` (`db/migrations/0345_kind_count.sql`) gives each number its own pieces: lying of it, less reserved of it, plus what this slip or reservation is about to take. The things of that number stand in line for these, booked by name first, stopped last; who finds none is out. Then all stand in line for the pieces of the item, as before.
  - L-7, 10 pieces, three things: 4 reserved leaves 6, three free; 8 reserved leaves 2, two free. With 1 asked under "stop", reserving 1 goes through (9 left). With 2 asked and 8 reserved, one more reserved, or a slip of 1, leaves 1 for two: refused.
  - The other way round is cured too: 1 piece of L-7 beside 5 of L-8 is one free thing of L-7, not three.
- **Serials as before.** P-2 reserved: 1 less 1 is 0, out. P-2 sold: before 0 and 1, after 0: refused where it is asked for. P-2 shipped from its own reservation: `booking_kind_moved` now takes the reserved pieces off number by number, 1 less 1, so it was not free before either and goes. S-9 beside the three machines: reserved without touching them.
- **A slip of a lot, partly from its reservation:** 4 reserved and 2 free pieces of L-7 on one slip count as 2, not as nothing and not as 6.
- **Tests and control.** `ten of one lot, three of them in the kind` has these figures through the real doors; `kc1-lot-out-with-one-piece` breaks exactly the old fault (one reserved piece takes all) and falls there.
- **Frequency and speed are in the record.** 50 things: unproved 0 of 295 answers below 65 % in use, 16 of 143 from 65 to 75 %, 92 of 202 above. 200 things: 0 of 236 below 75 %, 151 of 184 above. An answer takes 10 to 40 ms with 50, 0.16 s with 200, 0.7 s when these are full.

## Filed (no round)
- What the figures mean: a well used fleet of 50 (65 to 75 %) meets "too many different bookings" about once in nine, a full one nearly every second time. For 23 of 58 let in so, the long search found no full plan either: no day is too full, but somebody may have to change machines half way. That is as ruled; the sentence on the list should say this rather than "more may be missing", and a longer search in the background would be the cure.
- 1 piece of L-7 beside 5 of L-8 has no test of its own; the same line of SQL gives it.
- Record: RERUN_NOTE and GATES_NOTE are still open. Owed before BUILT.

---

# Second reread, at 782c504a3

Verdict: REVISE
782c504a363e21f11fd1b2f9a024e4ee8508bf34

Second reread, of the difference from 953b04e65 only, by git reads; no test and no database was run, figures by hand. (b930cfaca, pushed since, touches one test and the evidence file only.) Lines without a file are of `db/migrations/0345_kind_count.sql`. R1 is cured. R2 is cured for serial numbers; for lots the new rule goes too far, and that comes from my own cure, which was worded for serials only. One small point; once it is in with its test, the join may take the code and I read those lines there.

## Blocking

**L1. One reserved piece of a lot takes every thing of that lot out of the count (149-154, 178-181).** `promised` asks only whether some reservation of that number has anything left. For a serial that is right: there is one piece. A lot has many. BOOKED-NUMBER-1 promises (its claim 3, tested in `booked-number`): of a lot, one stays for each booked unit, beside what orders reserve of that lot; the rest may go. MOVE-IN-BOOKS-1 counts a lot by lot too.
- Lot L-7, 10 panels at the depot, three things of the kind with the number L-7, nothing asked. An order reserves 4 of L-7. 6 are left for three things. The page says 0 free and a hold by kind is refused.
- The same with Birk asking for 1 by kind, "stop": the reservation of 4, even of 1, is refused with `stock.askedByKind`, though 9 would be left. Booked by name the same reservation goes through. At 953b04e65 both were right.
- The other way round, older than this difference: 1 piece of L-7 left beside 5 of L-8, three things with L-7: all three count as there (`here` is only "more than 0"), and two of them cannot go out with their number.
- Cure, one rule for both: per number, pieces lying of it, less what is reserved of it, plus `back` where the number is in `numbers`; the things of that number stand in line for these (booked by name first, stopped last), and whoever finds none is out. The line against all pieces of the item stays as it is. For a serial that gives 1 - 1 = 0, out, as now.
- Red tests: the three figures above with an item followed by lot, beside the serial ones in `kind-count-apart`.

## Checked and right
- **R1.** Hold, confirm, page and short list all go through `booking_kind_corners`, which gives the largest day sum (`booking_kind_days`) to the solver as the least that is missing. 8 pumps, 11 June, 7 asked, 6 free: least 1, served 7 of 8, so 1 missing and proved: refused, 0 free on the page. The page's upper limit is now the smallest free number of those hours, which no save can pass. The new way of moving bookings about (353-367) only ever stands for a real way of handing out, so what it serves is served, and it stops at what is proved.
- **R2, serials.** P-1 to P-3 and S-9, 3 asked: P-2 is refused to the order, S-9 is given. P-2 reserved, P-3 lost, P-2 shipped: before and after 1 usable, it goes; the same without numbers.
- **After asking has ended** more is refused in the database (`booking.kindEnded`), fewer goes through.

## Filed (no round)
- **The frequency of "too many different bookings" is not in the record.** Neither the record nor a commit has figures for fleets of 50 and 200; there is only a test that a full fleet of 50 leaves some answers unproved. Owed: how many of the holds of an ordinary month are unproved, and page and hold in seconds with the new steps (the speed figures in the record are of the code before them).
- `booking_kind_days` counts all requests near by, not only those of the corner. Where shops share some things, a shortage beside a corner can be read as its own. It cannot refuse anything, because before and after both have it; the short list may say "more may be missing". Cure: only the corner's claims when the least is asked for.
- Record: "14 controls" are 20, GATES_NOTE and RERUN_NOTE are open.

## For the join into batch 277 (when L1 is in)
What gives neither a conflict nor a red test of today:
1. **LOST-UNIT-2: a lost one still counts as there.** Its loss ends the use as 'returned' and sets no stage, so for the count it is a free thing again: a kind that is no stock shows 3 instead of 2. As stock without numbers the number is right by luck (3 things, 2 pieces), but which one is out goes by record ID: P-1 may be refused and the lost P-3 offered, and with two shops the wrong shop is short. Join `booking_unit_lost(resource_key)` to `stopped` in `booking_kind_blocked`, and leave a lost one out of the line for pieces, as 0347 does in `unit_place_counts`. Test with a unit that has NO stage for lost: once without stock, once without numbers, and taken back.
2. **PICK-LIST-1:** as in the notes of the batch. `unitsOut` gives a request by kind the name of the kind and `take: '1'` whatever was asked, and looks for the kind's place among the things. Needed: number asked less picked, "not chosen yet". Free stock less what is asked by kind.
3. **MOVE-IN-BOOKS-1:** first the transfer, then "Kept at". Between the two the thing has no piece where it is kept and is not free. With all of a kind asked for under "stop", the transfer itself is refused, and the place cannot go first: say in the refusal what to do. "Kept at" asks only for bookings by name; where the shop must match, moving P-2 from North to South makes North short without a refusal. It must then be named in the short list: one test. Lots there and here by one rule (L1).
4. **EXCHANGE-ASKS-1** is in the base already and was read with it: nothing new, but its test with the last one asked for belongs in the joined run.
5. **Locks, the full order:** request and stock keys; coverage; the bookings' diaries up to the kind; bill, order and arrival rows; items, ascending; clearing rows; the company's books; and at commit, for goods that leave, the things' rows (never waited for) and the kinds' rows (at most 0.7 s). The last step is against the order of a hand-over (kind, then item) and is safe ONLY by that time limit, below PostgreSQL's 1 s: nobody may lengthen it or put the check into a function with its own `lock_timeout`. A bill at another price moves no goods and never asks the kind; goods sent back to the supplier do.
   A list of steps takes the keys, then `platform.lock_record_allocations` (0088:1352): for the record it locks the things booked by name, but NOT their kind; the booking step takes the kind later, with items, company and numbers already held. A hand-over by its own button takes the kind first. So two people with two different pumps of one kind can now stop each other, where before only the same pump did. PostgreSQL ends one, "try again", nothing wrong is written. Cure: that function also takes the kinds of the things it locks (`booking_diaries`), in key order; a race test of a list beside a button on two pumps of one kind.
   LOST-UNIT-2 filed that its undo takes the unit's diary after the item. With a kind that diary includes the kind's row: an undo now meets a hand-over of ANY pump of that kind, not only of the same one. One of the two reads "try again", nothing wrong is written. Its filed cure (`keysOfTakeBack` names the unit too) is worth doing in the join.
6. **Closed parts.** From KIND-COUNT-1 only two things go into the last texts: `('addBookingSlotTasks','$.**.byKind')` in `staff_member_closed_part`, and `exists(@.byKind)` in `staff_part_waits`. Its own whole texts would drop ten rows of LOST-UNIT-2, `via`, `placeChanges`, `billPrice`, `eachAccount`, and in the second function `placeChanges`, `losses` and `creditsLines.eachAccount`. Nothing else 0345 states again was changed by 0345 to 0349 of the batch.
7. **Renumbering 0345:** the 57 older controls that point at it, its own 20, tests that read it by file name, and readers 253 to the next free one. A control left on an older text survives.

## Tests owed
L1's three; the measured frequency and speed; the reruns and gates with counts; in the join 1, 2 and 3 above.

---

# First reread, at 953b04e65

Verdict: REVISE
953b04e6542f296f5699cb4ca5cf3136dcd8ced4

Reread of the difference from 903b1dc09, by git reads only; no test and no database was run. The figures of the solver were worked with a copy of `booking_kind_fill` and of the per-day sum written out in Python; the rest by hand from the text. Lines without a file are of `db/migrations/0345_kind_count.sql`. (a88cbd055, the two controls whose expected text was still open, only touches the evidence file.)

B1, B3 and B4 of the first review are built as ruled, with one hole left in B1 and one in B2. Both cures are small; the next read is of that difference only.

## Blocking

**R1. An answer that could not be proved books one too many under "stop" (446, 404, 512).** The ruling and the comment at 434 say: not proved, then the days decide. The code asks the days only when the solver has already proved that something is missing: `CONTINUE WHEN p.missing=0;` stands before `booking_kind_days_shorter`, and an unproved corner with a proved minimum of 0 leaves there.
- One shop, 8 pumps, "stop". By name: P-7 and P-8 for 11-14 June; P-1 from 13 June, P-2 from 14, P-3 from 15, P-4 from 16, P-5 from 17, P-6 from 18 June. By kind, 1 each, all from 8 June: Elm to 9 June, and six customers to 12, 13, 14, 15, 16 and 17 June. All seven are served.
- One more asks for 1, 8-12 June. On 11 June 7 are asked for and P-1 to P-6 are there: 6. It must be refused.
- What happens: the first pass serves 7 of 8. Seven different patterns stand at 8 June, so only each alone and all together are weighed: 8 asked, 8 things (P-7 and P-8 still suit Elm), minimum 0. The search stops at 6000 steps. `missing` 0, `sure` false, line 446 goes on, `worse` false: the hold is made. Confirm lets it through too (512 gives a row without a claim), the page says 1 is free, and the list only says that more may be missing.
- With 7 pumps the search still ends in time and refuses; with 10 the proof takes about 340,000 steps. Above 240 pairs (345) there is no search at all, so 20 orders over 13 patterns of pumps are enough. It is rare: in 1,653 made-up requests that were one too many, one passed (14 pumps). But it is the one thing "stop" promises.
- Cure, one place: in `booking_kind_corners`, where `sure` is false, `missing` is the greater of `bound` and the largest day sum of the corner (asked, less things free at that moment, at every begin of an ask and of a gap). Then hold, confirm, page and short list all say it. Or at least `CONTINUE WHEN p.missing=0 AND p.sure` at 446, and the same question at 512 and in `booking_kind_answer`.
- Red test: the figures above in `kind-count-corners` (the 1,500 random cases have at most 5 things and never reach an unproved answer), and once through hold, confirm and page.

**R2. A number that an order has reserved still counts as free, and its shipment can be refused (B2; 178-180, 1250, 1323-1325).** A thing whose own number is reserved is only put last in the row. It is left out only if pieces run short, and a number that has been taken from its own reservation is put back as if it had been free.
- *Promised twice.* P-1, P-2, P-3 are machines with their number; a fourth piece of the same item, S-9, lies at the same depot and is no machine. Birk asks for 3 by kind, "stop". An order reserves P-2 by its number: 4 pieces less 1 reserved is 3, P-2 is third, 3 is not more than 3: nothing changes and the reservation is made. The page still counts P-2, Birk can pick it, and only 2 of his 3 can go out. Without the fourth piece the same press is refused, as it should be.
- *And then stuck.* The shipment of that reserved P-2: `pieces` is rightly 0, but `numbers` still holds P-2, so "before" counts 3 and "after" 2: `stock.askedByKind`. The buyer was promised it and cannot have it.
- *Stuck without a fourth piece.* P-1 to P-3, Birk 2 by kind, P-2 reserved for a buyer by number (allowed, 2 are left). P-3 is reported lost: Birk is short by 1, and named. Now P-2 is shipped from its reservation: before = P-1 and P-2 (P-3 stands last), after = P-1; refused under "stop". The same story without numbers goes through. The ruling was: the same with and without numbers.
- Cure: (a) a thing whose own number is reserved is out, not last: `by_number AND promised` goes to the ones without a piece and leaves the row that is numbered against `pieces` (which already has the reserved piece taken off). (b) `booking_kind_moved` leaves out of `numbers` those whose reservation this transaction used or let go.
- Red tests: the three stories with numbers in `kind-count-apart`, the third also without. A control for (a): stock and bookings.

## Checked and right
- **B1.** Corners join only requests that one thing could serve both: North 2 with 1 lost names Birk 1; South shows 3 and books 3; picks, confirmations and hand-overs there go through. 10 pumps, 2 and 7 asked, 4 in service on 11 June: 1 missing, proved. 400 panels, one by name, 300 and 100 asked: 0 missing, proved. Two chains of 150: two corners, no limit any more. The first pass, the minimum and the counted search are each right when `sure`; the search counts how many of alike things, never which.
- **B2.** Sale, slip, write-off and reservation of P-2 or of one unnamed piece, 3 asked, 3 there: refused with and without numbers. A mixed slip asks for its other pieces.
- **B3.** Cedar into 1-3 July: totals of that corner 0 before, 1 after: refused by kind and by name, made and named under "warn". Cedar 10-19 June, already short: goes through. 5-7 July: goes through. A pick takes one from the asked and one from the free on the same days: never worse.
- **B4.** Every sale and reservation takes the row of the kind whether or not something is asked, after the stock locks, for at most 700 ms, which is less than the time to the deadlock check. A hold holds the same row, so one waits and reads the other's result, or is told to try again. Two items of one kind: the same. NO KEY UPDATE does not stand in the way of new bookings' references.
- **Build-ins.** Two picked, two bills of 270.00, a second run adds nothing, the third line that was only asked for is not billed. "Stop asking" keeps stages, dates and giving back; a new asking is refused in words. The number said after a press is left out where it is unknown or not for this person. Speed is in the record.

## Filed (no round)
- With 20 and more things that all have different bookings the answer is often not proved; after R1 the days decide, and the short list says "too many different bookings" often. A better first pass (tightest ask first) would help.
- After "stop asking", "Change how many" can still raise a number that was asked for earlier.
- `booking_kind_moved` takes off the whole used part of a partly used reservation, earlier slips included (1253): 5 reserved, 2 used before, then 1 of it and 2 free pieces on one slip asks for none. No page makes a mixed slip today.
- A hand-over that already waits for the item when a sale comes to the kind may be the one PostgreSQL ends (its second is over first). Nothing wrong is written; the stock posting goes again by itself.
- Record: B3 still says an unproved answer is refused, the locks still say FOR SHARE NOWAIT, "14 controls" is now 18, and GATES_NOTE and RERUN_NOTE are open.

## Tests owed
R1 in the corners file and through the doors; R2, three stories; the reruns of the moved controls and the gates with their counts.

---

# First code review, at 903b1dc09

Verdict: REVISE
903b1dc09a86c914ddb9e33ea7d9e6959b9bfe30

Code review of KIND-COUNT-1 against cbb12a54e, after the design read of 216458081. Read by `git show`, `git grep` and `git diff` only; nothing was run, every figure is worked by hand from the text. Numbers of lines without a file are of `db/migrations/0345_kind_count.sql`.

Answered as asked: totals before and after (design B1), one sum for page and save (B2), days for each reason (B4), the role's rules copied and the compiler refusing a difference (B6), longer, larger and smaller (B7). The brief's example comes out: 1, 0 after the loss, 0 after the pick, 2 after the cancellation. Each replaced function was compared with its last earlier text: only the named lines differ, and the rewritten solver keeps the order and the limit for older kinds. The pick takes its locks in the usual order, and a sale never waits for a kind. The right is given by name only; another company's booking gives no name and no number in the short list; both closed lists, worker and SQL, have `byKind`. Four points are left.

## Blocking

**B1. One missing thing in one shop stops the whole kind: hand-over, pick, confirm and every new booking, under "warn" too.** The quick proof (345 to 355) sets all places asked for at one moment against all things that any of them may use. When the shortage is in one part only, that proves nothing. The deep search (356 to 390) then tries every order of things that are alike and gives up after 20,000 steps. From there `booking_class_check` raises `booking.classSearchLimit` (409), before it looks at "warn" (410).
- Pumps: 2 in North, 8 in South, "must match" on the shop. Alder (South) asks for 5, 8 to 14 June. Birk (North) asks for 2, 9 to 12 June. One North pump is lost. At 9 June 7 are asked for and 9 can be used by one or the other, so the proof says 0 missing; one is. The deep search first lays out Alder's 5 on 8 alike pumps: 8 x 7 x 6 x 5 x 4 = 6,720 ways, several steps each. Not proved.
- From then on, for days that touch these: Alder's pick of a South pump is refused. So is the hand-over of a South pump that is booked BY NAME (`start` is in the list of commands that compare, 0293), which went through before the company allowed asking by kind. The page says that none is free in South, where 3 are (472). The short list names nobody. The orchestrator ruled that a pick at the hand-over always passes unless the thing itself is taken.
- One shop is enough: 10 pumps, Alder asks for 2 from 8 to 10 June, Birk for 7 from 9 to 12 June, and then 4 get a service day on 11 June. One is missing for Birk; at 9 June 9 are asked for and 10 reached, so the proof says 0, and 90 ways for Alder times the orders of Birk's seven pass the limit. A kind shared by companies with things of their own is the same case.
- The confirm asks over all days to come (`booking_kind_missing`, 420 and 451 to 453). Two periods with 150 places each are proved one by one by the save, and together they are 300, above the 256 of line 356. If the quick choice misses in one of them, no booking of the kind can be confirmed any more, on any day.
- 400 panels, P-7 booked by name 10 to 12 June. Alder asks for 300, 5 to 9 June, Birk for 100, 8 to 14 June. It fits when Alder gets P-7. The quick choice takes the lowest keys (334), so one time in four P-7 is not among them, and Birk is refused.
- Cure: (a) prove by groups: for each set of things that suits an ask, the places that can only use that set, less its size; the largest is the bound. (b) In the deep search take one of the members that are alike and equally free, not each, and the places of one ask in rising order only. (c) Among equally free ones prefer the one whose next booking comes first. (d) The confirm asks the days of its own claim first and is done when nothing is missing there. (e) `start` and `chooseUnit` pass when the answer cannot be proved and the thing itself is free: neither adds to what is asked for. Red tests: the figures above, with stop and with warn.

**B2. Things with a number are sold from under what is asked for, also under "stop".** `booking_kind_unstocked` judges a numbered thing by its number alone: does it lie anywhere (162 to 165)? The pieces that are added back to see how it was BEFORE the slip (`extra`) and the pieces reserved count only for things without a number (170).
- Three pumps, P-1 to P-3, each with its number in stock. Birk asks for 3 by kind, confirmed. A sales order ships P-2. After it: P-2 lies nowhere, 1 missing. Before it, as the function sees it: P-2 lies nowhere as well, 1 missing. 1 is not more than 1 (1148), so the slip goes through. The same for a write-off and a return to the supplier.
- An order reserves 1 pump without saying which: all three still lie there, so nothing is missing, and the reservation is made. Its shipment later uses the reservation, and then the question is not asked at all (1211).
- This was named in the design read (B5, the numbered P-2), and it is the ordinary case for a hire fleet. All tests use machines without a number, so nothing is red.
- Cure: before the slip the number that leaves lies there still (pass the moved number, or read the state without this transaction's movements). For numbered things also compare how many lie at the place with the pieces less what is reserved. Red tests: sale, write-off and reservation with numbered things, and the free number after each.

**B3. "Change dates" can book days on which nothing is free.** The dates are compared over the old and the new days in one sum (hull of both, 0293 line 720; total at 410). A shortage that ends in the old days pays for a new one in the new days.
- Three pumps, "stop". Birk asks for 2 and Cedar for 1, 10 to 12 June. Dune asks for 2, 1 to 3 July. P-3 is lost: 1 is missing in June. The office rings Cedar and moves him to 1 to 3 July, where the page says 0 free. Before: 1 missing (June). After: 1 missing (July). It is accepted. A new booking for the same hours is refused. Moving a booking by name goes the same way.
- This is the very moment at which bookings are moved, and page and save disagree again.
- Cure: for a change of dates compare the new hours by themselves too: no more missing there after than before. A booking that is short already can still be made longer over free days. Red test with these figures, by kind and by name.

**B4. A sale and a booking at the same moment both go through.** Two gaps in the lock of the kind's row at the end of a slip:
- `booking_kinds_kept` returns only kinds for which something is asked for already (1128). The first asking is not visible yet, so its kind is not locked. Three pumps, nobody has asked. Birk's Hold of 3 has the kind's row and is not finished; the counter ships 1, finds no kind to ask, and finishes. Birk's Hold did not see the sale. Three promised, two there. The line above in the same function says it: "Never 'is anything booked yet' here: the first booking may be in flight."
- The lock is FOR SHARE (1176), and two sales can have it together. One kind with a pump of item X and one of item Y, 1 asked for. X and Y are sold at the same moment: each sale sees the other pump, both go through, none is left. The stock locks do not help, because the items differ.
- Cure: lock every kind that has things of this item at this place, asked for or not, with FOR NO KEY UPDATE NOWAIT. The refusal stays "try again", and nobody waits. Two red tests with the holding connection the other tests already have.

## Build in

1. **Money after the pick is not tested.** I found no way in the code to bill twice: nothing is billed for an asking, and a pick is an ordinary booking by name. But no test has a figure. One line asks for 2 at 270.00; one is picked, goes out and comes back; the other is picked onto a second line; Generate makes 270.00 for each, once, and nothing for one that is only asked for.
2. **"Stop asking by kind" also ends giving back and the two dates.** The Hold is retired, and both rules are read from an active Hold (0196 lines 34 to 38, `booked-dates.ts` 80 to 90). Birk's line asks for 2 of 3 and is closed afterwards: today the close is refused until they are given back; after the change it goes through, and the 2 stay taken until their end. Keep both rules until the last asking is over.
3. **Speed of kinds that exist today was to be measured before and after; the record has no figures.** New for every design, with or without kinds: each slip and each press on a class reads the operation catalog once more (`booking_kind_plan`), and `booking_unit_occupancy` is no longer a plain query. Measure a slip and a hold in a large design without kinds, and the page of an old kind with 40 things.
4. `missingOfKind` says 0 when the answer could not be worked out, and when the short booking may not be shown to this person. Say nothing then.
5. A slip that uses a reservation for one line and takes free pieces of the same item on another is not asked at all (1211, `used`). Ask for the pieces beyond the reservation.
6. The record: "one that is late stays taken" is no longer so; the list of doors and functions is the first one; the nine points of the design read have no answer of their own.

## Filed

- Exchange both ways, an undone return, two shops, two companies and a second trade are tested; what is missing are the tests named above.
- Two people press for the last one, by name and by kind: right, and tested with real locks.
- `safe('booking role down time', …)` is used for the kinds in `targets.ts` too.
- The controls each break one line and expect the words of their own refusal. None covers B1 to B4.

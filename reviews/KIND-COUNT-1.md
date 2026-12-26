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

- Missing tests, first those of B1 to B4; then exchange, undone return and two shops with a loss.
- Two people press for the last one, by name and by kind: right, and tested with real locks.
- `safe('booking role down time', …)` is used for the kinds in `targets.ts` too.
- The controls each break one line and expect the words of their own refusal. None covers B1 to B4.

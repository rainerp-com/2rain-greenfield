Verdict: REVISE
21e4a1536d1ca68d17c4f7489af90a629b82d1db
**For the owner.** One company follows an item by batch from Monday to Friday and the other only counts it: every piece and every cent stayed right, also when goods went between them and back.
Two things must be put right before anybody may end or begin. Example: you stop to follow your machines by number. All three stand in the yard, and the program says none is free to book.
And a machine you took out of stock as your own equipment before the change can never go back into stock. Both cures are small and were tried.
Nothing changes for you today, and you have to decide nothing.

RAN: pressed by me, PostgreSQL 16, Node 22.24.0 (the repository asks 22.22.2). READ: I opened the line. My tests are in `reviews/PARTS-2-FOLLOWED-MOVES/`; `expected.md` was pushed before the first press. `c896684505` adds one file to what MOVES holds, the record of FOLLOWED; no code.

## Musts. Nobody reaches them until a beginning or an end is offered; neither record names them as open
1. **After an end, units that stand in stock cannot be booked (RAN).** Two functions go by the old number of a unit and never ask whether its company still follows the item.
   - `booking_kind_unstocked`: 3 free of a kind before the end, 0 after it, with all 3 in the depot (`h-kinds`, red). It asks "did a number of it ever move here?", so this holds for ever, however RESTATE-1 writes the goods over.
   - `stock_units_gone`, in books: written over by an ordinary adjustment, the unit counts as scrapped: `booking.resourceBlocked` (`i-gone`, red).
   - *Cure:* both leave the number aside where `item_followed(...)` answers 'none'. RAN with `CURE=1`: both green; the two texts are in `lib.ts`, `cured`.
2. **Own equipment does not come back into stock over either day (RAN, `e-equipment`, two reds).** `own_equipment_plan` gives back the number it left with (`was.own_number`).
   - Over a start: "this record has none. Fill it in first", though the record has its number. Nothing can be filled in, so the sentence sends people the wrong way.
   - Over an end: "Follow the item by number again first."
   - The asset stays in the register; an adjustment by hand would count its worth twice (READ).
   - *Cure:* when the newest row is later than the move out, take the number the record has now, or none where it is only counted. RAN with `CURE=1`: green both ways, and stock and ledger agree.

## 1. To the piece and the cent
- RAN, table A as expected in all ten steps (3900 cents, 10 pieces): moves both ways, back, taken back; refused with "Send it back as a new move" after one side began or ended; books and ledger agree each time.
- RAN, slips: out before, during and after; back with a batch, with "Batch not known" and without; all 20 pieces came home and could go out again. Slips and returns that wait over a day are refused and can be discarded; a return prepared with a number goes in without one after the end.
- RAN, bookings: back, exchange and two people at once. Offers of before either day can be let go. An open count is refused, can be cancelled, and a new one posts.
- RAN inside the lane's own files, as the base of its controls: a paper dated before the start or the end is refused with the day to use; a batch past its day; two days never become one number.

## 2. The old switch
- RAN: one transcript of 77 answers (postings, refusals, item edits, slips, returns, item pages) on cdc865f746 and here: word for word the same.
- RAN, through the first switch: the company with the switch keeps its answers. The one without it could take in nothing of a followed item; now it takes it in, counted, and the item's page says "Your companies do not all follow this item in the same way".
- RAN: a company turned on beside a posting waits, or is told to press again; no piece is left without its number.
- NOT CHECKED: a database filled before migration 0499 and then migrated.

## 3. Readers that do not ask the company
RAN and READ: no reader of the box "Tracking" is left, in TypeScript or SQL; own code, lists and reports read the word the box tells. The readers left go by the number itself: must 1. The architecture test looks only for the field's name, so it cannot see them.

## 4. Stock that can no longer move
Musts 1 and 2. What lies there and was not written over stays stuck too; that is RESTATE-1's, and the records say so.

## 5. At the same moment
RAN: 8 beginnings and 4 ends beside a move (the beginnings also beside a receipt), 3 beginnings beside a return of a booking, 3 beside a count: no deadlock, sums right, no movement that does not fit its day. NOT CHECKED: an end beside a receipt, a count or a booking; more than three at once.

## Controls
RAN, six of the lane's, each red for its own reason and restored: `pf-before-the-day`, `pf-history-of-another-company`, `pf-moment-before-the-start`, `mv-empty-number-skipped`, `mv-told-of-the-other-company`, `mv-back-under-the-old-number`. RULE ZERO (READ): no type, page, part or trade is named; the code still knows the item and its box.

## Shoulds
- Taking back a hand-over, or a return, over either day is refused with "less than nothing where it moves from" (RAN, `j-corrected`). Nothing is stuck, "Return" works. Say that the item is followed in another way since.
- Where each piece is followed, "Batch not known" is taken as a serial number (READ, `line-stock-draft.ts`, `comesAs`). Refuse it there.
- Keep a list of the functions that read the number of a movement, beside the test of the field. Tell the owner at the first switch what a company without the old switch can do from then on.

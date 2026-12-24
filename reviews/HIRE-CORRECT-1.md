Verdict: REVISE
b130b0a4c5ac9a2a46913e4d4da1fd10498c5a3e
Code review, round 1 (Critical: bookings, stock, money). By reading only, against origin/packet/BATCH-263 (044fefa81). Nothing was run.

The stock half is good work: one rule, asked again at commit, and I found no way to make it count a unit twice or not at all. Four defects are left, all in the bill. The first three give a wrong or missing amount.

## Blocking
1. **Rent lost in silence after a take-back, when the hire is booked again.** `correctedUse` asks `changed` of the LAST booking only (`booking_owner_corrections`: `LIMIT 1`, and `changed` reads that booking's revisions). The page itself says "Cancel the booking if it is not wanted", and `booking_possession_state` answers `none` for a voided use, so the record can be booked again.
   - By hand: 7 days issued, 210.00. The hand-over is taken back and 210.00 is credited. The booking is cancelled, the right unit is held on the same record, goes out and is back after 5 days: 150.00 is owed.
   - Generate: 150 - 210 = -60, the credit of 210 covers it, so `settled`. `undone` is false (a use stands) and `changed` is false (the new booking was never corrected). It says "Nothing new to charge": 150.00 is never billed and never said.
   - This is change 1 of the design read. The test hands the SAME booking over again. Ask over all bookings of the role on the record. Test it with cancel and hold again.
2. **"Bill 210.00 by hand" after one day.** In `reviewChargeBinding`, `owed` is what is billed (`standing`) whenever nothing is due yet, so the whole credit counts as owed.
   - By hand: 210.00 issued, taken back, credited, handed over again on day 9, rule "at the end". On day 10 one day has run (30.00) and nothing is due. The record and "Ready to bill" say: "CAD 210.00 of that is owed now and no charge bills it by itself: bill CAD 210.00 by hand". Back on day 14 it costs 150.00: a person who did as told billed 60.00 too much.
   - The same with a rule that bills when its price is reached: the page then says both "too much is billed" and "bill all of it by hand", although `overBilled.cents` is there to use.
   - Say an amount only when it is worked out (something is due, or the service has ended). Before that say that the credit will have to be billed by hand when it ends. The test reads the page only after the return; read it on the day between too.
3. **Down time no longer follows the return once the hand-over was corrected in between.** `booking_fulfil` finds the down time a return ended by `booking_revision = ev.booking_revision`. A corrected START writes the use again with a new booking revision and leaves the down time at the old one. From then on they never match.
   - By hand, 30.00 a day: out day 0, down since day 7, Return pressed on day 9 (both ends at revision r). The hand-over is corrected by an hour (use r+1, down time still r). The return is taken back; really back on day 12. The down time stays closed on day 9, so 10 days are charged: 300.00, not 210.00. The page said "it is down again".
   - "Correct the return" to a later day does the same: the page says the down time ends at the new time, and it does not. To an earlier day it is refused as inconsistent.
   - Find it by the return that ended both (the revision of that event), not by the use's newest revision. Test: return, correct the hand-over, then take back; and then another time of the return.
4. **A hand-over moved to before the record's start, with an invoice issued: the page names the wrong way out** (change 6, not built for this case). `plannedPrice` gives the review no `issuedFrom`, and the planned branch returns before `withIssuedStart`. So the person reads "Change its start to ..., then generate charges again" and nothing about an invoice. After the yes, Generate says "Void those charges". The ruling was: refuse, unless the person has seen exactly that. Pass the issued start, or refuse. The test covers only nothing issued.

## Small, in the same round
- Change dates, shorter, under a rule by the agreed dates: "the next charge settles the difference" is not true. 210.00 issued and 150.00 owed: Generate refuses and asks for a credit of 60.00. Say that when the new price is lower than what is issued.
- "Bill ... by hand" stays for ever, also after a person did it, so a second person can bill it again. Until CREDIT-AHEAD-1: add "if nobody has done so yet".
- A draft made before a hand-over was taken back stays on its invoice: Generate refuses before it withdraws anything. The fence refuses its Issue, so no money is lost, but the way out (archive the draft) is said nowhere.
- `booking_stock_paired`: a unit that went out before its role moved stock, taken back, and handed over after the link: the early `RETURN NULL` also skips "a hand-over needs its stock". The ordinary door posts it; another door is no longer refused. Ask it only when the event is no new hand-over.
- After a rollback, or for a person who may hand over but not read the bookings, a second Hand over after a take-back uses the first leg again. As I read it, it is refused and not doubled, but no test shows the words. Show them.
- Tests the design read asked for and I did not find: a draft made before a correction and issued after; a part-paid invoice; the available count while the unit is out for an order's promise (5d); another company (the head of the edges file names it, the test uses another record of the same one).

## Read and in order
- **Stock.** Corrected earlier, later, twice and back to the first value, worked through by hand: each stretch has its own pair, never twice out. A unit moved, sold or used up since is refused (`stockShortThen`); all postings of one press are judged together. Closed period and the days limit are refused in words. Stock and booking take the same moment to the millisecond.
- **Another booking, a swap.** Another booking of the unit is refused by the engine and named only to a person who may read it; else "another booking that you may not see". An exchange itself is refused; the return after it can be put right.
- **Issued invoices** are never written. The same press twice returns the first answer; of two people the revision lets one through.
- **Right.** No right is made or widened: the operation asks the steward right that exists, the unit's and the record's reading, and stock its own. A reason is required and kept, and use is revised, never erased. Without the unit's reading the review shows no name and refuses.
- **The check after the return.** Refused while the opened record is not cancelled or archived, asked again in the same transaction.
- **Functions restated in 0272.** Each compared with its newest earlier text (0078, 0088, 0131, 0139, 0254, 0258): only what this packet adds. An app without the choice reads the same keys.
- **Controls.** 19 of its own; every text stands exactly once, also in the older files that moved. None covers 1, 2, 3 or 4: add one for each.

## Join notes
- PAUSE-RENT-1 restates `booking_fulfil` and `booking_owner_live` too: join it first, and prove 3 again with its own pause.
- CREDIT-AHEAD-1 must take over `byHand` and the words in `correctionPriceWords` together; they have to say one amount.
- Migration 0272 and reader 205 are renumbered by the join.
- 57fd7abb4 came after the commit I read: tests and lists only by its file names, not reviewed.

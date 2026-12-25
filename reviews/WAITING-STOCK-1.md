Verdict: ACCEPT
093672d48bb3556733ddf5144195b83d60bd6ac4

# WAITING-STOCK-1, Round 2
Read: the difference from 7036f6c4f only. No test was run by me. **This accepts the code, not the proof:** the record still holds `@@PROOF@@`, `@@CONTROLS@@`, `@@GATES@@`, `@@PROOF2@@`, and GitHub has no run for this commit. The three blocking points are repaired. Six small points are left; none loses stock or holds it twice.

## The points of round 1
| Point | Now | Where |
|---|---|---|
| B1 a draft takes goods | **done** | `lineStockWaitingAt` (`line-stock.ts`): only steps where a move holds, plus `waits.states`, which compile works out again. `waits` is offered only with "ordered on". The Job D line is back; `holds-without-shipment`, `holds-ordered-for-removed`, `part-for-record-cost` equal the base |
| B2 nobody can let go | **done** | `lineStockHoldsLetsGo`: a hold of free stock at any step, bought goods before the holding step; same permission; a hold a move made still refuses |
| B3a back to the supplier | **done** | `givingHosts`, `planGivingWay`, youngest first; named in the review |
| B3b a count | **done** | the same plan; locked, posted and read back in the count. An adjustment or scrap by hand still refuses: as ruled, and the record says so |
| 1 deadlock | **done** | `document-stock-executor.ts` 930-941: posted once more, never inside a list of steps; whole transaction, so nothing is doubled. The test forces a real deadlock. A count needs no repeat: every record it locks holds stock under the key it already has |
| 2 unreadable record | **done** | `forArrival` gives null: "For another record."; the slip's name needs the right to read slips |
| 3 letting go says nothing | **done** | the page of the hold: "Held for the next in line" |
| 4 untrue sentences | **half done** | see small point 1 below |
| 5 order | **done** | said in the record |
| 6 speed | **done** | 500 waiting lines, 20,000 reservations: 1,094 to 1,277 ms, page 170 ms (the lane's figures) |
| 7 missing tests | **done** | taken in again, finished, set aside, declined, Let go in a design with a hold move |

## My own calculation (K older; K and L need 4 each)
| Step | K | L | Free |
|---|---|---|---|
| the company says "from Draft on"; both drafts; 6 arrive | 4 | 2 | 0 |
| a person lets K's go: L still needs 2, K is left out | 0 | 4 | 2 |
| two arrivals of 3 at one moment, one stock key, so one after the other | 3, then 4 | 0, then 2 | 0 |
| undo: 1 of the 6 goes back | 4 | 1 | 0 |
| undo: 5 go back (missing 5: L 2, then K 3) | 1 | 0 | 0 |
| undo: all 6 go back | 0 | 0 | 0 |
| nothing said, no move holds: 6 arrive | 0 | 0 | 6 |
| nothing said, Open holds, both drafts | 0 | 0 | 6 |
| nothing said, Open holds, both already Open and short | 4 | 2 | 0 |
The last row follows the ruling ("from the holding step"), but it changes what a company with such a design sees without a new choice. That is why small point 1 matters.

## Small points, to be done before BUILT
1. **The approver is not told.** Round 1's sentence "Goods that name no line are held the same way" was taken out of `orderedOnSentence`. What replaced it appears only when `derived.waits` is set. In a design where a move holds and nothing is said, lines at Open do wait, and the text says "is then free stock". Use `derived.waits || holds` in both places, and say for that design: "While a move holds stock for it, goods that name no line are held for it too, the line that waits longest first." One unit test.
2. **A partly used hold is passed over, and an unlocked record is written** (`waiting-stock.ts` 638-655). `gone` skips the whole hold when the arrival's own plan took only a part; `givingHosts` had counted it in full. Example: K older holds 4, L younger holds 4, both of free stock; 4 more were ordered for L after the yes and sold as free. 3 of L's and 1 of nobody's go back: L's hold falls to 1, then K, whose record is not locked, loses 1. Right is L 0, K 4. The stock key guards the figures, so nothing is lost, but the kernel note says every such record is locked. Repair: leave out of `givingHosts` the holds of records the arrival names (or count on past them), hand `locked` to `planGivingWay`, and use up the rest of a partly used hold.
3. **After the choice is taken back** and no move holds, `linesWait` is false: holds made before stay, but a return and a count are refused again. Ask for given holds, not for waiting steps, in `givingHosts`, `planGivingWay` and `givingWayWords`. Until then Let go is the way out.
4. **A return is not bound to the names in its review.** A count asks again when its review changed (`previewStep`); a return compares only its lines. Another record than the one named may give way. Put the plan's text into what the yes is compared with, or tell it after posting.
5. **The two click paths** "Let go" at Open in a design with a hold move, and the review of a count on its page, are tested at the gateway only.
6. Fill the record's empty places from runs that were really made.

## Looked for and found right
- Stock held twice or missing: a hold gives way only for what is missing after what is free and after the arrival's own holds; the kernel still refuses below what is held.
- Locks: stock keys, records in ID order, item rows; no line row is locked after its header by this change, so ADR-0094 point 9 stands.
- Another company: every read asks for company, tenant and environment. A design without "ordered on" returns at `linesWait` before any read. Customer B's pins moved only in the schema and one sentence of guidance.
- Controls: the 27 here and the 32 of PART-FOR-JOB-1 each match exactly once. No older test was made weaker; the one control pointed anew still breaks what it names.

## For the lane that joins batch 271
1. **Reader:** `LINE_STOCK_WAITS_OPERATION_READER = 227` is taken (227 to 231 are in the batch). Give it 232 or later and move the pins with it.
2. **DROP-SHIP-1, delivery:** `freeing.stock` in `inventory-posting-service.ts` takes every line that is not set aside. The receipt of a direct delivery would give the customer's 1 to another waiting job, and the slip in the same act would then be refused. Leave the lines of such a delivery out of `freeing`.
3. **DROP-SHIP-1, undo:** put back, then send back. Without a change: M (younger) holds 1, K (older) waits. The put-back gives K 1, the send-back takes 1 from the youngest: M loses its part, for goods that were never on the shelf. Leave these lines out of `freeing` and out of `leaving` in both halves.
4. **DROP-SHIP-1, lines marked "Supplier delivers it":** they must not wait for shelf goods. `waitingLines` needs `!fact.direct`. git shows no conflict there.
5. **Joined tests for 2 to 4:** two jobs that wait for the same item, one that holds 1; deliver straight, undo; both unchanged.
6. **SHOP-STOCK-1:** items followed by lot or number are never given, so expiry does not meet it. A hold can now give way after a pick list was printed: the list must read the holds again when it is taken.
7. **TAKEN-LINE-1:** the order is settleArrivedHolds, holdSavedLine, passOn; what an ended line frees goes through `passOn`.
8. **MOVE-IN-1:** opening stock posts as a count: it serves no waiting line, and its undo now takes from holds of free stock. Decide both and test the undo.

---

# WAITING-STOCK-1, full review, round 1
Base 50bda0f31. Read only: no test was run. The record still says "controls and gates running" and holds three unfilled places (@@NEIGHBOURS@@, @@CONTROLS@@, @@GATES@@); this judges the code.
The frame is right: one writer of holds, what a line needs read by the one reading every page uses, chosen before the locks and read again under them, never more than came free now. Three things block.

## Blocking

**B1. A draft takes goods that the company said are held only later.**
`waiting-stock.ts` 219-240 lets a line wait at every step in `arrivalStates`. That list is not something the owner said: `lineStockArrivals` (`line-stock.ts` 354) works it out from the shape of the steps, and it always holds the first step (Draft, Quote). For goods a person ordered for that very line this was right. For goods nobody named it is a guess, and others are now refused because of it (RULE J). It also goes against two decisions of the owner of 6 December: each business decides when stock is booked, and a quote never touches stock.
- Example, the lane's own changed test (`holds-without-shipment`): this company set "Open holds". Job B needs 3 and was refused at Open: "Nothing was held." It stays a draft. Job C (2) is cancelled. Before: Job D needs 2 and opens. Now: draft B gets the 2, still cannot open with them, and the next job is told "Only 0 of PUMP is free". The old line `w.job('Job D', [[pump, '2']])` was taken out of the test to make it pass.
- Example without a hold move: a quote of March for 20 frames nobody answered, an agreed job of June for 20. 20 arrive: the quote gets all 20 and the agreed job 0, for as long as nobody closes the quote.
- Repair: a line waits for unnamed goods only where the design says it plainly. With a hold move: at the steps where the record holds (`hold.holdingStates`). Without one: not at the first step. Put the Job D line back.
- **For the orchestrator:** MAKE 24 of PROOF-2 has K and L as DRAFTS in a workshop where Open holds, so this repair turns it back to 0 and 0. In that shop a draft is a job that waits; in a rental it is a quote; nothing in the design tells them apart. Either the owner's mark ("waits for stock from this step on") is added and row 24 uses it, or the row stays open. The code must not decide it for everybody. REPAIR S32 passes if its jobs are open; check that.

**B2. Where a move holds, nobody can let such a hold go.**
`lineStockHoldLetGo` (`line-stock-hold.ts` 2114-2137) allows Release only in a design without a hold move. In the design of B1 the page shows no "Let go" and Release answers "A hold is released by its own record, not here". The record of the lane names "Let go" as the way out, and the brief asks for it.
- Example: draft K got 4 by itself. A person wants them for a rush job. Left are only: cancel K, or lower its line. K's place cannot be changed and K cannot be archived either: "Release the hold before changing where they are taken from", and there is nothing to release it with.
- Repair: allow Release, and show the button, for a hold made by an arrival or of free stock (`reason = ARRIVED`) while its record is not at a holding step. Same permission as today. Test in `withOrderingFor(true)`, with a control. Still needed after B1: named goods for a draft have the same dead end.

**B3. Goods that must leave are refused because of a hold nobody asked for.**
(a) Back to the supplier. `planLineStockSentBack` (1873) finds only lines the ORDER names. Goods given to a waiting line have none, so nothing gives way, and `enforceNegativeStock` refuses.
- Example: 6 wrong seals arrive for nobody; K gets 4, L 2. Sending the 6 back worked before; now "what is left is held for other records".
- Example with the numbers of the lane's own test "what is bought for a line is its own", without the 3 that lay there before: 5 arrive on the order for Bought (3); Oldest gets 2. Sending all 5 back: 3 go with their hold, 2 are Oldest's, refused. Before: 5 went back.
- Repair: a hold made from this arrival (its number says so) goes back with the goods, the youngest line first; its record is locked with the others in `lockArrivalHosts`; read back as today. Tests: no name, and part named.
(b) A count or a scrap. K, L and M need 4 each; 4 arrive, K holds 4; the count finds 3. Refused. Lower K to 3: the 1 goes to L, refused again. Let K go: L has 4; let L go: M has 4; let M go: the count posts. After that 3 good pieces lie free and three jobs that wait have nothing.
- Repair: when a count, an adjustment or a scrap leaves less than is held, holds made of free stock (`given`) are lowered by what is missing, youngest line first, in that posting, and its review says for which record. Holds a person or a move made still refuse. If that is too large for this round: a person's Release or a lowered line must be able to leave the goods free, and the record names this stop.
- The part "What can stop work that is live today" names neither (a) nor (b).

## Smaller points
1. **Deadlock of an arrival is not repeated.** The record says "PostgreSQL ends one and the server repeats it (tested)". That holds for moves and Release (`withIdempotentTransaction`), and only two moves are tested. A stock posting has no repeat: 40P01 becomes INVENTORY_POSTING_STORAGE_REJECTED, "PostgreSQL rejected inventory posting (40P01)". New with this lane: Cancel K (holds X, waits for Y) has K's row and wants L's; an arrival of Y has L's row and wants K's. They share no stock key. Nothing is lost, but the person at the dock sees those words. Repeat the posting once, or let a move skip a waiting record that somebody else has locked; test an arrival of Y against a cancel of K, and correct the sentence. Please repair it in this round.
2. **Page of the arrival** (`forArrival`, `ordered-for-read.ts` 598-648). With two types that wait and a person who may read one, the other type's hold is shown with quantity and with `ended` ("Taken on <name of the slip>"). The record says neither name nor figure. For a hold without a readable record show only "For a record you cannot open". The slip's name needs the right to read slips.
3. **Letting go says nothing.** After Release the page says "Release complete"; that the goods went to L stands nowhere, because their number ends in "from stock". Say it before the yes and after it, with the name only for who may read it.
4. **Sentences that are no longer true.** `ordered-on-words.ts`: "nothing is held again until more arrives" (another job's let-go serves it too) and "is then free stock". `apps/web/src/ordered-for.ts`: "What arrives is free stock", "the rest is free stock" in `purposeWords` and `comingNotes`. The approver reads the first two.
5. **Order.** The wait counts from the day the line was made. A line of 1 from March that is raised to 100 in June, or gets another item, stands before a job of May with all 100. Say it in the record, or count from the last change of item or of a raised quantity. Imported open jobs all count from the day of the import, not from their own date: name it.
6. **Speed.** `heldFromArrival` looks for `right(number, n)` with no index, over every reservation ever made, on each visit to an arrival. The number also carries only 8 signs of the ID. A receipt reads all waiting lines of its items twice while it has the stock keys. One measured run with 2,000 waiting lines and 20,000 old reservations.
7. **Tests that are missing:** goods taken in again, goods finished into stock, goods set aside, a declined approval (the record says so itself). These are doors that write stock: one test each. Also a design with a hold move for Let go (B2).

## Looked at and found right
- What is held for one job is safe from slip, hand-over, shipment, transfer, reservation and another job's hold: all of them count the one reservation row, and K's own slip takes K's hold.
- Bought for a job comes first; what is on order is not served twice; two lines of one record are not counted double (one table of lines holds for each type).
- Cancel, close, a lowered line and a removed line free the hold; archiving is refused while it lives. A forgotten record keeps it: see B1 and B2.
- Lots and serial numbers, another unit, places with booked units and another company get nothing. No kit rule was needed.
- A company whose design has no "Order what its lines are short of" returns at `linesWait`, before any read or lock. Its pins did not move. No SQL function was restated and there is no migration.
- The three older controls that were pointed anew still break what they name.

## Crossings for the join
- TAKEN-LINE-1: `line-stock-hold.ts`, `ordered-for-read.ts` and the interpreter on both sides, by hand; what its new end of a line frees must go through `passOn` too, with a joined test.
- SECTIONS-ONE-BILL-1: `ordered-for.ts`, `ordered-for-read.ts`, the interpreter.
- SHOP-STOCK-1 and MOVE-IN-1: `inventory-posting-service.ts`. MOVE-IN-1: decide whether stock that is moved in serves waiting lines, and say it.
- PROOF-2: rows MAKE 24 and REPAIR S32 depend on B1.

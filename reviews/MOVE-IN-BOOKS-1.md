Verdict: ACCEPT
c4f09d7fa39109fa3ff702e96cfeea5ab4fc1be7

# Second read: the answer to B1 (git show, diff, grep and log only; no test was run by me)

Read: `git diff e97b716d5 c4f09d7fa`, both joins, the text of 0242, 0254 and 0259 that the cure reads. No blocking point.

## B1 is cured in the code
`db/migrations/0327_move_in_books.sql`, `unit_place_counts`: a unit that is out is still left out at the place it is kept at, and is now counted as one unit at the place its hand-over moved it to. That is the place `booking_stock_held` gives, the same place its piece stands at.

1. **Counted once.** `booking_stock_booked` gives one row for a unit. The first part leaves out exactly the units that are out there, the new part adds exactly those. With a number, a way out that a way back has closed gives nothing, so an exchange or a time correction adds no second row.
2. **Every way of being out.** The kernel knows one: a booking in use with a stored hand-over that no way back has closed. Hired, on a job and at a repairer are the same to it; no trade is named. A hand-over from before the role moved stock left its piece in the yard, is not "out" here, and still counts at the yard. Right.
3. **The two functions agree.** `unit_place_rests` and `unit_place_moved` both read `unit_place_counts`, for the unit's own place and for the other one. The case of B1 by hand: one unit out at the van and one kept there, one piece at the van. Hand-over of the second is refused; its place may be put right to where its piece went; a unit may not be put on the piece of the one that is out; the return goes through.
4. **Lots, serials, no number.** With a number, the one the hand-over stored is compared, which is the number on the moved piece, also if the unit was renamed since. Without a number, all units of the item count. A serial that is out was already refused as out.
5. **Two people at once.** Keys and their order are unchanged. The count is still asked again under the stock keys of the hand-over, and the new part reads in that same statement.
6. **Another company.** The company goes into both functions as before; argument order checked against their headers (tenant, environment, release, company).
7. **Red without the cure.** By reading, yes: without the new part the van case, the "out there" case and the lot case each lose a refusal. `mib-place-out-piece` declares exactly these three. I found no note that this control was run; it is among the open gates.
8. **The joins of the two sessions.** 79cfe1398 and d164f2119 had no conflict and add nothing of their own. The files of each side all stand in the result. c4f09d7fa changes no file. Besides the cure: `place-change.ts` in the seam list, `paper` moved unchanged into `test/helpers/proof3-paper.ts`, the classified count 2291, the snapshot of the one function.

## Filed (no round)
- The filed points of the first read below stand.
- The record still has its places for filed points, controls and gates open; fill them at the join.

## Run and keep at the join
- On the last commit: `kept-at-change`, `transfer-in-books`, `hire-corrections`, `unit-stock-custody`. The last two were green only before the cure, and both hand over. Controls: `mib-place-out-piece`, `mib-place-stock-there`, `mib-hand-over-moved` first.
- **BATCH-275**: it has taken 0327 to 0333 and operation rungs 240 to 244. Renumber, and state the two closed-part functions again from its 0332 text plus `placeChanges`. Keep `#transferred` and `#adjusted(draft, recordId)`. `proof3-paper.ts` also cures its architecture red about proof3-refusals.
- **LOST-UNIT-2**: `unit_place_counts` must also leave out units that `booking_unit_lost` names, with a test: a lost unit has no piece, so counting it at its place refuses honest hand-overs there. Keep both keys in `#lockListStock` and `losses` in `STAFF_PARTS_CLOSED`. It states `booking_stock_booked` again; the new part must read that text.
- **EXCHANGE-ASKS-1**: `asks`, and both sides of the proof3 helpers. **LOT-EXPIRY-1**: numbers and generated lists only.

---

# Earlier text: first code review, Verdict REVISE at e97b716d54b0ccc93a308da413b2f5e015489d8c

# Code review (git show, diff, grep and log only; no test was run)

**Part (a), the transfer by hand: ACCEPTED.** Part (b), "Kept at": one point, a few lines in one function of 0327. Nothing else needs another round. The design read of 9425e5a2e stands below, unchanged.

## Blocking

**B1. The piece of a unit that is OUT counts as a free piece at the place where it is out.** `db/migrations/0327_move_in_books.sql:155` and `:161-165` (`unit_place_counts`): a unit that is out is left out of the units everywhere, but its piece is counted where it stands. So at any place that is somebody's "out" place there is a piece too many. `unit_place_moved` skips such a place as the OTHER place (`goes_out`), but not as the unit's own; `unit_place_rests` does not look at it at all, only at the unit's own out place. The out place is a link of each unit, so units of one item may be out at different places (two vans), and one unit may live where another one is out.
- **Nobody chooses wrongly.** P-5 is kept at VAN with its piece. P-9 (same item, no number) is out at VAN: 2 pieces there. P-5's piece is transferred to YARD2: VAN 1, YARD2 1. "Kept at" is not changed yet. P-5 is handed over: 1 piece, 1 unit (P-5), so "fewer pieces than units" is false and it goes. It takes P-9's piece: VAN 0, YARD2 1. A hand-over is not asked by `booking_stock_keep` (0259, custody returns early). Then P-9's return is refused: no stock at VAN. This is point 1 of the design read again.
- **The honest change is refused.** Same start, but P-5's place is changed to YARD2 after the transfer: 1 >= 1, "Its stock still stands at the old place".
- **The guard lets a wrong place through.** P-2 of 3 at MAIN is transferred to YARD2 (2 and 1). P-9 is out at VAN 2, which is not P-2's out place. By mistake VAN 2 is chosen: there 1 piece, 0 units, so "one stands free". P-2 is now kept on P-9's piece, and its hand-over takes it.
- **Cure:** count the unit that is out at the place where it is out, instead of nowhere: one more part in `unit_place_counts` that gives `(location_id,0,1,false,0)` for each unit of this item that is out: from `booking_stock_held(t,e,r,c,NULL,NULL)` where `is_out` when `own` is null, from `booking_stock_numbers(t,e,r,c,NULL,NULL,own)` where `is_out` for a lot. Both exist and give the place it left for. All three cases then come out right, and the cases of the design read stay as they are (at MAIN nothing changes). `goes_out` stays, for a piece moved to an out place by hand.
- **Red first:** the first and the third case in `kept-at-change.test.ts` (units with different out places; `w.equipment` takes one already), with the counts by place, and P-9's return going through at the end. One control at most (stock).

## The four points of the design read, in the code
1. Hand-over between the presses: `document-stock-custody.ts:330-337`. Asked at the review and again under the stock keys (`readCustodyImage` at `inventory-posting-service.ts:2308`); the button, the exchange and the linked step all pass there. Cured, but for B1.
2. Units that are out, lots, serials: cured at the yard they are kept at; the other side of the same thing is B1. A lot is counted by lot, a serial by itself, an item followed by number without a number is refused.
3. A return taken back: `requireStillKept`, also under the keys. Cured. Between transfer and change it is not refused, and rightly: if the return never happened, another piece was moved, and the counts agree.
4. The closed list: the path is on it with a reason, and Apply asks it after the roles are written. Cured.

## Checked and right
- **The new way through `stock_finish_legacy`:** 0164's text whole, plus eight lines. It opens only when the operation has no `stockBinding`, the attested effect is `transfer`, the person holds Post and its read, a person confirms, and the part is open. Then every line must give exactly two facts, sum 0, two places, one item and unit, no reversal. A receipt, an issue, two items on a line, two companies or another quantity cannot pass. Lot and serial come from the one line and go to both sides in the kernel. Stock below zero, a closed stock period, a closed month and a day before the books: refused, the last three in the same transaction.
- **Value:** no ledger line, outcome `neutralTransfer`, facts `quantityOnly`. `stock_ship_relief` (0299) adds pairs as 0 and works over all places: 12,000.00 stays, a take of 1 from 100.00 on 3 is 33.33. An item whose cost is not known keeps its state. Undo is the transfer back.
- **The yes:** the kernel's confirmation of this person, this input, this revision; the attested row belongs to that principal, 15 minutes, one post (`grant_id` unique). A second press answers the first result.
- **Two at once:** change of place takes the item's keys at both places in the one plan, before the row (`#lockListStock`), and asks again without waiting under the row's lock. Transfer, hand-over and a second unit's change all share a key with it, at READ COMMITTED. A Hold holds the unit's row, so it is seen or comes after, and then stands at the new place with its piece.
- **Doors:** one UPDATE writes the link (`setRecordLink`), behind `prepareLinkSet`. Edit, file and an approved change carry no links; a workflow or a linked step has no yes for it; the assistant is not offered it.
- **0327:** `staff_member_closed_part` and `staff_part_waits` are 0325's text plus one row or word each (compared with 610cd3762, fed57069a and 2b9e9fda4). Owner, search_path, REVOKE and grants right; every read is by tenant, environment and company.
- **`surface-contract.ts`:** the operation is skipped before it is bound, so it makes no button and opens nothing. The page's reads and rights are as before.
- **Closed and same bytes:** both parts are closed in the real sign-in, `stockTransfers` asked by the posting itself. Without the choice no operation, no rung, same hash.
- No industry word in the code.

## Filed (no round)
- A unit that was sold or written off and is not archived still counts at its yard. With a loose piece of the item anywhere else, every hand-over of that item from that yard is refused, and the sentence only speaks of a moved piece. Add "or archive the one that is gone".
- The closed list is asked when the choice is first made (`booking-slot-stock.ts:345`), not again when a later change adds a booking rule on that link.
- Two roles that read the same place but another item or out link: `unit_place_now` asks the first one only (`LIMIT 1`). The form links them alike.
- `unit_place_moved` unpacks the whole operation catalog for each hand-over in every company, twice, also where the choice is off. After BATCH-275's STOCK-SPEED-1 it is the slow one of a list of many units; keep the answer for the transaction, as `booked_stock_plan` does.
- Not tested: hand-over against change of place at once; two units for one free piece at once; a person who may not edit; a transfer of a lot in the books. By reading all are right.
- More places than one page of the picker: the change cannot be made there (in the record already).

## At the join
**BATCH-275 (9fe0a6307)**
- Its migrations 0327 to 0333 and operation rungs 240 to 244 are taken: renumber both here. The two closed-part functions are stated again in 0328, 0329 and 0332: start from the LAST text there and add `placeChanges` to each, or its new rows are lost without a sound. The 17 older controls that name 0327 move along.
- `inventory-posting-capability-executor.ts`: keep `#transferred` and the new `#adjusted(draft, recordId)`. `link-set-dependents.ts`, `reader-rungs.ts`: both sides.
- Nobody states `stock_finish_legacy` again. 0330 and 0331 state the relief and movement checks again, so run `transfer-in-books`, the count, freight and ship files on the joined tree.

**LOST-UNIT-2 (d1338cc3d): needs a line of code.** A lost unit is `returned`, not archived, and still names its yard, while its piece is gone. `unit_place_counts` would count it there. Then after one loss, with a loose piece elsewhere, every hand-over of that item from the yard is refused, and another unit's place may be changed with no transfer. Leave out units for which `booking_unit_lost` says yes, and let `unit_place_rests` refuse the lost one itself. One test: 3 pumps, one lost, one loose at YARD2; the hand-over goes, the change without a transfer is refused.
- Both add stock keys to `#lockListStock`: keep both (`...lost` and the link). `STAFF_PARTS_CLOSED`: `corrections, dates, losses, placeChanges`. Its eight rows in the closed-part text too.

**EXCHANGE-ASKS-1 (4389e6bd4)**
- `STAFF_PARTS_CLOSED` gets `asks` too; its rows and `staff_part_waits`; the assistant's guidance: both sentences.
- `proof3-company.ts` and `proof3-days.ts` were added on both sides: keep `keptLater` and `exchangeStep`; (f) and (g) are theirs, (h) is ours. Run an exchange for a unit whose piece was moved and not put right: refused.

**LOT-EXPIRY-1 (af5c4828f):** no shared function; migration number and generated lists only. Run its files with one lot transferred by hand.

**Run and keep:** `kept-at-change`, `transfer-in-books`, `proof3-long-run`, `staff-finished-goods-closed`, `unit-link-later`, the unit-stock, exchange, correction and linked-step files, `link-set` files, the 13 controls and the 17 that moved, the schema snapshot.

---

# The design read of 9425e5a2e (it held on its own before the code)

Its verdict was REVISE for part (b), at 9425e5a2e08eb517c3f5b1ce9749ef8e010e73a2.

# Design read (git show, diff, grep and log only; no test was run)

**Part (a), the transfer: ACCEPTED as designed. It may be coded now.** Part (b), "Kept at": four points below, each a few lines. No new role, right, account role or tax rule is needed in either part, so there is no question for the owner.

## Blocking (all in part b)

**1. "A hand-over is refused meanwhile" (b.6) is not true for pieces without a number, and stock goes wrong by place.**
`currentUnit` (`document-stock-custody.ts:280-355`) takes the place from "Kept at"; the only stop after it is stock below zero at that place. The pumps of PROOF-3 are such pieces.
- Three pumps kept at MAIN, 3 pieces there. One is transferred: MAIN 2, YARD2 1. Before "Kept at" is put right that pump is handed over: MAIN 1, YARD2 1, out 1. True is MAIN 2, YARD2 0, out 1.
- With a number of its own the claim holds (that number is no longer at MAIN).
- Smallest cure: ask the question of b.5 in `currentUnit` too, only for a role with `placeChanges` and an item without numbers. Refuse in words when "Kept at" has fewer pieces than units that stand there AND another place, not an "out" place, has more pieces than units that stand there. A piece that is only lost (2 pieces, 3 units, nowhere more) stops nothing. The button, the linked step and the exchange all pass there.

**2. The count of b.5 must leave out units that are out, and must count for a lot.** The piece of a unit that is out stands at its "out" place (0221), while the unit is still "kept" at the yard.
- Allowed wrongly: P-1, P-2, P-3 kept at MAIN, P-1 out, so MAIN 2 pieces; YARD2 has 1 loose piece. 2 < 3 and 1 > 0, so P-2 may be put to YARD2 with no transfer at all. Left out as it should be: 2 < 2 is false, refused.
- Refused wrongly: P-9 is kept at YARD2 and is out. One pump is truly transferred there: 1 piece, 1 unit, "more" is false, and the honest change is stuck until P-9 is back.
- A lot is shared: two units of lot L at MAIN, one piece of L transferred. "That number is at the new place" lets BOTH units change. Only a number of one piece (`item_tracking_unit`) may use the short question; a lot is counted per lot, as pieces without a number are.
- Smallest cure: "units that stand there" = kept there, not archived, and not out by the bookings. For a unit already out, `booking_stock_held` gives the answer.

**3. A return that is taken back after the place changed takes a piece from the old yard.** The correction repeats the unit and places of the stored hand-over, "whatever the unit says of itself by now" (0293, `inventory_custody_repeats`; `readCustodyImage`, `subject.repeats`).
- Pump back at MAIN (3), transferred (2 and 1), "Kept at" YARD2. Then its return is taken back: MAIN 1, YARD2 1, out 1. True is MAIN 2, YARD2 0, out 1. Today this cannot follow a change of "Kept at", because there is none.
- Smallest cure: refuse to take back a return when the unit's "Kept at" is no longer the place of the stored hand-over: "It was moved to YARD2 since. Move it back and put its place back first." Only a company that uses the new choice can ever meet it.

**4. The closed list of what rests on a link is passed by.** `link-set-dependents.ts` says: a link named anywhere the list does not know, or named under "never", gets no set operation. `documentPosting.roles.location` is not on it, and a link used by a booking rule (`booking.resourceEligibility.relationId`) is "never". The design makes the operation without asking.
- Smallest cure: add that one path to the list with its reason (allowed, because of the check of b.4), and let Apply ask `classifyLinkDependents` / `linkSetMayBeEmitted` and refuse in words, naming what rests on the link.

## Answers to the lane
- **Q1 (loose pieces beside the units):** yes, the strict side. The other side lets a forgotten transfer through. Say in the refusal what to do: transfer the piece back, or follow the item by number. Name it as a known limit: 3 units and 2 loose pieces at MAIN, one moved, leaves 4, and the change stays refused.
- **Q2 (two presses):** yes, leave the one press out, once point 1 is in.

## Part (a) checked against the code
- **Which account:** one stock account for a company (0104, `stock_accounting_companies`), none for a place. A dimension stands only on income and expense lines. So no entry and no account question.
- **Average cost:** `stock_ship_relief` (0299) works by item over all places and leaves the pair out. 3 at 4,000.00 = 12,000.00; after the transfer 1 and 2, still 12,000.00; one shipped from YARD2 costs 4,000.00, 8,000.00 stays. 100.00 on 3: 33.33 out, 66.67 stays, with or without the pair.
- **Freight later:** 90.00 more = 12,090.00; one shipped costs 4,030.00, 8,060.00 stays. Shares leave transfers out (0261, 0299).
- **A unit that was made at its own cost:** 5,200.00 beside 12,000.00 = 17,200.00 on 4, 4,300.00 each at either place. Its undo is refused while it is away (`stockFinish.movedSince`) and works again after the transfer back.
- **Numbers:** the kernel asks each number at each place, and a serial once in the company; the facts are two for each line, as the function wants.
- **Undo:** the transfer back, on an open day; refused when the piece has left YARD2 since. The shipped app has no reversal of a transfer, so there is no second way.
- **Two people:** stock keys of both places in one order first; the second finds the first's result and is refused below zero. The books row is taken for sharing after them, as a count does.
- **Right:** `stock_difference_permitted` asks the right to Post and the right to read it, the same as today. Nothing is opened.
- **The smaller cure** (a binding in the shipped Post) would change every company's release and prompts. The lane's way does not: outside the books no approval, no preview, same bytes.

## Filed (no round)
- The built-in goods receipt (`receiving-capability-executor.ts:498`) and shipment (`fulfillment-capability-executor.ts:345`) have the same refusal by reading. This cure does not cover them and must not: they carry value and need a clearing or cost of sales account. Stock stays right, since they refuse. Say so in the record and in PROOF-2-list.md. "Put away" opens this transfer and is cured.
- "With a number of its own" must come from how the item is followed, not from the field: the field is the unit's name when nothing else is chosen, so every unit has one.
- The check reads the item before the keys; read it again once the record's row is locked.
- "Held, booked or out" is read from the bookings, also for a unit that left before its role moved stock, and is asked also for an item that never moved.
- Refuse a new place that is the unit's own "out" place, or is archived. An empty old place (allowed today) asks only the new one.
- A booking made between the two presses blocks the change of place: the refusal should say to cancel it or to transfer back.
- The refusal of a day the books are closed through belongs to the new way only; a release with a binding keeps what it has.
- `stockTransfers` goes into `STAFF_PARTS_OPENABLE` and its unit test; PROOF-3's company needs the word before its row turns.

## Tests wanted with the amounts above
Points 1, 2 (three cases) and 3, each on pieces without a number; the freight case; two transfers of the last piece at once; a transfer against a change of place at once. Controls: one for each protection of stock and money only.

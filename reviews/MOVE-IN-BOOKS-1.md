Verdict: REVISE
9425e5a2e08eb517c3f5b1ce9749ef8e010e73a2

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

# BILL-TAKEN-1 — An order is billed for what its slips took, once

Status: PARTIAL (gates still running; see Gates)
CI tier: pending
Base `packet/BATCH-251L` `cacd284d7` joined with `packet/OWNER-DISTRIBUTION-1` `d522dc22f`. Critical: migration, money. No workflow dispatched, no Chromium or dependency installed.

**Exists (read first).** "Bill lines" bills one stored amount per order line, whatever left stock (`docgen-bill.ts`); once-only rows per bill line (`open_item_supplied_lines`, 0082/0159); one unchangeable movement per slip line, a return with the opposite sign (0099/0100); `lineStock` names the Take, the slip and its lines; quantity times price rounded once, half to even (`billableCents`).
**Missing.** Nothing tied a bill to a slip: an order that shipped 7 of 10 was billed 50.00 or typed by hand, and could be billed again.
**Slice.** Slice 1 of design BILL-SHIPPED-1 only: a second line source, `taken`, for the existing billing button; the database refuses a second claim. Any owner-built record whose lines take stock can use it.

## Claims

1. "Bill what was taken" drafts one line per confirmed slip line: the quantity still out by the stock movements, times the line's price per unit. 7 of 10 at CAD 5 is 35.00, the other 3 are 15.00; the line reads "7 EA · Order 1/1".
2. The database refuses, for every caller: a second live bill line for one slip line; more than is out, at draft and again at issue; more of a line while goods billed on it came back; a line billed both whole and by slip. One lock per order line, in one order, serializes them.
3. Goods put back before issue: the draft cannot be issued, and the next press takes them off. Goods put back after issue and taken again: refused, naming the bill, until it is voided. Never 85.00 for 10 at 5.
4. A line whose quantity can be entered in another unit is refused at design time (a price per box times pieces would be a silent wrong amount).
5. Customize and the AI drafter offer it from one list; the Builder's order form gets one more choice, "Price per unit (bills what was taken)".
6. The press asks for the person's read right on the slips and says nothing about them without it.

## Migration and grants

`0224_supplied_quantity_claims` (provisional: the stream must be contiguous, so 0226 cannot load on this base; OWNER-DISTRIBUTION-1's `0219` became `0223` for the same reason). Four claim columns, three indexes, `stock_line_out`, a lock helper; replaces `open_item_supplied_forward`, `open_item_supply_lines`, `open_item_mark_supplied`.
Grants: EXECUTE on `stock_line_out` to `north_star_runtime`, as the design names. `open_item_supplied_by_key_prefix` returns the claim too, which PostgreSQL allows only by dropping and creating it, so its existing EXECUTE to the same role is stated again. No table grant, no permission, no role.
Surface reader rung 120 and shards 189 to 191 are provisional.

## Controls (`test/evidence/BILL-TAKEN-1.expected-red.json`; each run red and restored in the sandbox)

`taken-once-per-slip-line`, `taken-not-more-than-out`, `taken-returned-then-shipped-again`, `taken-billed-other-way`, `taken-claims-serialized`, `taken-other-company`, `taken-quantity-not-ordered`, `taken-slip-read`.
Older controls re-run red because their text moved: `order-bill-amount`, `docgen2-amount-unchecked`, and `order-bill-rebind` (re-pointed to the renamed variable).

## Gates (sandbox PostgreSQL 16, Chromium of the machine, Node 22.22.2)

Still running: the clicked journey, the whole unit suite, two staff planning files.

## Test it yourself

1. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/taken-claims.test.ts test/postgres/bill-taken.test.ts` (about a minute).
2. By hand: Customize, New record with lines, "Plan outgoing stock · Take", Customer invoice: name, amount per line, **Price per unit**, prefix. Publish. Order 10 at 5, take 7, press "Bill what was taken": a draft of 35.00. Press again: "Nothing new to bill".
3. Put that slip back before issuing the draft, then press Issue: refused, saying some of it came back to stock.

## Decisions

- The order form asks for the price per unit instead of guessing which money column it is. Named, the order gets "Bill what was taken" **instead of** "Bill lines"; left blank, "Bill lines" as before, so earlier saved proposals still replay. The design said "instead" without a choice.
- The refusal says "Void that bill", not "Void or credit": no credit frees a line until slice 4.
- A taken line is earned on the day it was taken (its own `earned` kind), so the bill's date must be that day or later.
- Reviewed only by this lane; the Critical read is owed.

## Owner may change

O1 and O2 (tax and permission of a credit) belong to slice 4 and are not touched. Tax on these bills: today's rules, no new treatment.

## Left

- **An existing design with "Bill lines"** cannot swap to the new button: the two are refused side by side and no Customize change retires a billing button. Its orders are protected by claim 2.
- Adding the button alone to a published design depends on staff review admitting a change without storage (design section 5.2).
- Slices 2 to 5: quantity on Take, owed per line, credit part of a bill, return part of a slip.
- A bill typed by hand names no slip; no rule can recognise it.

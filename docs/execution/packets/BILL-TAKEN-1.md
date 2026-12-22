# BILL-TAKEN-1 — An order is billed for what its slips took, once

Status: PARTIAL (FOR THE LANE, 21:25Z: two points were ADDED to your round at the end of lane-briefs/ROUND-254.md on origin/claude/lane-briefs: fetch and read them before you finish)
CI tier: pending full
Branch `packet/BILL-TAKEN-1`; `packet/BATCH-253` 3fe4ec9f6, `claude/older-controls-254`, `packet/TAKE-QUANTITY-1` 650485b10 and `packet/PRICED-SUPPLY-1` 2a8729e26 merged. Review round 1 (26e97e289, REVISE) is answered below. Critical: migration, money. No workflow dispatched, no dependency added.

**Exists.** "Bill lines" bills one stored amount per order line, whatever left stock (`docgen-bill.ts`); one unchangeable movement per slip line, a return with the opposite sign (0099/0100).
**Missing.** Nothing tied a bill to a slip: an order that shipped 7 of 10 was billed 50.00 or typed by hand, and could be billed again.
**Slice.** Slice 1 of design BILL-SHIPPED-1 only: a second line source, `taken`, for the existing billing button; the database refuses a second claim. Any owner-built record whose lines take stock can use it.

## Claims

1. "Bill what was taken" drafts one line per confirmed slip line: the quantity still out by the stock movements, times the line's price per unit. 7 of 10 at CAD 5 is 35.00, the other 3 are 15.00. A part is never billed at the whole line's amount: 4, then 6 of 10 at 5.00 are 20.00 and 30.00.
2. The database refuses, for every caller: a second live bill line for one slip line; more than is out, at draft and again at issue; more of a line while goods billed on it came back; a line billed both whole and by slip. One lock per order line, in one order, serializes them.
3. Goods put back before issue: the draft cannot be issued, and the next press takes them off. Put back after issue: every press names the bill, and the record page says more is billed than is out, also when nobody presses. More of the line waits until that bill is voided.
4. The person reads before Confirm, and again after it (the stored receipt too): a typed total that is not quantity times price, with both amounts; a line that never takes stock, by name and amount; a bill typed by hand for the same customer. A press that billed nothing never reads "done": its warnings go into the refusal.
5. After an edited order line the words say what stays billed and what is still to bill. They never advise typing a line by hand or voiding a correct bill.
6. A line, slip, quantity or bill number is named only to a person who may read that record type; anybody else reads a plain sentence. Without the right to read slips the press refuses, slips or none.
7. Refused at design time: a document that prices its own lines (`PRICED_LINES_NOT_SUPPLIED`), a line quantity that can be entered in another unit, "Bill lines" beside this button on one line table.
8. Customize and the AI drafter offer it from one list; the Builder's order form gets "Price per unit (bills what was taken)".

## A bill typed by hand

**It is a warning, not a lock; the gap is not closed.** A typed line names no slip, so the database cannot refuse billing the same goods again. Beside a new draft the page and the press name bills of the same customer, company, currency and bill type that have typed lines and are not void, with their typed amount; three by name, then a count. When the owner has linked the bill to the order: a bill that names this order says so, one that names another order is left out. Bills of another type are not looked at. A customer billed by hand for years reads this at each press that drafts. "Bill lines" (the older button) gives no such warning.

## Review round 1: what changed

- Defect 1 (notes never reach the person): claim 4, on PRICED-SUPPLY-1's shared notes. Defect 2 (a line without stock is never billed): claim 4 and the approver's text; it is still not billed. Defect 3 (a false instruction): claim 5.
- Points (a) to (e) of the ruling: notes in the refusal; at most 600 characters, the rest counted (`oneSentenceEach`); every source of a draft line is compared; a kept line keeps its claim; priced documents refused, rung 122 after 121.
- Joining PRICED-SUPPLY-1 round 3: the amount to agree with is, for a part taken, the order's price for exactly that quantity (`chosen` in `docgen-bill.ts`). The fourth argument of `priceSuppliedLine` is gone together with the comparison.
- PRICED-SUPPLY-1's control `priced-supply-checked-after-pricing` was re-pointed (one variable renamed) and run red again.

## Migration and grants

`0231_supplied_quantity_claims` (provisional). Four claim columns, three indexes, `stock_line_out`, a lock helper; replaces `open_item_supplied_forward`, `open_item_supply_lines`, `open_item_mark_supplied`. Six controls point at it: the first six below.
Grants: EXECUTE on `stock_line_out` to `north_star_runtime`, as the design names. `open_item_supplied_by_key_prefix` returns the claim too, so it is dropped and created and its existing EXECUTE stated again. No table grant, permission or role. The typed-bill warning uses functions the runtime could already call.

## Controls, 24 (`test/evidence/BILL-TAKEN-1.expected-red.json`)

`taken-once-per-slip-line`, `-not-more-than-out`, `-returned-then-shipped-again`, `-billed-other-way`, `-claims-serialized`, `-other-company`, `-quantity-not-ordered`, `-slip-read`, `-total-before-confirm`, `-total-said`, `-not-from-stock-named`, `-notes-in-refusal`, `-edited-line-words`, `-returned-bill-named`, `-every-source-compared`, `-priced-document-refused`, `-not-from-stock-approved`, `-page-says-overbilled`, `-bill-number-needs-read`, `-told-from-slip-lines`; new in this round: `-part-not-whole-line`, `-typed-bill-said`, `-typed-bill-before-confirm`, `-typed-bill-of-other-order`.

## Gates (sandbox PostgreSQL 16, Node 22.22.2, Chromium of the machine)

Still running; the numbers follow in the next commit.

## Test it yourself

1. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/taken-claims.test.ts test/postgres/bill-taken.test.ts` (about two minutes).
2. By hand: Customize, New record with lines, "Plan outgoing stock · Take", Customer invoice: name, amount per line, **Price per unit**, prefix. Publish. Order 10 at 5, take 7, press "Bill what was taken": a draft of 35.00. Press again: "Nothing new to bill".
3. Type a bill for the same customer by hand, take the other 3 and press: the typed bill is named before you confirm.
4. Put a slip back before issuing its draft, then press Issue: refused, saying some of it came back to stock.

## Decisions

- Named, the price per unit gives the order "Bill what was taken" **instead of** "Bill lines"; left blank, "Bill lines" as before, so saved proposals still replay.
- "Void that bill", not "Void or credit": no credit frees a line until slice 4. A taken line is earned on the day it was taken.

## Owner may change

A line without stock is named, not billed (recommended choice; billing it is a follow-up). O1 and O2 (tax and permission of a credit) belong to slice 4. Tax: today's rules, no new treatment.

## Left

- An existing design with "Bill lines" cannot swap to this button: no Customize change retires a billing button.
- Credit part of a bill, return part of a slip (slices 4 and 5); typed bills of another bill type; a link that is a picked text field is not read as naming the order.

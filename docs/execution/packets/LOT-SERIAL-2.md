# LOT-SERIAL-2 — Lots and serial numbers on every way stock moves, and one page that says where a number went

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/LOT-SERIAL-2` from `packet/BATCH-254` (tip `66bd5ac12` merged) with LOT-SERIAL-1 `e8e7635ba`. Critical: kernel. The owner's yes of 2026-12-22 is recorded in ADR-0016 v2 (Accepted). **Migration 0244** (0237 on this branch; BATCH-257 renumbered it) is LOT-SERIAL-1's own, rewritten here; no other. Readers 154 (page) and 155 (operation), 147 and 148 on this branch. No permission or grant is added; one is gone (`stock_tracking_enable`).

## What existed, what was missing, the slice (≤20 lines)
- **Existed.** The kernel kept stock per number for the built-in adjustment and transfer only. Every other path refused a followed item. The switch had no screen. The posting read an item's whole history (review follow-up 1).
- **Missing.** A number on receipts, shipments, counts, holds, owner-built documents and booked units; the owner's screen; a trace.
- **Slice.** One generic input (`stockNumbers`) on any Task row: typed when stock comes in, chosen from what is free at that place when it leaves; one row becomes one row per number, and they must add up. One optional line role (`trackingNumber`) on any stock document an owner builds. A return never asks: it takes the number of the movement it undoes.

## Part A: the ten review follow-ups
| # | Now |
|---|---|
| 1 | One indexed lookup. Item with 20,000 movements: check 4.6 ms → 0.03 ms (1,179 → 1 buffer); whole posting, median, 193 → 169 ms at its busy place, 120 → 84 ms elsewhere (the rest is the older negative-stock read). |
| 2, 3, 7 | An unassigned character is refused, never dropped; pinned vector. Empty and "Not tracked" are one mode; ids compare as uuid. |
| 4 | What fixes Tracking is stock: a movement, a live hold, a line of a stock document or count (an owner's own too). An order or quote line, a bookable unit or a unit conversion only names the item and fixes nothing. |
| 5 | Screen `/?customize=stock-tracking`, linked beside "Go-live settings": permanent words, one confirmation, per company. The item page says before anyone tries whether Tracking can still change. |
| 6 | Only a signed-in person in the owner seat; never an AI employee; only a live company. |
| 8, 9 | Renumbered; hold and history tests say what they prove. |
| 10 | Reconciliation compares the number (`SOURCE_DOCUMENT_TRACKING_NUMBER_DIVERGED`). STOCK-DIMENSIONS-1: see below. |

## Part B: every path
| Path | Number |
|---|---|
| Adjustment, transfer; goods receipt; return to supplier; shipment; counter sale | Yes, on the page |
| Order hold ("Reserve") | Yes. A held number cannot be taken by anything else |
| Stock count | Start lists each number; a found one is added; a serial counts 0 or 1 |
| Shipment correction, receipt correction, count reversal | Yes, same number only. **No page exists for them** (none did): records and assistant |
| Owner-built: receive, take, take part, put back, put back part | Yes. Take offers a box per free number. "Put back part" has no Customize form yet (RETURN-PART-1); proven on its binding |
| Booked unit out and back | Its own number: its name, or the text field chosen in Customize |
| **Refuses in words:** a hold placed by a record's own step | It keeps a quantity and nobody chose a number |
| **Refuses in words:** a take-from-stock or booked-unit setup made before this packet | Its lines have no place for a number |

**Many numbers at one place.** A page lists the first 100 and says "100 of the 600 numbers here are listed. Type any other one."; Take has a box for the others. A typed number, or one the assistant names, is looked up among all of them; "not on hand" is said only after that. 600 serials: open and review took 569 ms. A count page states an expected quantity for the first 50 numbered lines only.

## Part C
"Where did this number go" (`/?stockNumber=…`, linked from the item page): each movement with day, place, document, what it is for, supplier or customer. A company whose movements the reader may not see shows only that; a record they may not open is "a record you cannot open". 500 movements a page.

## Proof
- `stock-tracking-clicks` (Chromium, one company): 5 serials and a lot of 20 in; 2 and 7 sold; 1 and 3 back; 1 and 5 to the supplier; counted; the trace lists each; 3 drills at 40 = 120.00, 11 of the lot at 3 = 33.00. Orders, the customer's return and the count were saved as records.
- `stock-tracking-trade` (buy, return, ship, hold, counter sale, correct, count, trace rights), `-documents`, `-units`, `stock-tracking`, `-upgrade`; unit `stock-tracking-binding`, `stock-tracking-screen`.
- `stock-tracking-many` (600 serials, number 550 shipped, 540 held) and `stock-tracking-history` (own order line, bookable unit, drafted stock line; Take past the list): both fail on the code before review round 1. The conversion case is in the unit test `stock-tracking-binding`, on a compiled design.
- Controls, 14, each run red and restored: `tracking-any-link-is-history`, `numbers-past-the-list-not-looked-up`, `tracking-switch-by-a-colleague`, `tracking-switch-for-a-stranger-company`, `tracking-batch-to-unit-after-stock`, `tracking-empty-is-a-change`, `tracking-hold-not-history`, `reconcile-ignores-number`, `unassigned-character-dropped`, `another-number-comes-back`, `held-number-taken`, `number-lost-on-an-owner-document`, `owner-hold-without-a-number`, `trace-without-the-right`. A serial out twice and a wrong lot are LOT-SERIAL-1's.
- Eight older controls follow the lines they guard, none weakened; each run red: `history-mode-mismatch-posts`, `hold-on-tracked-item`, `unit-quantity-not-one`, `bom-6a-screens-unchanged`, `stock-count-review-accepts-duplicates`, `count-repeats-an-item`, `stock-reducers-observe-live-reservations`, `correction-validates-resulting-reservation-backing`.

## Gates (lane)
- Typecheck, ESLint, Prettier on touched files, `regen-shared --check`, `check-expected-red` (5,210 entries), production build: clean.
- Unit, compiler, architecture, integration, agent: see the batch's full run. Not green here, only for want of Docker: 3 tests in `dependency-boundaries`, 1 in `repository-hygiene`, 2 in the lock test (it cannot be refused a write as root).
- PostgreSQL: see the batch's full run. `inventory-backup-restore` fails here on the base branch too (its restore needs Docker).
- **Not run:** the other PostgreSQL files, the owner-click journeys, performance suite, hosted CI, a real model call.

## STOCK-DIMENSIONS-1 (`30fefa8d1`), never reviewed: what it does
Lines that take stock can be entered in any unit (2 cases = 8 each). Only the exact conversion writes the stock quantity and unit; half a case that does not divide, or an unknown unit, is refused; the slip copies the converted figures. Compile rule `lineStockConsumer` refuses a binding that reads the entered quantity. Form and assistant share one list. Its named defect stands: the first activation that creates the Unit conversion list fails until its new permissions are given (ENTERED-UNITS-ACTIVATION-1).

## Test it yourself
1. As the owner: Customize → Lot and serial numbers → turn it on for one company. As anyone else: "Only the owner can turn this on."
2. Make an item, set Tracking to By unit, before any stock. Buy 5; on Receive type five serials, one to a line. Four is refused: "add up to 4, and the quantity is 5".
3. Sell 2: tick two of the five. Reserve a third for another order: it is no longer offered.
4. Open the item → "Where did a number go" → type a serial. Open an item with stock: the page says it stays Not tracked.

## Decisions (one line each)
- A number's history is all numbered or all not, so one earlier movement answers for all.
- The lookup by number alone (no item) reads the company's movements; the page is reached from the item, which uses its index. No new index.
- An owner's own field named "Tracking" on Item now clashes with the supplied one; two sample designs were renamed.
- Older tests that read a lower app-version floor strip the new inputs first; their floors are unchanged. The database's own check of an owner's document compares item, place, unit and quantity, not the number; the kernel compares it.
- One hundred numbers are listed, the rest are typed by name. Nothing was decided on tax, the variance role, currency or access.

## For the join
- Joined in BATCH-257: Hand over names only the orders that hold the unit's own number; a number typed on Take without how many is refused when its line cannot be read.
- **A booked unit must keep its OWN number** (0242 keeps a count): packet BOOKED-NUMBER-1, after this one. The rule belongs in SQL, at commit, beside the count: replace `booked_stock_plan`, `booking_stock_keep` and `reservation_stock_keep`, add the number's canonical form and one count per number (plan in the review).
- Corrected from the review: in the kernel nothing changes for it. `currentReservedAtIdentity`, the `heldByNumber` loop and `currentUnit` stay as they are (the kernel may not read bookings), and so do `booking_stock_booked`, `_held` and `_left`.
- Asked earlier, for the words: `onHand` in `stock-numbers-read.ts` (all lists and typed numbers), `onHandOfNumber` in `line-stock-draft.ts` (Take, assistant), `assertItemLocation`, `onHandOfNumber` and `reservedQuantity` in `fulfillment-lifecycle.ts` (Reserve), `reviewCountedLines` in `stock-count-route.ts`. `freeAt` in `line-stock-hold.ts` refuses numbered stock already.
- A saved receipt or reviewed slip that was approved before this packet and not finished must be prepared again. Linking a booked unit again adds its number field, so it is refused while a unit is out.

## Follow-ups
Numbers on a step's hold; a page for a customer's return; adding the number to older setups; "assign numbers" to existing stock; expiry dates; cost per lot (cost stays the item's moving average).

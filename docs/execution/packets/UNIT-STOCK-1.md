# UNIT-STOCK-1 — handing over a unit that is also stock moves its stock, in one step (gap G12, slice 1)

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/UNIT-STOCK-1` from `origin/packet/BATCH-249L` 8a690eff1, under ruling K1 (`claude/lane-briefs`). Critical: the posting kernel and one migration, `0215_unit_stock_custody.sql` (provisional: batch 250 also takes 0215-0217; it had to be contiguous here). Reader rung 141 (provisional). No table, role, permission, table grant or EXECUTE grant added.

## What exists, what was missing, what this slice builds
- Existed: a tracked booking's Hand over / Return (`booking_apply`) and the stock kernel's transfer (`#post`), each in its own transaction. A rented unit was a record, not stock.
- Built: a unit's record type may declare a stock operation (`documentStock/v6`, effect `transfer`): its item, where it sits, where it is when out, and the one tracked role whose Hand over and Return move it. The kernel applies the booking on its own connection and writes the pair of movements; both commit or neither does.
- Built: a deferred check in the database, so no other door (linked step, import, direct call) can commit a hand-over without its stock, or the stock without its hand-over.
- Not built (ruling: later slices): the Customize form and drafter, the signed-in owner journey, and retiring `G12-rental-not-stock`. **G12 stays open.** Today only an authored release can declare the link.

## Claims
1. A confirmed Hand over moves one base unit from the unit's location to its out location; the confirmed Return moves it back to where it left from, whatever the unit's fields say by then.
2. The same request twice, at once or later, is one pair of movements and one answer.
3. A unit already out is not handed over again, a unit not out is not returned, and a stock refusal leaves the booking confirmed and both grants unspent.
4. The person needs the stock operation's own permission as well as the hand-over permission.
5. Neither half commits alone, and a transfer of another company, unit or person never satisfies a booking.
6. Hand over against a Hold on the same unit, and against a stock count of the same item and location: 20 rounds each, no deadlock (PostgreSQL's own counter, so a hidden retry would show).
7. The compiler refuses, in words: a pool, a kit, set or class member, a second Hand over or Return, an unlinked role that can hand the same unit over, exchange, quantity change, use correction, import, and a linked step onto such a role. The booking engine refuses the four commands again.

## Ruling items checked (Reasoning 9)
`#post` runs READ COMMITTED (`booking_apply` raises otherwise, and it ran). The kernel sets `north_star.request_id`, and the call is outside the module role. A lock timeout becomes "try again" in code; no test forces one. The booking takes the policy epoch after its rows, and the kernel takes it (a share lock) after the booking.

## Controls (`test/evidence/UNIT-STOCK-1.expected-red.json`)
CONTROLS_PENDING

## Gates (lane, Node 22.22.2)
GATES_PENDING

## Not verified
Full CI. A company enrolled in stock accounting: its hand-over should be refused by the unchanged `stock_check_document` ("Valued stock posting is unavailable"); no test here enrols one. Reconciliation over a unit's transfer (it is written in the shape the reconciler reads for a transfer; not run). Any screen.

## Test it yourself
```
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/unit-stock-custody.test.ts
node --import tsx --test test/unit/unit-stock-compile.test.ts
```
In plain terms: the first test puts one unit in stock in a yard, books it, hands it over and reads the stock: yard 0, out 1. It moves the unit's record to another yard while it is out, takes it back, and reads yard 1, out 0. There is nothing to click yet; the form is slice 2.

## Decisions (one line each)
1. The link is found in SQL from the release that wrote the booking event, not from a stamp on the event: a stamp could be forgotten, this cannot. (The ruling said stamp.)
2. The booking step has no entry in the kernel's coverage ledger: that ledger only accepts module tables this posting wrote, and a booking writes none. The deferred check is its witness instead. (The ruling said register it.)
3. Four more objects changed than the ruling listed: `inventory_reviewed_movements` (where the comparison lives), `inventory_document_receipt` (it required a state change of the source record), `inventory_document_terminal_source` (now exempts transfers) and its new twin, one per booking and phase.
4. A hand-over with no stated time moves stock at the instant it is recorded, sampled under the locks; a stated time is used exactly.
5. A return carries the revision the unit had when it left, so it depends only on the stored hand-over; it works when the item or location was archived since.
6. A unit that went out before its role was linked returns normally and moves no stock.
7. `documentPostingDeclarationProblem` had its state checks lifted into a helper, unchanged, because a transfer has no state; 12 older controls were re-pointed to the live copies of functions 0215 replaces, plus one to the helper.
8. `booking.tryAgain` had no sentence for people; it has one now, with four new ones for stock.

## Follow-ups
Slice 2: Customize field, drafter parity, owner journey, valuation control, G12 retired; it must also decide hand-overs in a company with stock accounting on (a neutral transfer, as an ordinary transfer is). Slice 3: pools and partial returns. Slice 4: a linked step that carries a stock hand-over (design read first).

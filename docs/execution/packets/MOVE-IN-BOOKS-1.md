# MOVE-IN-BOOKS-1 — a transfer by hand in a company with stock in its books, and "Kept at" that can be put right

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51982220225
Branch `packet/MOVE-IN-BOOKS-1` from `packet/BATCH-274` 610cd3762; PROOF-3 merged at its accepted fed57069a (tests only), because its company and its row are needed. Critical: money and stock. Cures (10) of PROOF-3. Migration `0346_move_in_books.sql`, operation reader rung 240: both provisional.
Trades: hire yards, workshops and vans, shops with a back store. No trade word in the code. No question for the owner: no new role, permission, ledger role, account or tax rule.

## What a person sees
- **Transfer.** Inventory transaction, type transfer, Post: "This moves stock from one place to another. The value of stock in the books does not change.", with product, quantity, from and to. 3 pumps at 4,000.00: 0 and 3 becomes 1 and 2; the account stays 12,000.00. Undo is the transfer back.
- **Kept at.** On the pump's page: "Change Kept at", choose the place, read "From MAIN to YARD2. No stock moves: its stock has to be there already.", Confirm. The edit form leads there. It is in the history.
- **The order:** first the transfer, then the place. The other way round is refused and says so.

## What was wrong, and the cure
- The neutral entry for a transfer existed (`stock_finish_legacy`, 0104, 0164), but only for an operation that names a stock route. The built-in Post names none; older tests were green because their fixture adds one. The yes is now carried as for a count (`stock-transfer-books.ts`), and the function also takes that Post, for a transfer only.
- Value: one stock account for a company, one average for an item over all places. No place has an account of its own, so no value moves between accounts.
- The engine that changes one link existed (LINK-SET-LATER); nothing in Customize made its operation and no page offered it. `addBookingSlotTasks`, `linkStock`, gains one choice, `placeChanges`, for the one link that says where the record sits, also when that link is required (ADR-0052 amended). Without the choice a release keeps its bytes.
- **Found by the page test:** a design with any such operation made every page of that record type unreadable ("not connected to its data"). Cured in `surface-contract.ts`.

## Rules of the place (`unit_place_rests`, asked by the writer, whoever declared the operation)
Refused in words: held, booked or out; its own "out" place; no place; its stock still at the old place; none free at the new one; followed by number and without one. Pieces are counted against the units that stand there: not archived, not out. A lot is counted by lot, a serial by itself. An item that never moved in the company rests on nothing.
- Between the two presses a hand-over is refused (`unit_place_moved`), only where the choice is on. A piece that is only lost stops nothing.
- A return is not taken back once the unit is kept elsewhere.

## The design read (REVISE for (b), 9425e5a2e; (a) accepted): what changed
1. Hand-over between the presses: refused. 2. Units that are out, and lots: counted as asked. 3. Return taken back: refused. 4. The closed list: the path is on it with its reason, and Apply asks it. It reads the design after the new roles are written (a test of a swapped link found that). Q1: strict. Q2: two presses.
Filed there and done: followed by number is read from the item; the item is read again under the lock; bookings are asked for every unit; own out place; an empty old place asks only the new one; the booked refusal says both ways out; a release with a binding keeps its own rules; `stockTransfers` is in `STAFF_PARTS_OPENABLE`; the choice is on in `proof3-company.ts`.

## The code review (REVISE at e97b716d5, one point in (b); second read ACCEPT at c4f09d7fa)
**B1.** The piece of a unit that is out counted as a free one at the place where it is out. P-5 is kept in the van P-9 is out at; its piece moves to YARD2; its hand-over then took P-9's piece, and P-9 could not come back. `unit_place_counts` now counts a unit that is out at its out place (`booking_stock_held`; for a lot `booking_stock_numbers`). Red first, then green: that hand-over is refused; the honest change goes through and P-9 comes back; no unit is kept on the piece of another one that is out there; the same for a lot.

## Built-in goods receipt and shipment (asked in the note, not widened)
Scratch test on PostgreSQL, not kept: in a company with stock in its books, with the operations as shipped (no stock route), **both are refused** with `stockAccounting.approvalRequired`; the person reads only "PostgreSQL rejected inventory posting (P0001)". Nothing is posted. They carry value and need a clearing or cost of sales account: a packet of its own.

## Closed
`stockTransfers` (`staff open-kinds`), asked by the posting itself and by the preview. `placeChanges`: one row each in `staff_member_closed_part` and `staff_part_waits` (0325's texts whole).

## Decided, one line each
- A day the books are closed through refuses the transfer, as a count; a hand-over does not ask this, as before.
- The change stands on the record's page with its own yes, not inside the edit form's Save.
- The place is changed under the right to edit the record; the transfer under the right to Post.

## Known and left
- Loose pieces of the same item without numbers beside the units at the old place: 3 units and 2 loose, one moved, leaves 4, and the change stays refused. The refusal says to follow the item by number or move the piece back.
- A record sold, lost or written off that is not archived still counts as standing at its place. Where more units are written down than pieces exist, only the new place decides.
- With more places than one page of the picker holds, the page says it cannot list them, as every link picker does.
- The two at once (transfer and change) are tested in four rounds, not with a held lock.

## Filed
- The refusal of a hand-over speaks only of a moved piece; it should add "or archive the one that is gone".
- The closed list is asked when the choice is made, not again when a later change adds a booking rule on that link.
- Two roles that read the same place but another item or out link: only the first is asked.
- `unit_place_moved` reads the operation catalog twice for each hand-over in every company: keep the answer for the transaction.
- Not tested: a hand-over against a change of place at once; two units for one free piece at once; a person who may not edit; a transfer of a lot in the books.
- At the join: the review's list, above all LOST-UNIT-2 (a lost unit must not count at its yard) and BATCH-275 (the closed-part functions from their last text).

## Controls (`test/evidence/MOVE-IN-BOOKS-1.expected-red.json`), 14, each red for its declared reason and restored
`mib-transfer-closed`, `mib-transfer-closed-books`, `mib-place-stock-left`, `mib-place-stock-there`, `mib-place-out-counted`, `mib-place-out-piece` (B1), `mib-place-number`, `mib-place-booked`, `mib-hand-over-moved`, `mib-return-taken-back`, `mib-only-the-place`, `mib-older-program`, `mib-closed-list`, `mib-place-closed-for-staff`. The three that B1 touches ran on the last code (c4f09d7fa, 9cd9301c5).
Older controls: 17 now name 0327, where their function is stated again; `lsl-c5-required` and `du-stock-locked-late` follow their text. All 19 red and restored here; none is left for the orchestrator.

## Gates (PostgreSQL 16 in the sandbox; no product code changed after e306baa70)
- Types, eslint and prettier on touched files, `regen-shared --check`, boundaries, app and demo release: green.
- Node 22.22.2: unit part 5 1,411, walkthroughs 511, compiler 239 (1 skipped), integration 480 (2 skipped), agent 110. Node 22.24.0: unit parts 1 to 4 1,091, 1,300, 1,174, 1,649. In the full runs three files fell (`zone-data-entries` 3, needs the pinned Node; `handyman-discovery`, a 90 s limit, and `language-conformance-ledger`, out of memory, both under load); alone on 22.22.2 all three files are green (9, 58, 24) and are counted so.
- Architecture: 449 of 455. The six red are red on the base 610cd3762 too and are for the orchestrator (real Docker, a user who is not root): `dependency-boundaries` "matrix pre-lock guard sweeps a planted stale PostgreSQL container", "... does not touch a concurrent lane container", "matrix refuses to start when a recent planted container remains ..."; `repository-hygiene` "matrix lock and legacy-process waits ..."; `test-lock-observability` "the matrix refuses to run when it cannot record its lease", "the wrapper refuses when it cannot record its own lease".
- PostgreSQL, all files whole and green. On the last code (9cd9301c5): `proof3-cured` 4, `transfer-in-books` 7, `unit-stock-custody` 17, `hire-corrections` 7, `kept-at-change` 13, `linked-step` 14, `linked-step-move` 14, `linked-step-return` 7, `link-set-later` 17, `link-set-open-links` 6, `count-books` 16, `count-books-costs` 6, `inventory-stock-count` 16, `stock-books-receive` 23, `delivered-unit` 24, `stock-accounting-rails` 19, `count-books-units` 4, `role-choices` 12, `booked-number-key` 1, `returned-unit-stock` 3, `stock-tracking` 18, `booked-stock` 5, `item-stock` 1, `customer-link-days` 10, `inventory-documents` 10, `booked-number` 17, `proof3-long-run` 21, `migrations` 10. On e306baa70 to c4f09d7fa: `staff-finished-goods-closed` 1, `unit-link-later` 1, `unit-stock-books` 7, `unit-stock-costs` 10, `unit-stock-publish` 1, `unit-exchange-books` 1, `unit-exchange` 20, `billing-exchange` 1, `owner-clicks-unit-stock` 1, `hire-corrections-books` 1, `owner-clicks-unit-exchange` 1, `hire-corrections-linked` 1, `hire-corrections-edges` 7, `owner-clicks-hire-correct` 1, `hire-corrections-rollback` 1.
- `check:schema` and `migrations` are green with the sort order main's snapshot holds (C.UTF-8 here); with this sandbox's own en_US the six `attest_booking_approval` rows change places. Not run: the browser specs, the full PostgreSQL matrix.

## Test it yourself
1. As the installer: `staff open-kinds --ruling "my yes, today" stockTransfers`.
2. Customize, "Stock moved by ...": tick "Where it sits may be changed on a saved record", approve, go live (not in the real sign-in yet).
3. On a pump press Change Kept at: refused, its stock is still at the first yard.
4. Inventory transactions, New, transfer, 1 from the first yard to the second, Post. Stock by location shows 1 and 2, Inventory value the same as before.
5. Change Kept at again, Confirm. Book the pump and hand it over: it leaves the second yard.

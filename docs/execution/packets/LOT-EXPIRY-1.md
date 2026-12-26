# LOT-EXPIRY-1 — The day a lot is good to: asked when it arrives, the company's own rule, and what runs out soon

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51982220225
Branch `packet/LOT-EXPIRY-1` from `packet/BATCH-274` at `610cd3762`. Critical: stock, one migration (`0339_lot_expiry_arrival.sql`, 0327 in the lane). No new role, permission, ledger role, account, tax rule, change kind or reader rung. No question for the owner, no STOP.

## Start
- **Existed (SHOP-STOCK-1, 0306), reused:** the switch for one item of one company, off by default; the day of each lot; every form that offers lots shows the day, oldest first, undated next, expired last; the yes with a reason, one for one posting; a list by days. All of it stands behind the closed word `lotExpiry` (0277), and so does everything new.
- **Missing:** the day at arrival and from a file; the company's choice to refuse; its own number of days, places and value on the list; a reason for a correction; the day on a paper.

## What a person sees
1. **Use by, beside the yes.** Whoever confirms something that brings in a lot of such an item is asked for its last day, on the same page: goods receipt, stock count (opening stock too), adjustment, an owner's own receipt, "Put into stock" of a finished product. It may stay empty. A lot that has a day shows it and is not asked.
2. The day is stored before the goods are posted. A day that is none, or another one than the lot has by then, stops the posting in words; nothing has moved.
3. **From a file.** On the list, "Enter days from a spreadsheet": rows item, lot, day (2027-01-31), for lots on hand. All rows or none, each wrong one by its number. A date readable two ways is refused, never guessed.
4. **An expired lot:** the owner chooses for the company: a yes with a reason (as until now), or it does not go out at all. Then no yes can be given, and one given before opens nothing. Counts, scrap, moves and returns to the supplier ask nothing, as before.
5. **Runs out soon:** by place, within the days the owner set (30 until then), expired first, quantity, and for who may see costs the value: all of an item is its stock value to the cent, a part is that many at its average cost. While some units of an item have no known cost, or in two currencies, every lot of it says "Not known". If the values cannot be read, the list stands and says so. How many lots on hand have no day is said.
6. **A wrong day** is corrected with a reason of 3 to 300 characters; the old day, who and why stay in the history.
7. **A paper** made from an owner's template prints "L-17 (use by Jan 31, 2027)" on the record's own lines and on lines under linked records; French papers say it in French. A made paper keeps its bytes.

Sums of stock and books do not change: 10 of a lot at 3.25 is CAD 32.50 on the list; 2 finished at 20.00 post the same entry with and without a day. Two trades: sealants and oils in repair, paint and resin in making.

## Where
0339: table `stock_lot_rules`, `stock_lot_dates.reason`, `stock_lot_rule_of`, `stock_lot_rule`, `stock_lot_rule_set`; restated from 0306: `stock_lot_date_set`, `stock_lot_date_changes` (both with the reason, the old signatures dropped), `stock_expired_allow`, `stock_expired_take`. `lot-lines.ts` (new: which lines name a lot), `lot-expiry-screens.ts`, `daily-stock.ts`; the question on the Task page (`surface-composition.ts`) and on the page that confirms an owner's own document (`surface-runtime.ts`); `document-template-sources.ts`, `document-linked-sources.ts`.
Locks: the lock on one lot's day is taken alone, several in one order, in a transaction that posts nothing; the posting takes none. ADR-0094 point 9 is not touched.

## Review
- Round 1, REVISE at `24d2afe81`, one point. **B1, reproduced and cured:** a lot nobody knew the cost of was valued at the average of the item's other units (6 found beside 10 bought at 3.25 showed CAD 19.50). `unvalued_quantity` is read too. Red first: a unit row and a PostgreSQL row. Also done: a failed read of the values leaves the list standing.
- Round 2, **ACCEPT at `0c9877aba`**. After it, one small product change (`bcb6fcd8e`): "Edit inputs" lost an attribute it did not need, so that the tour's list knows the button; arrival, finish and clicks ran again.
- **Filed:** a day typed wrong for a lot that then did not come in is corrected once it is there; the values are read 100 items at a time, each time over the whole cost history; a refused file names a lot that has another day by the lot, and only the first wrong row; two people at one moment are tested one after the other; the French words have no test; a read of the values that really fails is tested by the page's words only.

## Controls (`test/evidence/LOT-EXPIRY-1.expected-red.json`)
7, each run red for its declared reason and restored in a worktree of its own: `le1-refused-lot-leaves`, `le1-yes-where-refused`, `le1-rule-by-a-colleague`, `le1-rule-of-another-company`, `le1-day-changed-in-silence`, `le1-receipt-past-a-refused-day`, `le1-finish-past-a-refused-day`. The rest (file, list, value, paper) is outside the five areas and has ordinary tests.
Six of SHOP-STOCK-1 follow their function into 0339: `ss1-yes-for-less`, `ss1-yes-of-a-colleague`, `ss1-yes-used-twice`, `ss1-date-without-the-right`, `ss1-yes-after-a-day`, `ss1-yes-for-the-old-date`. Each run red and restored again; none deleted.

## Gates (Node 22.22.2, sandbox PostgreSQL 16)
- PostgreSQL, this packet, 0 failed: `lot-expiry-arrival` 12, `-finish` 3, `-paper` 2; changed: `shop-stock-expiry`, `-ship`, `-pick`, `owner-clicks-shop-stock` (a found lot's day typed in the dialog, in a browser).
- PostgreSQL, 41 files (the packet's paper test and 40 neighbours), 0 failed: `shop-stock-pick`, `-pick-units`, `stock-tracking` and its `-trade`, `-take`, `-documents`, `-units`, `-many`, `stock-finish`, `-again`, `-people`, `count-books`, `-scrap`, `-units`, `opening-stock`, `inventory-posting`, `inventory-valuation`, `item-cost-hidden`, `take-quantity`, `line-stock`, `-hold`, `fulfillment`, `counter-sale`, `receiving-authorization`, `supplier-return`, `confirmation-grant-stock`, `-survive`, `document-templates`, `linked-paper`, `-signed`, `customer-statements`, `proof2-make-paper`, `proof2-repair-hours`, `batch-272-menu`, `migrations`, `application-grants`, `engine-grants-explicit`, `staff-open-kinds`, `standing-authority`, `tenant-isolation`. Most ran before the cure of B1, which touches only the list.
- Unit: every file run, in parts, and green. Two lists needed our entries (the table in `merge-points-at`, the buttons in `learn-tour`). `logistics-discovery` and `compile-perf-combined` ran out of their 90 s beside other work and pass alone.
- Compiler, integration, agent: 839 tests, 3 skipped, 0 failed (`performance-budget` alone on an idle machine, 7 of 7).
- Architecture on the last commit: 449 of 455. The 6 others fail the same on the base commit here: 3 "matrix pre-lock guard" and 1 "matrix lock" want a real Docker, 2 leases cannot be refused to root. For the orchestrator to run: `repository-hygiene`, `test-lock-observability` and `dependency-boundaries`.
- Types, production types, ESLint, Prettier, boundaries, `regen-shared --check`, schema check, `expected-red validate` (7,762): clean.

## Not verified
The full CI and hosted runners; the performance suite; the long owner-click journeys.

## Limits
- The assistant does not ask for a day when it posts an arrival; the lot then counts among those without one. The same for a receipt that a step of another record's move posts by itself.
- The day a customer reads is on papers only; a customer's link page prints the lot as before. A lot's day changed after a paper was made does not change or stop that paper.
- The supplied order, invoice and purchase papers print no lot, so nothing is added there.
- The tests were written after the code of points 1 to 7; the controls show that they can fail.

## Test it yourself
1. As the installer: `staff open-kinds --ruling "my yes, today" lotExpiry`.
2. Open an item followed by lot, "Expiry dates of its lots", turn it on. Receive 12 of it as `L-17 = 7` and `L-18 = 5`: type a day for the first before you confirm.
3. Menu, "Expiry dates of lots": see it by place. Set 90 days, and "does not go out at all".
4. Correct the day of L-17 to yesterday: without a reason it is refused. Ship it: refused.
5. Paste `your item; L-18; 2027-01-31` under "Enter days from a spreadsheet".

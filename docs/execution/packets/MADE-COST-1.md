# MADE-COST-1 — What a thing costs when you make it yourself, and when you keep it

Status: BUILT (parts 1 to 5; one duty waits for CASH-BASIS-1, see "Open")
CI tier: pull request
Branch `packet/MADE-COST-1` from `packet/BATCH-286` 3a11c645a, not merged again: its record still says STOP. Critical: money, stock, rights. Provisional numbers: migration 0402, operation readers 285 and 286, shards 848 to 852.
**RULE ZERO.** Which blocks make this? The finish of any record type, the pay rates of any clock, five entries of the button catalogue. Can a company build the same without us? Yes: it says in Customize which costs its type gathers, and puts the buttons where it wants them. No code names a type.

## SEVEN NEW DATABASE FUNCTIONS: the owner said YES on 28 December 2026, 21:15Z (note a9b617891), to these names, rights and reach
`north_star_runtime` may run six, each asks the person's rights again; PUBLIC nothing: `platform.cost_ways_read`, `cost_ways_apply` (right `stock_setup`), `cost_wait_review`, `cost_wait_apply` (what the finish of that type asks), `own_equipment_review`, `own_equipment_apply` (moving stock on that type, seeing stock cost, `assets_configure` to become, `assets_dispose` to go back). `north_star_module_runtime` may run one: `north_star_internal.own_equipment_stands`, a yes or no.
No new role, person's right, ledger role or tax rule. Four append-only tables without any grant: `cost_ways`, `cost_waits`, `cost_hours`, `own_equipment_moves`.

## Existing functions stated again (same names, arguments, grants)
- As the owner read them: the pay rates and the job's labour; `stock_finish_*` and `stock_books_reconcile`; `stock_books_reconcile_movements`; the four booking counts and `stock_units_gone`; `fixed_asset_entry_stands`, `fixed_asset_register`.
- **Two more than the list, both only refuse more:** `fixed_asset_withdrawable` (the check inside the withdrawal that was named: an asset made from stock is not withdrawn in the register) and `require_record_archivable` (a record is not archived or merged away while a cost of it waits). `ledger_mark_copied` has a wrapper that lets the entries of this packet copy the record's own marks.

## What a company gets
1. **"What goes into the cost"** in Customize: hours, so much an hour, a percentage, amounts of the record. On a record's page "How cost is gathered": company, day, account for each; none is chosen for it. Offered as recommended there, and when it switches the finish on in the books. No choice: everything as before.
2. **"Put the cost so far on its account"** and "Take waiting cost back": an unfinished job is an asset; a correction follows; what goods took is named, never booked. The finish says every cost in it and every cost left out.
3. **Pay rates for work**: up to three things of the hour or the record; the closest match wins. Only a rate that names no person goes into the books.
4. **"Becomes own equipment"** and "Back into stock", on every record that stands for a unit.
5. A credit note that writes off may name any cost account (papers without tax).

## The examples of the brief, to the cent
A 900.00, 450.00 each, waiting account 0.00. B 1,080.00, 540.00 each. C 105.00. D 450.00 to equipment, 390.00 back after 60.00 of wear, no profit. E: hours corrected, finish undone, bill after, three of five: each figure as in the design's table; drawn cases through `costing/wip.ts`, equal.

## Decisions, one line each
- A finish is refused while more waits than its lines may give; only a correction asks for the press (T1). A void and a give-back are two presses, in either order (T2).
- The last pieces may be finished at 0.00 when goods before them took everything.
- Back without wear on the same terms is the exact mirror and withdraws the asset; after wear, or after a later cost on the item, it is a receipt at cost less wear that closes the asset (T4).
- A record can become equipment again; one asset stands at a time (T5). `own_equipment_apply` runs in three steps under its one name (T6): locks, the row, the entry. No other name was needed.
- The design's extra lock on a record's cost was dropped: every bill, void, finish and press meets on the books row of the company.
- The stock document of company moves and of own equipment is made by one shared part, `stock-adjustment-press.ts`; company moves keep their behaviour.

## Test it yourself
1. Customize, a type with "Finished goods" and clocked time: allow pay rates for work, then "What goes into the cost": hours, "Overhead". On a job press "How cost is gathered": name Wages, Overhead charged, and "Being built" as the account it waits on.
2. Take parts for 653.00, clock 6.50 hours at 38.00, press "Put the cost so far on its account": 247.00 and the parts. Finish two: 900.00. Look at the journal: nothing waits.
3. Correct the hours after the finish and look again: it names what the goods carry too much, and books nothing.
4. Open the record of a finished unit, put "Becomes own equipment" on its page and press it: 45 months, 10.00 a month. Hand it over: no stock moves. Press "Back into stock" the same day: all is as before.

## Controls (`test/evidence/MADE-COST-1.expected-red.json`)
Twelve: company, a person's rate, rights, waiting cost, own equipment, write-off. The four for parts 3 and 5 were run with the repository's runner. The eight for parts 1, 2 and 4 were each run red and put back by hand, on a database that already stood at 0401; since then one of their tests has a new name and one a message of its own.
69 older controls name 0402, whose text it states again; five of them follow a changed line. Of these the three of LABOUR-COST-2 that moved were run with the runner; the other 66 were not run here.

## Gates (this sandbox: Node 22.22.2, PostgreSQL 16 without Docker)
- **New, on PostgreSQL, from an empty database:** `made-cost` 10, `made-cost-corrections` 13 (a fourteenth, two lines in one press, was added after and is green on a prepared database), `own-equipment` 11, `rate-asks` 7, `write-off-any-cost` 1.
- **Older PostgreSQL files beside it, all green:** company-moves 11, -step 11, -refused 12; stock-finish 3, -credit 1, -sources 5, -fleet 1, -refused 7, -people 6; batch-276-finish-rollback 3, batch-276-lost-beside 5; fixed-assets 24, -product 19; unit-exchange 20, unit-stock-books 7, unit-stock-custody 17, kind-count 6, booking-slot-ui-tasks 4; merge-records 15, merge-stock 12, merge-clocked-time 5; labour-cost 10, bill-price-finish 5, goods-marks-finished 4.
- Types of both projects, eslint and prettier on touched files, boundaries, app and demo release check, language coverage, `regen-shared --check`, `check-expected-red.sh`: clean. Compiler 21 of 21 files. 45 unit files about buttons, words, kinds and lists: green.
- `company-rule`: pins of what Customize and the assistant offer moved, compared line by line with the base: additions only. `write-off` and `fixed-asset-depreciation` were changed because their rule is wider now; both say what is still refused.
- **Not possible in this sandbox (no Docker):** `repository-hygiene` "matrix lock and legacy-process waits" and three "matrix" container tests of `dependency-boundaries`. `owner-clicks-finish` has a new sentence to read and was not run.

## Open
- **Cash basis:** CASH-BASIS-1 is not under this branch. When it is: the waiting accounts count as waiting in its `whole`, waiting and its undo are left out "when paid", own equipment stands apart from the profit, and A to E join its drawn test. Until then 247.00 of wages would count twice "when paid".
- Sales tax, where it would join: goods made for own use and the tax of their parts; tax not claimed back on a bill that names the record (`stockFinish.taxed`, still refused); tax in a write-off.
- Not asked: "used for so many" when a cost waits; a rate's field that changes on the record later is read as it is now. The register's list does not say that an asset came from stock; its journal entry does.
- Not seen in a real browser; read and pressed through the gateway a page uses. No CI has run.

# MADE-COST-1 — What a thing costs when you make it yourself, and when you keep it

Status: BUILT (parts 1 to 5; both reads of the code are cured, no third read is owed; one duty waits for CASH-BASIS-1, see "Open")
CI tier: pull request
Branch `packet/MADE-COST-1` from `packet/BATCH-286` 3a11c645a, not merged again: its record still says STOP. Critical: money, stock, rights. Provisional numbers: migration 0402, operation readers 285 and 286, shards 848 to 854. The accepted design: `MADE-COST-1-design.md`.
**The migration keeps 0402 here.** 0420 was asked for; the program refuses a stream with a gap (`migrations.ts:248`), and `scripts/renumber-migrations.mjs` gives the next free number, 0404 after 0402 of batch 286 and 0403 of the cash basis. Whoever joins runs it.
**RULE ZERO.** Which blocks make this? The finish of any record type, the pay rates of any clock, five entries of the button catalogue. Can a company build the same without us? Yes: it says in Customize which costs its type gathers, and puts the buttons where it wants them. No code names a type.

## SEVEN NEW DATABASE FUNCTIONS: the owner said YES on 28 December 2026, 21:15Z (note a9b617891), to these names, rights and reach
`north_star_runtime` may run six, each asks the person's rights again; PUBLIC nothing: `platform.cost_ways_read`, `cost_ways_apply` (right `stock_setup`), `cost_wait_review`, `cost_wait_apply` (what the finish of that type asks), `own_equipment_review`, `own_equipment_apply` (moving stock on that type, seeing stock cost, `assets_configure` to become, `assets_dispose` to go back). `north_star_module_runtime` may run one: `north_star_internal.own_equipment_stands`, a yes or no.
No new role, person's right, ledger role or tax rule. Four append-only tables without any grant: `cost_ways`, `cost_waits`, `cost_hours`, `own_equipment_moves`.

## Existing functions stated again (same names, arguments, grants)
- As the owner read them: the pay rates and the job's labour; `stock_finish_*` and `stock_books_reconcile`; `stock_books_reconcile_movements`; the four booking counts and `stock_units_gone`; `fixed_asset_entry_stands`, `fixed_asset_register`.
- **For the owner to hear: two older functions now allow slightly more. No new right, nobody new may press anything.**
  - `unit_place_rests`: the place of a unit that is own equipment may be changed without a piece of stock lying at the new place, by whoever may change that link today. Before, it was refused. While it is hired out or booked it is still refused.
  - `require_record_archivable`: a record whose asset was withdrawn may be merged into another. Before, an asset once entered stopped that for good. An asset that stands still stops it.
- **Two more than the list, which refuse more:** `fixed_asset_withdrawable` (the check inside the withdrawal that was named: an asset made from stock is not withdrawn in the register) and `require_record_archivable` (a record is not archived or merged away while a cost of it waits); since the read the second also lets a record be merged whose asset was withdrawn. `ledger_mark_copied` has a wrapper that lets the entries of this packet copy the record's own marks.

## The read of the code: REVISE at 2b49a8710, and its cures (each red first)
- **F1** an amount an hour in another currency than the record's cost is refused, in the press and in the finish; a job without hours is not stopped by it.
- **F2** what waits goes back by what waits alone: after a bill of 80.00 USD on a CAD job the 500.00 goes back, whole or a part, and the record can be archived. An amount below zero stops it no more either.
- **F3** own equipment changes its place without stock, and comes back where its record says. Exact opposite only while that is the place it left; pieces and units agree at both places, also for goods not followed by number. **One more function stated again for it, `unit_place_rests` (0346), one line more; same name, arguments and grant.**
- Taken along: 1 a merged item comes back as the one that stayed, an archived place and ten other refusals of the stock have words; 2 two corrections that cancel say the way out; 3 a part taken back says it is not of one bill; 4 a withdrawn asset lets its record be merged; 5 later costs in their own decimals; 6 a cost that left the design is told by its name and is not filled in again; 7 the company names its hours; 8 the tests and eight controls; 9 below; 10 the design is back.

## The second read of the code: REVISE at a116f0936 (B1), cured, no third read
- **B1** the press and the finish refuse for another currency only while the choice in force on the day of the press has it. Hours of a day with an older choice in the other currency are left out and named in the review before the yes: "“Overhead” leaves out 4.50 hours of 2026-06-10: an older amount in USD counts for that day." The same words stand on the record's page, also when the line was taken out altogether.
- The test that settles it, on PostgreSQL: 15.25 USD, 653.17 of parts, 4.50 hours five days ago: refused; CAD from today and 2 more hours: 683.67 waits, 683.67 in stock, 0.00 waits, the 4.50 hours named; undone, 683.67 waits again and goes back, 653.17 and 30.50.
- Two lists nobody had run knew nothing of this packet, red before this cure too: `role-shared-tables` (three tables whose rows hang on a company's own record) and `stock-difference-live-bodies` (two clauses that stand again beside own equipment). Both say so now; no program text changed for them.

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
- The last pieces may be finished at 0.00 when goods before them took everything. Back without wear on the same terms is the exact mirror and withdraws the asset; after wear, or after a later cost on the item, it is a receipt at cost less wear that closes the asset (T4).
- A record can become equipment again; one asset stands at a time (T5). `own_equipment_apply` runs in three steps under its one name (T6): locks, the row, the entry. No other name was needed.
- The design's extra lock on a record's cost was dropped: every bill, void, finish and press meets on the books row of the company.
- The stock document of company moves and of own equipment is made by one shared part, `stock-adjustment-press.ts`; company moves keep their behaviour.

## Test it yourself
1. Customize, a type with "Finished goods" and clocked time: allow pay rates for work, then "What goes into the cost": hours, "Overhead". On a job press "How cost is gathered": name Wages, Overhead charged, and "Being built" as the account it waits on.
2. Take parts for 653.00, clock 6.50 hours at 38.00, press "Put the cost so far on its account": 247.00 and the parts. Finish two: 900.00. Look at the journal: nothing waits.
3. Correct the hours after the finish and look again: it names what the goods carry too much, and books nothing.
4. Open the record of a finished unit, put "Becomes own equipment" on its page and press it: 45 months, 10.00 a month. Hand it over: no stock moves. Press "Back into stock" the same day: all is as before.

## Controls (`test/evidence/MADE-COST-1.expected-red.json`)
Twenty-one: `mc-older-hours-are-named` is new (B1), and `mc-overhead-in-another-currency` now names two reds; both run with the runner on the cured files. The others as before: company, a person's rate, rights, waiting cost, own equipment, write-off, and since the read T2, T3, T5, T6 and F1 to F3. The first twenty were run with the repository's runner at a116f0936, each its exact red. Two of the new eight were first declared with the wrong red; their declaration was put right and they were run again.
Older ones that follow a changed line: `merge-asset-in-the-books` and three of MOVE-IN-BOOKS-1 (`mib-place-stock-left`, `-there`, `-booked`), all four run with the runner too. The other 66 that name 0402 were not run here: GitHub, after the join.

## Gates (this sandbox: Node 22.22.2, PostgreSQL 16 without Docker)
- **New, on PostgreSQL, from an empty database:** `made-cost` 10, `made-cost-corrections` 14, `made-cost-beside` 9, `own-equipment` 11, `own-equipment-beside` 10, `rate-asks` 7, `write-off-any-cost` 1.
- **After the cures, run again:** all of these but `write-off-any-cost`; beside them `kept-at-change` 13, `merge-records` 15, `stock-finish` 3, `-refused` 7, `-fleet` 1.
- **Older PostgreSQL files beside it, green at 2b49a8710:** company-moves 11, -step 11, -refused 12; stock-finish 3, -credit 1, -sources 5, -fleet 1, -refused 7, -people 6; batch-276-finish-rollback 3, batch-276-lost-beside 5; fixed-assets 24, -product 19; unit-exchange 20, unit-stock-books 7, unit-stock-custody 17, kind-count 6, booking-slot-ui-tasks 4; merge-records 15, merge-stock 12, merge-clocked-time 5; labour-cost 10, bill-price-finish 5, goods-marks-finished 4; in a real browser owner-clicks-finish 1.
- After the cures: types of both projects, eslint and prettier on touched files, boundaries, app release check, language coverage, `regen-shared --check`, `check-expected-red.sh`: clean; twelve unit files about cost lines, kinds, buttons, words and stock forms, and seven architecture files: green but for the four below. Before them: demo release check, compiler 21 of 21 files, 45 unit files.
- `company-rule`: pins (after the cures two again, for the name of the hours) of what Customize and the assistant offer moved, compared line by line with the base: additions only; `staff-kind-fields`: the name of the hours is a name, and grants or posts nothing. `write-off` and `fixed-asset-depreciation` were changed because their rule is wider now; both say what is still refused.
- **After B1:** `made-cost` 10, `made-cost-corrections` 14, `made-cost-beside` 10, `stock-finish` 3, `-refused` 7, `-sources` 5; types of both projects, eslint, prettier, boundaries, app release check, `regen-shared --check`, `check-expected-red.sh`; the 39 unit files that read the schema, the migrations or the source or touch these costs, every compiler file, and the architecture files: green but for the lines below. The rest of the unit files were not run to the end, and language coverage was not asked again (it wants a whole matrix run).
- **Not possible in this sandbox (no Docker):** `repository-hygiene` "matrix lock and legacy-process waits" and three "matrix" container tests of `dependency-boundaries`. Beside them: `test-lock-observability` "cannot record its lease" (this user is root; the file did not end), and `preflight` and `record-claim-fidelity`, which did not end within nine minutes; none of the three reads a file of this packet's program.

## The join (after CASH-BASIS-1; from the read of the code)
- **CASH-BASIS-1** decides by reason, and `stock.%` would catch all five as goods. `stock.costWaits`, `stock.costWaitsBack`, and `stock.finished` or `stock.finishUndone` that take from a waiting account: left out "when paid", "costs moved into stock" when goods count when sold. `stock.ownUse`, `stock.ownUseMirror`, `stock.fromOwnUse`: equipment, outside the profit. The waiting account (Other current asset) counts as waiting in `whole`. A to E go into its drawn test.
- **Order (second read): TAX-IN-COST-1 and BILL-FIRST-1 before this one**, for this packet renames `ledger_mark_copied` and `stock_finish_plan` and builds on TAX's text of them. Its table, function by function: `reviews/MADE-COST-1-code-2.md` on `claude/review-MADE-COST-1-code-2`. Reader number 285 is taken twice (BILL-FIRST-1). Tests owed there: a job with unclaimed tax whose cost waits, and its undo; a bill first with unclaimed tax for goods a job took after its cost was put aside.
- **TAX-IN-COST-1**: `stockFinish.taxed` stands in `stock_finish_plan`, `cost_wait_plan` and `stock_finish_plan_of_parts` (0348's text, renamed): all three change together. `stock_finish_lines` needs no change: the entry on the job carries the tax already.
- **BILL-FIRST-1**: bills made in one press still pass `stock_finish_held_guard`; an earlier day is not before the last press (`beforePress`); a receipt dated back changes the average a piece left at.
- **All three** start from this packet's text of `stock_finish_lines`, `stock_finish_held_guard`, `stock_finish_plan`, `ledger_mark_copied` (a chain of renamed functions), `require_record_archivable`, `stock_books_reconcile` and its `_movements`; now also `unit_place_rests`.

## Open
- **Cash basis:** CASH-BASIS-1 is not under this branch. When it is: the waiting accounts count as waiting in its `whole`, waiting and its undo are left out "when paid", own equipment stands apart from the profit, and A to E join its drawn test. Until then 247.00 of wages would count twice "when paid".
- Sales tax, where it would join: goods made for own use and the tax of their parts; tax not claimed back on a bill that names the record (`stockFinish.taxed`, still refused); tax in a write-off.
- Not asked: "used for so many" when a cost waits; a rate's field that changes on the record later is read as it is now. The register's list does not say that an asset came from stock; its journal entry does.
- Filed from the second read: the item of own equipment changed by hand (not merged) comes back as the old item; while another currency stops the figures, the job's page does not say what waits ("Take waiting cost back" does); the refusal does not say where to change the amount an hour.
- A lost unit is refused by a stand-in for `booking_unit_lost`, which has its own tests; the two copies of a press at once are of one person.
- The five new buttons were read and pressed through the gateway a page uses, not in a real browser. No CI has run.

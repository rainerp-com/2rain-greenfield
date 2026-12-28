# MADE-COST-1 — What a thing costs when you make it yourself, and when you keep it

Status: DESIGN
CI tier: pull request
Branch `packet/MADE-COST-1` from `packet/BATCH-286` 3a11c645a. Critical: money, stock, rights. Migration 0402 here (the stream has to be without a gap), provisional.
**RULE ZERO, the test.** Which blocks make this? The finish of any record type, the pay rates of any clock, and entries of the button catalogue. Can a company build the same without us? Yes: it says in Customize which cost lines its type gathers and puts the buttons where it wants them. Proof: "Kiln loads", a type no code names.
Design ACCEPTED at 3ccebbb163 (`claude/review-MADE-COST-1-design-2`) after REVISE at 68206342b; "(R4)" and "(T1)" below: the answers to those points.

## SEVEN NEW DATABASE FUNCTIONS: the owner said YES on 28 December 2026, 21:15Z (note a9b617891), to these names, rights and reach
EXECUTE for `north_star_runtime`, PUBLIC nothing; each asks the person's rights again inside:
1. `platform.cost_ways_read`: tells which cost lines a company uses, their accounts and from which day. For who may set it up or press that type's finish.
2. `platform.cost_ways_apply`: writes a new dated version of that choice; nothing that is booked changes. Right: `stock_setup`.
3. `platform.cost_wait_review`: tells what would move to or from the waiting account for one record, up to a day; it only reads.
4. `platform.cost_wait_apply`: books exactly that, once. Both 3 and 4 ask what that type's finish asks (`stock_finish_may`), which holds the right to see stock cost.
5. `platform.own_equipment_review`: tells what a unit's change between stock and own equipment would book; it only reads.
6. `platform.own_equipment_apply`: books exactly that. Both ask the right to move stock on that type, the right to see stock cost, and `assets_configure` to become, `assets_dispose` to go back.
EXECUTE for `north_star_module_runtime`:
7. `north_star_internal.own_equipment_stands`: tells yes or no, whether a unit of this company is own equipment now.
No new role, person's right, ledger role or tax rule. New append-only tables without any grant: `cost_ways`, `cost_waits`, `cost_hours`, `own_equipment_moves`.

## Existing functions that are stated again (same names, arguments and grants)
- `labour_rate_apply`, `labour_rates_for_record`: a rate may name work and leave the person out.
- `labour_cost_for_record`: a rate by the closest match; hours that wait or are in goods are left out and named, in hours.
- `stock_finish_review`, `stock_finish_standing`: they now tell hours, overhead and the like in what goods cost, to the same people.
- `stock_finish_lines`, `_held`, `_plan`, `_book`, `_unbook`, `_held_guard`, `stock_books_reconcile`: count what waits and what each line gave; nobody is told more.
- `stock_books_reconcile_movements`: knows a piece that became equipment and one that came back.
- `booking_stock_paired`, `booking_stock_booked`, `unit_place_counts`, `booking_kind_unstocked`, `stock_units_gone`: leave out a unit that is own equipment now (T3).
- `fixed_asset_entry_stands`, `fixed_asset_register`: admit the one reason `stock.ownUse`; the register's list tells that an asset came from stock.
- `ledger_apply_fixed_asset_register` (its withdrawal): refuses an asset made from stock and names the way back.
- `ledger_cash_lines`, `ledger_cash_steps` (CASH-BASIS-1, once it is here): an answer for each new reason.

## What is reused
The finish (0288, 0348, 0376), pay rates (0220), the asset register (0191, 0206, 0344), `ledger_write_entry`, the stock kernel, own claims and outcomes as 0384 does, the button catalogue. `costing/wip.ts` is not in the product: the figures must come from the journal under the database's locks, and it knows no accounts or marks. It is the independent model of the tests, `close` included: drawn cases through both, to the cent.

## 1. Cost lines, and where a cost waits
- A type's finish names its cost lines: **parts and bills** (as now), **hours**, **so much an hour**, **a percentage** of other lines, **a money field of the record** (typed, a formula, or the company's own sandbox code, which so only proposes: the yes to the finish shows it). A percentage of a percentage is refused when it is designed; a field below zero when it is read.
- A company says for each line, from a day on: used or not; the account it leaves (wages; overhead charged); whether it waits, and on which account of the kind Other current asset. Each is chosen by a person and shown under the company's own name for it; "Being built" is only our example.
- Hours of a day before that day are never gathered. No choice: everything is as today, byte for byte.
- Who switches stock on in the books and has a type with a finish is offered the standard way as the recommended one, accounts empty. Who runs already sees the same offer; nothing changes until it says yes. The offer says: book wages with the shop's mark if you want results for each shop.

## 2. The entries
| | Debit | Credit |
|---|---|---|
| A, hours wait | Being built 247.00 | Wages 247.00 |
| A, the finish of 2 | Stock 900.00 | Being built 247.00; cost of sales and expense 653.00, with the job |
| B, 12 hours at 15.00 wait too | Being built 427.00 | Wages 247.00; Overhead charged 180.00 |
| B, the finish of 2 | Stock 1,080.00 (540.00 each) | Being built 427.00; cost of sales and expense 653.00 |
| C, one job, nothing waits | Stock 105.00 | Wages 105.00 (2.00 h at 40.00, 1.00 h at 25.00) |
| D, to own equipment | Equipment 450.00 | Stock 450.00 |
| D, wear, by the register as today | Depreciation 60.00 | Accumulated 60.00 |
| D, back into stock | Stock 390.00; Accumulated 60.00 | Equipment 450.00 |
- Reasons: `stock.costWaits` and `stock.costWaitsBack`; `stock.finished` as today.
- The credit on Wages or Overhead carries the marks of the record (shop, department), never the job: the wage was booked without one (R9). `cost_waits` keeps company, record, line, account it left, its kind, marks, waiting account, currency, amount, day, entry.
- **One figure for each line** (R4): what it comes to up to the day, less what waits, less what goods took of it. What goods took is kept for each line and account of origin, wherever they took it from; `stock_finish_sources` gets the line, and marks may be empty. So guard, plan, page and reconcile read the same rows.
- The finish takes what waits first, then what does not wait yet, straight from its account. A line gives at most what it comes to less what goods took, never below 0.00. **If more waits than that, the finish is refused** (T1): give it back first. So only a correction asks for the press.

## 3. Waiting, day by day
- "Put the cost so far on (the account)", on a record or ticked rows. **It asks a day** (R3), offered as the last day of the month before while that month is open, else today. Only entries and hours dated up to it count, by the finish too. A day before the newest waiting or finish of that record is refused.
- A second press books only the difference; none, nothing. A cost after the day is named: "120.00 of 2 June is not in this figure" (T7); a type without cost lines keeps today's refusal.
- **What waits may always go back** (R1), whole or in part, to the accounts it left, never more than waits. Each case:

| | What happens |
|---|---|
| a) 100.00 waits, 3 of 5 finished took 60.00, the plan is lowered to 3 | nothing is left to finish: the press offers to give 40.00 back to where it came from |
| b) 100.00 of hours, all 5 finished, hours corrected to 80.00 | 0.00 given back; the page names 20.00 that the goods carry too much |
| b2) the same, 3 of 5 finished (60.00), hours now 50.00 | 40.00 given back, 10.00 named; the last 2 are finished at 0.00 |
| c) 200.00 right and 40.00 wrong wait, 3 of 5 took 144.00, the wrong bill is voided | two presses in either order (T2): the void stands alone, the next press gives 40.00 back; 56.00 waits, cost of sales 0.00. The guard compares the line with what goods TOOK, not with what waits |
| d) a bill of 30.00 after the last piece | never added: it stays in cost and is named; "Add cost to stock" takes it |
| the void of a bill of 653.00 that waited and went into goods | refused, as today: `stockFinish.costInStock` |
- Changed accounts: what waits goes back to the account it left.
- "Used for so many" is not asked here: it waits whole. A hand journal on the waiting account is in no record: the company page names the difference between account and records.

## 4. Cost rates by any field of the hour
- Beside person, day and rate a line may name up to three things: a choice the clock asked at its end, else a choice or link of the record. The person may be empty.
- **The closest match:** all it names must fit; most named wins; then the one that names the person; then the later day; then the last written. None: counted as missing, never zero. Older lines name a person only, so today's figures stay.
- The two rights by name and their gate are unchanged.

## 5. Who may work out what a person costs
- An amount in the books is seen by whoever reads journals, stock value or the finish. **Only a rate that names no person is booked.** It names one when the person is filled in, or when a link in it leads to the clock's worker type or to any type a sign-in is linked to; decided by the link's target when the line is written, and kept with it (R5).
- Such a rate stays in the job's figure, behind its right. Hours only it fits: "2.00 hours have no cost rate of work. Add one, or leave hours out": no amount, and not that a personal rate exists.
- Said openly when a rate of work is set up: "Welding" done by one person tells what that person costs. That is the company's choice.
- **The job's figure** (R2): "Labour (not posted)" and the margin leave out hours that wait or are in goods, and name them: "6.00 hours are in finished goods". `cost_hours` keeps which hours a press counted and what part of them goods took: 3 of 5 finished leave two fifths in the figure.

## 6. Own equipment, and back
- `becomeEquipment` and `backToStock`, entries of the catalogue, on every type whose record stands for a unit in stock, found by its design.
- **To equipment.** Asks: day ready, months, value at the end; description and number come from the unit. One issue of the kernel at what the books hold for a piece (the moving average, as every issue), reason `stock.ownUse`, with a claim and outcome of its own as 0384. In the same transaction the register takes line 1 of that entry. `fixed_asset_entry_stands` admits this reason only when `own_equipment_moves` names the entry (R7).
- Both ways back first ask for the wear up to the month before, as a disposal does (T4): ready 1 May, back 10 August without it is refused; with three months of 10.00 it is 420.00.
- **Back, no wear due or none above 0.00:** the exact mirror, `stock.ownUseMirror`, linked as a return of that issue; the asset is withdrawn. The finish that made the piece can then still be undone (R11).
- **Back after wear:** a receipt at cost less wear, `stock.fromOwnUse`, one entry of three lines. The asset's row closes: disposed on that day by that entry, proceeds 0.00, gain 0.00. The review says "It comes back at 390.00; each of the 2 will then stand at 420.00".
- Withdrawing such an asset in the register is refused and names this way back (R12). Selling it as equipment stays possible and ends the standing.
- A record may become equipment again: the register's "one asset for a record" becomes one that stands at a time, a partial index (T5).
- Function 6 is called twice under its one name (T6): before the kernel's movement (locks, plan read again), and after it (the entry, the register's row).
- Function 7 is the one answer (R6): the hand-over moves no stock, the shelf holds nothing for it, the lists do not count it. Refused while the piece is out or held for a sale. A coming booking stays and then needs no stock.
- **Paid basis** (R10): waiting, its undo and a finish from the waiting account are left out "when paid", "Costs moved into stock" "when sold or used". A piece that becomes equipment leaves the goods that day as "equipment", outside the profit; back is the opposite.

## 7. A write-off to any cost account
The credit note that writes off names Other expense only. It may name Expense too, chosen by the company. A customer's credit on a cost account is a write-off, whatever kind, so every guard of BOOKS-GAPS-1 stays. Papers without tax only.

## Rounding
Each cost line is exact until its end, then rounded once, half up, to the currency. Each line and account is shared by itself, `round(held x now / still to finish)`; the last piece takes the rest. 3 of 5 with 100.00: 60.00, then 40.00. Thirds: 33.33, 33.34, 33.33.

## Undo and a closed month
- Finish undone: the exact mirror; what came from the waiting account waits there again. One line of several in one press: its own lines, found by the line's name, not by an empty mark.
- Nothing is dated into a closed month. An hour of one that was not booked is taken by the next press, on its day.

## Locks, in order (R13)
The unit's booking resource (equipment only, as the hand-over takes it); the record `FOR SHARE`; a new lock on the record's cost; stock keys; the item; the asset row; the stock period; the books row; accounts ascending. **The plan is read again after the books row**, which every bill, void and finish takes, and compared with what the person read.

## Every refusal in words (accounts and lines by the company's own names)
- "The cost of this record changed since you looked. Look again, then confirm."
- "No account is named for Overhead in this company. Name it under How cost is gathered."
- "2.00 hours have no cost rate of work. Add one, or leave hours out."
- "Somebody is still clocked in on this record. Clock out first, or go on without those hours."
- "40.00 more waits there than this record cost. Give it back first."
- "Nothing new to put on Being built." / "Nothing waits there to give back." / "Only 96.00 waits there."
- "This record was put there or finished on 2 June. Name that day or a later one."
- "The books are closed through 2031-05-31. Name a later day." / "The money field Rent is below zero."
- "The cost of this record stands in more than one currency (CAD, USD)."
- "This piece is out. Take it back first." / "This piece is held for a sale." / "This is own equipment already." / "This is not own equipment."
- "This piece stands at 0.00 in the books." / "This item has movements that are not in the books yet."
- "The value at the end must be less than what it cost." / "Post its wear up to May first."
- "This asset came out of stock. Press Back into stock on the unit." / "You need the right to ...", each named.
Said, not refused: "No overhead is in this figure." "Hours are not in this figure." "1.50 hours have a rate in USD and are left out." "3.00 hours belong to another company and are left out."

## Sales tax: not here, listed where it would join
Tax on goods made for own use, and tax claimed back on their parts (both at `becomeEquipment`); tax not claimed back on a bill that names the record (`stockFinish.taxed`, still refused); tax in a write-off.

## Order of building, and where it stands
- Part 3 (chapters 4 and 5, but what is booked) and part 5 (chapter 7): built, gates below. Now 1, 2 and 4.
- Tests by name: 1a, 1b, 1b2, 1c and its two orders, 1d; "wait, finish all, void" refused; "wait, two lines in one press, undo one" reconciles; T1 c and b2 finished directly; T3 one own and one new cart by kind; T4 the same month, August without wear, 420.00; T5 twice there and back.

## Built so far: gates (this sandbox, Node 22.22.2, PostgreSQL 16, no real docker)
- PostgreSQL: `rate-asks` 7 (new), `write-off-any-cost` 1 (new), `labour-cost` 10, `time-rules-cures` 5, `task-journal-labour` 1, `books-gaps-write-off` 8: 0 failed.
- Types (both projects), eslint, prettier, `regen-shared`, schema picture (only this packet's lines) clean.
- Changed tests: `write-off` said a write-off on Expense, alone or beside Other expense, is refused; the brief allows both, so those two moved to a test of their own, and prepaid costs, a fixed asset and Expense beside income are refused in their place. `company-rule-pins`: two digests; the texts compared with the base, additions only. `staff-kind-fields`: `by` and `forWork` post, move and grant nothing.
- LABOUR-COST-2's controls on restated functions now name 0402.

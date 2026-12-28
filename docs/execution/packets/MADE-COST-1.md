# MADE-COST-1 — What a thing costs when you make it yourself, and when you keep it

Status: DESIGN
CI tier: pull request
Branch `packet/MADE-COST-1` from `packet/BATCH-286` 3a11c645a. Critical: money, stock, rights. Migration 0420, provisional.
**RULE ZERO, the test.** Which blocks make this? The finish of any record type, the pay rates of any clock, and entries of the button catalogue. Can a company build the same without us? Yes: it says in Customize which cost lines its type gathers and puts the buttons where it wants them. Proof: "Kiln loads", a type no code names.

## NEW DATABASE FUNCTIONS THAT NEED THE OWNER'S YES (nothing of them is built before it)
EXECUTE for `north_star_runtime`, PUBLIC nothing; each asks the person's rights again inside:
1. `platform.cost_ways_read`: tells which cost lines a company uses, their accounts and from which day.
2. `platform.cost_ways_apply`: writes a new dated version of that choice; it changes nothing that is booked.
3. `platform.cost_wait_review`: tells what would move to the account "Being built" for one record; it only reads.
4. `platform.cost_wait_apply`: books exactly that, once, or takes the last such entry back.
5. `platform.own_equipment_review`: tells what a unit's change between stock and own equipment would book; it only reads.
6. `platform.own_equipment_apply`: books exactly that, beside the stock kernel's own movement.
EXECUTE for `north_star_module_runtime`:
7. `north_star_internal.own_equipment_stands`: tells yes or no, whether a unit is own equipment now, so that handing it over moves no stock.
No new role, person's right, ledger role or tax rule. Three new append-only tables without any grant: `cost_ways`, `cost_waits`, `own_equipment_moves`. Part 3 needs no new function: it states again three that exist, with the same signatures.

## What stands today and is reused
`stock_finish_plan` and its parts (0288, 0348, 0376), `labour_rate_lines` (0220), the asset register (0191, 0206, 0344), `ledger_write_entry`, the stock kernel, the button catalogue. Hours are in no entry; a cost waits in cost of sales or expense.
`costing/wip.ts` is not used in the product: the figures must be worked out under the database's locks, from the journal, and it knows neither accounts nor marks. It becomes the independent model of the tests: the same drawn cases through both, to the cent.

## 1. Cost lines, and where a cost waits
- A type's finish names its cost lines (`gathers.lines`, by the change that makes a finish today, widened): **parts and bills** (as now), **hours**, **so much an hour**, **a percentage** of other lines, **a money field of the record** (filled by hand, a formula or the company's own sandbox code, which so only proposes; the yes to the finish shows it).
- A company says for each line, from a day on (`cost_ways`): used or not; the account it leaves (hours: the wage account; overhead: the account it is charged against); whether it waits on an account of its own, and which. Every account is chosen by a person. "Being built" is an account of the kind Other current asset that the company opens.
- Right: `stock_setup`, which sets the company's stock accounts today.
- Hours of a day before that day are never gathered. No row: everything is as today, byte for byte.
- A company that switches stock on in the books and has a type with a finish is offered the standard way, marked as recommended, with every account empty. Who runs already sees the same offer and nothing changes until it says yes.

## 2. The entries, line by line
Asset lines never carry the job (the journal does not allow it); `cost_waits` keeps what waits for each record, line and account, and the finish reads it there.
| | Debit | Credit |
|---|---|---|
| A, before the finish: hours wait | Being built 247.00 | Wages 247.00 |
| A, the finish of 2 | Stock 900.00 | Being built 247.00; cost of sales and expense 653.00, with the job |
| B, 12 hours at 15.00 wait too | Being built 427.00 | Wages 247.00; Overhead charged 180.00 |
| B, the finish of 2 | Stock 1,080.00 (540.00 each) | Being built 427.00; cost of sales and expense 653.00 |
| C, one job, no waiting account | Stock 105.00 | Wages 105.00 (2.00 h at 40.00 and 1.00 h at 25.00) |
| D, to own equipment | Equipment 450.00 | Stock 450.00 |
| D, wear, as the register does today | Depreciation 60.00 | Accumulated 60.00 |
| D, back into stock | Stock 390.00; Accumulated 60.00 | Equipment 450.00 |
- **Hours not yet waiting at the finish** are taken by the finish itself, straight from the wage account. So the button for waiting is needed only at a month's end, and is never a condition.
- **Month's end:** "Put the cost so far on Being built", on a record or on ticked rows. A line that waits moves whole: parts and bills leave cost of sales with the job's name, so an unfinished job stands as an asset and its result shows no cost.
- **The amount is always a difference:** what the line comes to now, less what is waiting and what goods took. So a second press books nothing, and hours corrected from 6.00 to 5.00 give back one hour's cost by the next press or the finish.
- The hours' credit on Wages carries no job, because the wage was booked without one: the job's result never shows a minus.

## 3. Cost rates by any field of the hour
- A rate line gets, beside person, day and rate, any of: a choice the clock asked at its end, a choice or link of the record it ran on. The person may be left empty. Stored as `matches` on `labour_rate_lines`.
- **The closest match:** all it names must fit; most fields named wins; equal: the one that names the person; then the later day; then the one written last. No line fits: counted as missing and said, never zero.
- Older lines name a person and no field, so every figure of today stays.
- Same two rights by name ("See ... pay rates", "Add ... pay rates"), same gate.

## Who may work out what a person costs (please read this one closely)
An amount that is in the books is seen by whoever reads journals, stock value or the finish; a job done by one person then tells that person's rate. No gate on the finish can take that back. So:
- **Only a rate that names no person goes into the books.** A line for "Welding" or for all work is a cost rate of work. A person's own rate stays where it is today: in the job's figure, behind its right.
- Hours that only a person's rate fits are not booked. The finish says "2.00 hours have no cost rate of work. Add one, or leave hours out", never an amount and never that a personal rate exists.
- This narrows "with none it is the person's rate" to the job's figure. The other way, a company's choice to book personal rates too, would show them to journal readers; it is not built unless the owner asks for it.

## 4. Own equipment, and back
- Two entries of the catalogue, `becomeEquipment` and `backToStock`, each the other's undo, on every type whose record stands for a unit in stock (`documentStock` transfer), found by its design and no name.
- First asks: day ready for use, months, what it is worth at the end; the three accounts start as the company set them. It takes one piece out at what the books hold for it and registers it in the same transaction. No profit, nothing through cost of sales.
- Back: at cost less wear. Wear up to the month before must be posted, as a disposal asks today. Then sold like any other.
- What the books hold for a piece: the item's moving average, as for every issue. In D both carts cost 450.00. Carts at 400.00 and 500.00 leave at 450.00: a cost for each number is a method the books do not have; listed.
- A unit that is own equipment is no stock, so handing it over moves none (function 7). One that is out is refused until it is back.
- The register allows one asset for a record for good; it becomes one that stands at a time (partial index).
- Rights: move stock on that type, plus the register's own `assets_configure` to become and `assets_dispose` to go back.

## 5. A write-off to any cost account
The credit note that writes off names one kind of account today, Other expense. It may name Expense too, chosen by the company. A customer's credit on a cost account is a write-off, whatever kind of cost, so every guard of BOOKS-GAPS-1 stays (journal right, no tax). Papers without tax only, as now.

## Rounding
Each cost line is exact until its end, then rounded once, half up, to the currency; a person or an hour is never rounded alone. Each account is shared by itself, `round(held x now / still to finish)`; the last piece takes the rest. 3 of 5 with 100.00: 60.00, then 40.00. Thirds of 100.00: 33.33, 33.34, 33.33.

## Undo, a late bill, a closed month
- Finish undone: the exact mirror. What came from Being built waits there again, what came from Wages is there again.
- Waiting undone: the exact mirror, the newest first, and only while no goods took of it.
- A bill after a part was finished goes to the pieces still to finish. After the last piece it stays in cost, as today, is named on the page, and "Add cost to stock" takes it. Hours after the last piece stay on Wages and are named.
- The void of a bill whose cost waits is refused with the way out: take the waiting back, void, press again.
- Closed month: nothing is dated into it. An hour of a closed month that was not booked is taken in the first open one, on the day of the press.
- A type that lost its finish, or a line taken off: what waits stays and can still be taken back.

## Locks, in order
The record (`FOR SHARE`, as the finish today); a lock for company and record's cost, new, so waiting and finish never cross; the item; for equipment the asset row; the stock period; the books row; accounts ascending. Then the plan is read again and compared with what the person read. Time is not locked: an hour ended meanwhile is in the next difference.

## Every refusal in words
- "The cost of this record changed since you looked. Look again, then confirm."
- "No account is named for Overhead in this company. Name it under How cost is gathered."
- "2.00 hours have no cost rate of work. Add one, or leave hours out."
- "Somebody is still clocked in on this record. Clock out first, or finish without those hours." (the person chooses)
- "Nothing new to put on Being built." / "This cost already went into finished goods. Take those out of stock again first."
- "The cost of this record stands in more than one currency (CAD, USD)."
- "This piece is out. Take it back first." / "This is own equipment already." / "This is not own equipment."
- "What it is worth at the end must be less than what it cost." / "Post its wear up to May first."
- "The books are closed through 2031-05-31. Name a later day." / "You need two rights for this: ..." (each named)
Said, not refused: "No overhead is in this figure." and "Hours are not in this figure."

## Sales tax: not here, listed where it would join
Tax on goods made for the own use (at `becomeEquipment`); tax claimed back on parts that become equipment (there too); tax that is not claimed back on a bill that names the record (`stockFinish.taxed`, still refused); tax in a write-off.

## Order of building
3 (no grant, now); then, after the owner's yes, 1 and 2, 4; 5 (no grant).

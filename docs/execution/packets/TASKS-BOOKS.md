# TASKS-BOOKS — the ten shared tasks of the forty, one company, one database, from blank

Status: BUILDING
CI tier: pending full
Branch `packet/TASKS-BOOKS` from `packet/BATCH-277` 3d865036a. Tests and records only: no product file.

## Questions for the owner (no test waits for them)
1. **May a role add customers and suppliers?** A person's role is held in one company; customers, items and places belong to all companies, so today only the owner adds them (tasks 4, 8, 13).
2. **May a role press the Tasks of the company page** (book the months that are due, prepare the bank)? The rights can be ticked, and the page stays closed to a role of one company.

## Result
| Task | Result | In one sentence | Closed parts used |
|---|---|---|---|
| 1 Open the books | PASS WITH ANOTHER SET-UP | 60,000.00 even, back to nothing, posted again; a posted journal has no Reverse, so its undo is the same journal the other way round; the chart brings 1200 itself; 6200 is of the kind other costs (F2) | none |
| 2 Install buying, stock and selling | PASS WITH ANOTHER SET-UP | All live, every item 0 on hand, no entry; the six steps go live here in one approval (one by one by clicking: `starter-install`) | none |
| 3 Give people their work | PASS | Four people with passkeys and roles at once, clicked; the invoice and its list are refused to Ilse, names are read; role away: next page refused; given again (F7) | none |
| 4 Bring in the old customer list | MISSING | No page takes a file and no form makes one; the import that exists saves none of the 12 while rows 7 and 11 are wrong, and has no undo; typed, the ten work (F1) | none |
| 8 Pay the rent and a year of insurance | PASS WITH ANOTHER SET-UP | 850.00 and 120.00 cost, 1,320.00 prepaid, bank 2,290.00 less, all undone and done again; Nora books the month, on its last day, because Priya cannot (F3) | `spreadCosts` of a bill's posting |
| 30 A bill that is higher than the order | PASS WITH ANOTHER SET-UP | 80.00 received, 83.00 billed, 3.00 more to the goods: filters 83.00, no price difference; void: 80.00 again; Nora writes the arrival, Priya cannot (F4) | `billPrice` |
| 36 Count the store | PASS | One kit lost, 23.10 on 5200, booked on day 30; reversed; counted again; Omar counts, only Nora posts | `stockDifferences` |
| 38 Budget against what happened | MISSING | Every account and the result are right (3,140.80 against 4,000.00: 859.20 worse); no line for a group of accounts (F5) | `declareBudget` |
| 39 Bank the money and match the statement | PASS | 1,043.00 and 1,230.00 banked, undeposited 0.00, ten lines matched, fee 14.50, 30,398.10 on both sides; reopened, fee back, completed again | none |
| 40 Close the month | WRONG, words only | 600.00, 5,188.00, 3,140.80 and 63,298.80 on both sides, who owes what equals the books, closed, reopened, closed; the page does not name the closed month and cannot close on its last day (F6) | none |

# ORDERED-PARTS-1 — "Ordered cost" tells the truth when an order is billed in parts

Status: BUILDING
CI tier: pending full
Branch `packet/ORDERED-PARTS-1` from `packet/BATCH-274` 610cd3762. All names and amounts are invented. No question for the owner so far. No new right, role, ledger role, account, tax rule or migration.

## What exists and is reused
- `orderedCosts` (SMALL-GAPS-271): the owner names the link, the amount and the stages of an order at which it counts. `billsOfOrdered` finds the supplier bills whose lines name the ordered line and the record; `recordOrderedRead` reads all of it with the person's own queries; `orderedWords` writes the panel. Nothing is posted or stored.
- Who else reads the figure: nobody. The margin, the linked figures and the planned cost read the posted cost only; the assistant reads no ordered figure and only drafts the change (its guidance is corrected). To be proved again at the end.

## What is new
1. **What is still to come of one ordered line** (`stillOrdered`, one pure function). (a) By quantity, when the ordered line and every standing bill or credit line for it carry a quantity in the same unit: the quantity not billed yet, at the ordered price (ordered amount × open ÷ ordered, half to even, on cents). (b) Otherwise the ordered amount less what is billed, never below zero. One ordered line uses one of the two, never a mix.
2. **The owner names the quantities.** No design says today which number of an ordered line and of a bill line is its quantity, and it is not guessed (rule J). "Ordered cost" gets four optional choices: quantity and unit of the ordered line, quantity and unit of the bill and credit lines. Not chosen: rule (b).
3. **A supplier's credit** whose line names the bill line (a link the owner adds) and the same record gives its quantity or amount back to "billed". A credit line for the record that names no bill line changes nothing, and the page counts it in words.
4. **The page says how it ends**: what is left of an order counts until the order leaves the stages the owner ticked; only a person knows that nothing more comes.

| Step | Posted | Ordered | Together |
|---|---|---|---|
| 10 at 12.00 ordered; 5 billed at 13.00 | 65.00 | 60.00 | 125.00 |
| all 10 billed at 13.00 | 130.00 | 0.00 | 130.00 |
| no quantities: 120.00 ordered, bill 60.00 | 60.00 | 60.00 | 120.00 |
| second bill 75.00 | 135.00 | 0.00 | 135.00 ("15.00 more") |
| one bill of 110.00 for 120.00, until the order is closed | 110.00 | 10.00 | 120.00 |

## Doors and functions that change
`ordered-cost.ts` (schema, binder, `stillOrdered`), `record-ordered-read.ts`, `record-ordered.ts`, `declare-ordered-cost.ts` (form, assistant, approver's sentence). A reader number for the surface: an older reader would show the old figure or refuse the new keys. The kind stays closed in the real sign-in as a whole, so its new choices are closed too.

## As today
A void bill bills nothing. A bill in another currency is said, not compared. A bill line for another record leaves the order as it is. Rights: every list the figure is made of, now with the credits; one missing, no figure.

# CREDIT-FREES-1 — a whole credit gives back what it credits

Status: BUILDING
CI tier: pending full
Branch `packet/CREDIT-FREES-1` from `2d55460ef` (packet/BATCH-274). PROOF-2 row HIRE S38. Money: Critical (one migration).

## What exists and is reused
- What is billed stands in one place: `platform.open_item_supplied_lines`. A Void sets `released_at` on the invoice's lines, and every button, the rent and time engines, "Ready to bill", shares, slips and prepared bills then find the work unbilled. **A credit that is "billed again" sets the same mark**, on the lines it credits in full. No engine changes.
- The question, its table "What would be due to be billed again", and the two answers "Bill it again" / "Do not bill it again" are those of Void (MONEY-ASKS-1).
- What limits a credit (0241, 0262, 0297), its entry, its tax, the use on the invoice and refunds stay as they are: nothing here writes to the books.

## What is new
1. **Issue of a credit that names invoice lines** asks, when at least one line made by a button is credited in full with it (all issued credits of that line together, this one included). The answer and the exact lines are in what the person confirms. A line credited in part frees nothing, and the review says so.
2. A credit whose answer is "Bill it again" frees exactly those lines, once, in the same transaction.
3. **Void of a credit** that made a line whole takes the line back as billed. Refused, naming the bill, when that work was billed again since, on a draft too.
4. The page of the credit says that its lines are billed again, who said so and when.
5. "Ready to bill" holds such a record and says "credited", not "voided".

## Doors and functions that change
| Where | Change |
|---|---|
| Migration 0327 (provisional) | table `open_item_freed_lines` (append-only, forced row security, no grant); functions: what a credit makes whole, free, take back, read; the forward guard of supplied lines lets a line come back only through "take back"; a guard against clocked time billed beside a line taken back |
| `open-item-capability-executor.ts` | review and Issue of a credit; Void of a credit |
| `semantic-operation-gateway.ts` | the review carries the answer |
| `surface-runtime.ts`, `component-registry.ts`, `void-asks.ts` | the question before the review; the panel |
| `billing-page-facts.ts` | true words for "Ready to bill" |

A step of another press, an automation and the assistant are not asked: the lines stay billed, as today, and the review says where a person can choose.

## Not asked
A credit line made by the buttons for time not used and corrected time (they already say what is due again), goods that all came back (nothing is out that could be billed), and a credit that names no line: it frees nothing, as today.

## Questions
None. No role, permission, ledger role, account or tax rule is needed.

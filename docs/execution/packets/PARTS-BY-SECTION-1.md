# PARTS-BY-SECTION-1: one work order for several sections, each part's cost under its own section

Status: BUILDING
CI tier: pending full
Branch `packet/PARTS-BY-SECTION-1` from `packet/BATCH-274` 2d55460ef. Critical: cost figures, one migration (0327, provisional), reads and one kept log; no posting function is stated again. "Section" is only an example: the company names its own record type (a section of a job, a machine of a repair, a place of a hire). No new role, permission, ledger role, account or tax rule.

## What exists and is reused
- The link of a line to another record (`addLink`); hours by section already work so (MAKE 12: tasks name a section, the section adds them up).
- The take, its return, a correction and a later cost, each kept by movement: `inventory_movement_facts`, `inventory_cost_components`, `stock_cost_additions`; slip line -> record line (`lineStock.slip.hostLine`).
- "Add to ..." on a record type whose lines take stock (`declareLineStock`, as PART-FOR-JOB-1 and MADE-PLAN-1 added keys to the same binding). No new kind of change.
- One margin (`marginWords`), who may see costs (`stock_cost_right`), the page of a record that collects costs.

## What is new
1. **One key on the lines that take stock, `costFor`**: the link of the line that says which section its parts are for, and by which links "of the same job" is known (the section names the record itself, or both name one record above). Without the key nothing changes, to the byte.
2. **At every save of a line**, whichever door: a section of another job is refused in words; an empty one is filled where exactly one is possible.
3. **The cost of each section** is worked out from the movements of its lines: taken, put back, corrected, scrapped, later cost. What names no section stands in a row of its own, so the rows always add up to what the books hold on the work order.
4. **A move of a line** to another section is kept in a log with its day and amount. The cost moves once, that day; months before keep their figures. Nothing is posted, for both sections stand on one work order and one account: the books of a closed month cannot change.
5. **The section's own page**: its parts, and a margin of its own that holds them. **The work order's page**: its parts by section.

## Doors and functions that change
| Door | Change |
|---|---|
| Line saved (form, import, assistant, step, copied, calculated) | `line-stock-out.ts` / `holdSavedLine`'s place in the interpreter: check, fill, log |
| Take, put back, correction, count, scrap | none: read by movement |
| Later cost and its undo | none stated again; a trigger keeps the part of each movement beside `stock_cost_shares` |
| Page of the section and of the work order | `ledger-cost-object-read.ts`, `record-invoiced.ts`, `component-registry.ts` |
| Customize | `record-additions.ts`, `apply/line-stock.ts`, words of the approver, reader 240 (provisional) |

## Decisions
- **Not a mark of the books (SHOP-RESULT-1A, -2).** At most three kinds of mark exist for all companies of the app together, and a mark moved later is not built. SHOP-RESULT-2 restates the stock writers at this moment and is not on this base; this packet touches none of them, so the two do not collide.
- A section's cost is shown only to who may see what items cost.

## Questions
None for the owner so far.

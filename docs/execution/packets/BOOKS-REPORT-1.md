# BOOKS-REPORT-1 — Reports on the books and on stock, from the one report block

Status: BUILDING
CI tier: pending full
Branch `packet/BOOKS-REPORT-1` from `packet/BATCH-281` 8ff7509bbb. Critical by content: money and stock are read; nothing writes to either. No new role, permission, ledger role, account or tax rule.
**RULE ZERO, the test.** Which blocks make this? The report block (`addReportRevision`), widened to read what an engine lists. Can a company build the same in Customize without us? Yes: each of the three pages below is one saved report made with the form every company has.

## Exists and is reused
- The report block: member `addReportRevision` (`customization/src/report-revision.ts:28`), its page (`apps/web/src/surface-runtime.ts:2918`), right to run and to download (`runtime/src/semantic-query-gateway.ts:1146`), audited CSV, digest and pages (`runtime/src/declared-report.ts`), form, assistant and approver's words.
- The right to the books: `platform.ledger_report_access` (0106:28), unchanged; each new read asks it first. Cash accounts and what stands against them: `ledger_cash_flow_page` (0310:253) is the figure to reproduce.
- The right to stock: `mayReadMovements`, `moduleRead` (`stock-numbers-read.ts`); days of lots `stock_lot_dates_of` (0306:112); cost only through the item value list (`lot-expiry-screens.ts`, `itemValues`); what is needed of stock `pick-sheet-read.ts`.

## The contract
`packet/SMART-LIST-1` owns 'contract(ENGINE-SOURCES)' and was not pushed when this was written. Until its commit can be merged, the block reads the shape below. When it lands its names win; ours are then renamed, not kept beside it.
- A **source**: an ID, a name, its columns (day, text, choice, amount with its currency, quantity with its unit), what one row is, and a `read` that asks the engine's own right for one company and answers rows, "too many" or "not yours".
- A source of movements may name **where it stood** (a second source with a level at a day) and its **bundle** (the entry, the document) whose rows belong together.
- An engine registers sources; the block knows none by name. The block never sees SQL; the engine never sees a report.

| Source | One row | Stood at |
|---|---|---|
| Posted lines | a line of an entry: day, entry, account, kind, group, journal, came from, customer or supplier, job, currency, debit, credit, net | Balances of accounts |
| Balances of accounts | an account and currency at a day | - |
| Stock movements | day, item, place, lot or number, in, out, net, what for, cost | Stock there now |
| Stock there now | item, place, lot or number, last good day, free, held, value | - |
| Stock needed (for the pick list) | item, place, day, for which record, needed, there, short | - |

## The block, for every source
1. **Which rows**: conditions on columns (is one of, is empty, within N days from today; the reader may change N).
2. **Rows**: up to 4 columns to group by, or **named lines** in the company's order. A line has conditions, or is the sum of other lines. The first line that fits takes the row. What fits none stands under its own name, always shown when it is not zero.
3. **Sorted by what stands against it**: for a source with a bundle, a movement of the chosen rows is sorted by the other rows of its bundle. When those stand on both sides and fit more than one line, nobody can say which part was for what: it goes under "Not sorted", listed by its number.
4. **Opening, movement, closing**: the closing is read from the other source, never worked out from the movement. If they do not tie, the page says so in words as an alert.
5. **Two periods** side by side: the period before, or the same one a year earlier.
6. One company in a run. Each currency and each unit apart. More rows than the limit is a refusal in words. CSV with the present right; the page prints.

## Doors that change
`schemas.ts` (a fifth body of the report union and its member version), `declared-report.ts`, `normalize.ts`, compiler `declared-reports.ts` and `projections.ts` (one reader rung), `report-revision.ts`, `render.ts` (approver), `ai-draft*.ts` (assistant), `semantic-query-gateway.ts` (`authorizeReportBody`, run), `module-runtime-interpreter.ts` (run, CSV), `surface-runtime.ts` (report page), `customize-screen.ts` (form), `upgrade-replay.ts`, `release-repository.ts`. New: the catalogue, the reader (pure, whole units), one file of sources per engine, one migration with functions that only read. New sources stay closed in the real sign-in (`staff_member_closed_part`).

## Slices
(1) reader with the figures, pure. (2) Posted lines and balances, with rights and the company apart. (3) Member, compiler, run, page, CSV, form, assistant, approver. (4) Cash flow statement from the block; the hand-made page, its part and its read deleted. (5) Stock sources; Expiry dates list. (6) Stock needed; Pick list. Each deletes its hand-made page in the same commit, its tests moved.

## Figures, by hand
Cash: opening 1,000.00; customers 300.00 in; suppliers 175.00 and rent 100.00 out; 400.00 between two own accounts. Movement 25.00, closing 1,025.00. Rent 100.00 paid with 80.00 and a loan of 20.00 in one entry: "Not sorted", by its number, -80.00. A shop: 12 filters in at 58.80, 5 out: 7 there, 34.30. A lot that ends in 10 days is on the list of 14 days, not on that of 7.

## Where others meet
SMART-LIST-1: the contract. INTERCO-REPORT-1 waits for the block for "All companies together": a run reads one company, so that page needs several companies in one run and is not built here. SCREENS-UPGRADE-1 changes lists and row buttons, not the report's reader; a report's table should take its list styles at the join.

## Questions
None that stops the work.

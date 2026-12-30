# COUNT-SPEED-1: posting a long stock document holds its parts for seconds, not half a minute

Status: DESIGN
CI tier: pull request
Branch `packet/COUNT-SPEED-1` from `packet/BATCH-290` b14c63d0c. Critical: stock, money. **Grants: none. No new right, page, action, setting or refusal.**
**RULE ZERO.** Nothing a person sees. The general posting (`#post`) and the general stock functions, for every type that moves stock, also a company's own; no type is named.

## Measured (this sandbox, PostgreSQL 16, `pg_stat_statements` with nested statements, `auto_explain`)
| | before | now, program only |
|---|---|---|
| Count, 2,000 lines, outside the books | 18.0 s | 4.0 s (300 lines: 0.7 s) |
| Adjustment, 2,000 lines, outside the books | 14.7 s | 3.3 s |
| Count, 400 lines, **in the books** | not measured | 7.5 s, so 2,000 would be more than 35 s |

1. **Fourteen statements for each line**, each about 1 ms to send, plan and run: 14 s of the 18.
2. **Two of them read a whole table for each line**: "was this posted before" went through every movement of the company (no index by source), the balance through every balance. That grows with the company, not with the document.
3. **In the books** 5.6 of the 7.5 s are the check of each movement at the end (`stock_movement_complete`): it unpacks the whole design of the release (1 MB) up to three times a movement, for four column names. And `stock_finish_difference` / `_legacy` copy the whole reviewed document once a line: that part grows with the square of the lines.
4. What is left outside the books: one INSERT of the movements, 2.3 s, of which 1.2 s is the row trigger that keeps the balance and 0.6 s the one that reserves the effect.

## The cure
- **A. The program (built, pushed).** One statement for all lines for each question and each write (`posting-rows.ts`, `reserved-stock.ts`). Every check stays in the program, in its old order, with its old words; the same rows are locked, reservations by record ascending over all stocks instead of stock by stock. Receipts, shipments and documents have loops of their own; they follow.
- **B. Migration 0435, in the books.** The four column names are written once a posting by the database itself, beside the row that says the posting is under way (`inventory_legacy_posts`, `stock_accounting_obligations`: no login can write either), and the check of each movement reads them there. Not a setting of the session: a login could write one. The check stays one per movement, deferred, with the same excuses. The finishing functions take the lines out of the document once.
- **C. For the reader to say.** Outside the books 3 seconds needs the two row triggers of the movement table to work once a statement (on the table and on each partition, so no door is left open): about 1.4 s less, 2.5 s in all. It changes what the materializer installs and the body of `nsm_posted_stock_balance_v1`, so a new version of it and a re-baseline. Without a yes I leave it out, and the count stays at about 3.7 s.

## Proof
The same documents posted the old way and the new way from the same rows, every row of every table compared (ids that are drawn by lot by their place): counts, adjustments, transfers, receipts, shipments, slips and returns; with lots, holds, refusals; in and outside the books.

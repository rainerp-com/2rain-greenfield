# COUNT-SPEED-1: posting a long stock document holds its parts for seconds, not half a minute

Status: STOP (paused by the owner's order of 30 December 2026; built, not proved whole)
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

## Paused, for whoever takes over
- **Done and pushed.** A for counts, adjustments, transfers, receipts, shipments and documents. B in `0416_count_speed.sql` (the loader refuses a gap, so not 0435), also for `stock_finish_company_move`. C left out. The design read's musts 1 to 3 are in the code. Schema snapshot, shard list, guarantee note follow.
- **Stock held, old and new, same sandbox, one run each, most lines without a difference** (first stock key to end of commit). Count outside the books: 300 lines 2.4 to 0.7 s, 1,000 9.3 to 2.0, 2,000 19.1 to 4.2. Count in the books: 300 7.4 to 0.8, 1,000 21.3 to 2.6, 2,000 44.0 to 5.0. Receipt in the books: 1,000 20.5 to 4.6, 2,000 50.4 to 12.7. One line: not slower. The aim of 3 s is not reached at 2,000. The 4.0 s and 3.7 s above were an early run and a forecast.
- **Tested.** `count-books` 16 on an early state. `count-speed`: all green but one part; its counts of statements are red on the old code. Old against new, same ids and nearly the same clock, every business, stock and money row: no difference in `fulfillment`, `inventory-stock-count` (18), `stock-books-receive` (23); in `stock-tracking-trade` only a sign-in handle drawn at random. Audit trail compared without its ids and times.
- **Written, not tested.** The last text of the part "nobody states the columns" (its first text was red by a fault in the test's own SQL). The four new controls and the 25 older ones pointed at their new lines: they name live text, none was run red. Types were last checked before `freeAt` became one function and never with `count-speed`.
- **Red, not from the code:** other pairs failed or were cut off by the seeded clock of my comparison. `inventory-posting` was cut off at its time limit, on the old code.
- **Open, seen in the measurements:** a valued slip (400 lines: 7.8 to 6.3 s) still reads its whole cost plan for each movement (`inventory_cost_matches`); `ledger_entry_balanced` adds up the entry once for each of its lines, so the long receipt grows faster than its lines. Slip review and the page before a count's yes read rights line by line, without holding stock.
- **Point 2** was there already: `copy-day.ts`, tested on made-up types in `bill-first-chain`, control `b290-counted-since`. Nothing built.
- **Next step.** Types, then `count-speed` whole; run the 29 controls red; compare old and new over the other stock files (company moves, merges, lots, holds, part returns, `inventory-posting`); the architecture and unit files that touch this; the record in its final form; then CODE FINAL.

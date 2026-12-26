Verdict: ACCEPT
6974a2b84903efa880467648436e208662e19cad

Read only: git texts, no run. The lane's own commits were separated from the merged BATCH-272 (`--first-parent --no-merges 2d55460ef..`). Compared with packet/BATCH-274 at 3fbac7a9d. No gate was seen green by me; the record's Gates section still says TODO.

## Blocking points
None.

## The seven questions
1. **Last text used: yes.** The live definitions in `db/schema.snapshot.json` of BATCH-274 and of this head differ in exactly eight functions, one new function and one index. For all eight, "the text before" kept in `test/helpers/stock-speed-before.ts` equals the BATCH-274 definition letter for letter, and the text of 0327 equals this head's snapshot. Nothing from 0311 to 0326 is undone; `stock_read_held` (0311) is not restated. 0327 to 0329 on BATCH-275 restate none of the eight.
2. **Same answers and rights: yes.** Of the eight, only the body changed: owner, SECURITY DEFINER, search_path, volatility and grants are equal in both snapshots. By function:
   - `inventory_stock_plan` (0327:9): same joins and filters; the `documentStock` test moved outside OFFSET 0.
   - `inventory_press_route`, `inventory_valued_route` (0327:34, 51): only the source of the operations changed; the active pointer, the conditions on costing, version and effect, and the reads are the same.
   - `inventory_return_basis` (0327:72): same; the v7 part return and the second-return refusal stand.
   - `stock_ship_relief` (0327:199): each old join condition stands in one lateral read, `xmin`, `recorded_at` and the exact negative of the cents included. `count(DISTINCT)` and `min(currency)` see the same rows; `stockAccounting.deliveredCost` is unchanged.
   - `ledger_mark_copied` (0327:288): the same chain; company and tenant come from `back` where they came from the previous table, which was joined on equality. The LEFT JOIN to releases stays, so a held issue that was released later still finds its entry.
   - `arrivalsFor` (line-stock-hold.ts): same company and not-archived filters, an empty link still gives no row, and it took no lock before either. The caller sorts, so row order does not matter. BATCH-274 changed other parts of this file, not this statement.
   - Locks: FOR SHARE on the company, then the shared cutover key, then the checks, as before. No lock was added, dropped or moved.
3. **Only the stock actions: nothing left out.** The new function returns the whole `documentStock.operations` list, the same path the old text took, for the release handed to it. Tenant, environment and release are the same arguments, so go-live, rollback and a second company choose as before. A design without that list still gives no route.
4. **Cost put together once: same value.** `proof.frozen` has the fields, the order by currency "C", the minor delta as text and the empty list of `inventory_frozen_cost`. `proof.agrees` is `inventory_cost_matches` clause by clause; "no components" as NULL equals the old NOT EXISTS, since one row or more never aggregates to NULL. It is now worked out for old-style rows too, where it was not asked before; that cannot fail, because `book_plan` was read as JSON when it was written, and the CASE ignores it there. Returns, corrections, held, partly known costs, custody moves and merges keep their own branch. Serials, lots and dimensions are not part of this value, before or now.
5. **The three excuses: no new excuse.** Each is a NOT EXISTS without side effects, joined by AND, and the three texts are unchanged. A movement is refused when all three fail, in any order. I found no input where one of them raises an error that the old order would have avoided.
6. **New function and index: safe.** `inventory_stock_operations` is not SECURITY DEFINER, is revoked from PUBLIC, and the snapshot shows its owner as the only one who may execute it; its three callers run as that owner. The index is not unique, so existing rows cannot make the migration fail; it blocks writes to the confirmations table while it is built. No data is changed. The lookups in the lateral reads each have a key that fits, so they do not turn slow in a large company.
7. **Tests: cover the main paths.** Old against live inside real presses, with rows, refusals, facts, costs, outcomes, journal lines with marks, and the set of locks: receive, ship, put back in part, send back, count, scrap, move, direct delivery with and without books, serials, a lot, cases; then 32 random sets of rights. The moved controls were checked: every `original` that names 0327 stands there exactly once.

## Filed (no round needed)
- 0327 is taken on BATCH-275 by `0327_result_report.sql` (0328 and 0329 too). When it is renumbered, compare the eight texts with the then last ones again, and change the file name in the nine evidence files.
- The comparison never reaches `stockAccounting.deliveredCost`, and no test names that refusal; the text of the check is the same, so this is an older gap.
- Not compared old against new: a custody move of a machine, a merge of two items, a rollback between issue and return. By text they are equal; UNIT-STOCK-1 has controls on the custody branch.
- The locks are compared as a set, not in their order; the order was read from the text here.
- `inventory_book_history_movements` now repeats the words of `inventory_frozen_cost` and `inventory_cost_matches`; whoever changes one must change both. A line at those two in the kernel map would help.
- Record: "Fifteen?", Gates "TODO" and the old BATCH-272 SHA (35006ded9) in the status line are to be filled in before the join.
- Honest and accepted: taking back stays at 2.2 to 2.5 s, above the aim of 2 s; ten lines delivered straight still have one statement of about 325 ms.

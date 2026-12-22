Verdict: ACCEPT
8b7b4fb27a91730fd9d0586c1f444675d0e18371

Independent review, first round, slices 1 and 2, base packet/BATCH-252. By reading only; no test was run.

## Blocking defects
None. No silent defect of medium or higher severity found. What is still wrong for a part return cannot be reached until something publishes documentStock/v7; those points are conditions for the join and for slice 3 (below).

## What was checked
- More back than out: PASS. The trigger `stock_return_within_issue` runs on every inserted row with effect 'return', whatever the version or writer. It locks the issued movement, then sums in a fresh snapshot, refuses any isolation level but read committed, and also refuses another item, place, unit, cost object or slip line. v3 after a part refuses; v7 after a v3 refuses.
- Cents: PASS. Each part = round half up (cost x returned so far / issued) less the cents already back. 10 cents over 3: 3, 4, 3. The last part always closes to the exact cost. The TypeScript and SQL formulas agree and the database recomputes the whole component. Zero cost gives no journal. An entry dated before a later cost entry is refused, so book order is save order.
- Journal: PASS. Accounts, roles and cost object come from the original entry's lines, not today's settings. Company, period and books-closed go through the usual writer; books closed holds the part with its own cents frozen. A part of a still-held slip is refused.
- Retry: PASS. The digest covers the return's own lines, not "what is left", so a retry after a later return still answers the same.
- Archived job: refused by the ledger (cost member not valid).
- Posted return lines: frozen (add, change, archive, restore all refused).
- Hard rule: PASS. Customize still writes only documentStock/v3 (customization/src/apply/line-stock.ts:1018, 1048). No app or customization file names v7; only a test helper does.

## Database functions (migration 0227)
All: search_path pg_catalog,pg_temp; owned by the migration owner. "Args" = tenant passed in by its caller.
| Function | New/replaced | Runs as | Tenant | Who may execute |
|---|---|---|---|---|
| stock_returned | new | invoker | args | owner only |
| stock_part_minor | new | invoker, pure | none needed | owner only |
| stock_rational_part | new | invoker, pure | none needed | owner only |
| stock_return_within_issue() | new, trigger | definer | from the new row | owner only |
| inventory_part_return_matches | new | invoker | from the grant | owner only |
| stock_books_return_part | new | invoker | trusted_tenant_id() | owner only |
| inventory_return_basis | replaces 0100 | definer | trusted tenant + read check | module runtime, as before |
| inventory_reviewed_movements | replaces 0221 | invoker | from the grant | unchanged |
| stock_book_document | replaces 0224 | invoker | from the grant | unchanged |
| stock_release_hold | replaces 0169 | definer | trusted tenant + writer check | unchanged |
| stock_books_reconcile | replaces 0169 | definer | trusted tenant | unchanged |
| stock_require_receipt_returnable | replaces 0165 | invoker | args | unchanged |
| ledger_record_pl | replaces 0215 | definer | trusted tenant + ledger read check | unchanged |
The seven replaced bodies were compared with their latest earlier body: every earlier rule is kept. None of BATCH-253, STOCK-BOOKS-CARRY-2, OWNER-PURCHASE-2, BILL-TAKEN-1 or TAKE-QUANTITY-1 replaces any of the seven.

## Readers (own search)
Count the quantity: the seven above that read returns, inventory_book_history, inventory_value_costs, stock_ship_relief, stock_movement_complete, the value replay, planning demand (figureStockTotalSql), the order line's shipped figure, Take, the hold and re-hold, job profit and parts not included, list and query authorisation, published stock access, reservation source, BILL-TAKEN-1's stock_line_out.
Still whole or not at all (all need v7 to be published first):
1. Owed / put back / taken figures from TAKE-QUANTITY-1, already in BATCH-253: line-stock-position-read.ts:375-411 and 457, and line-stock.ts (`lineStockFigures`, about 1753 in the trial merge). A slip with any Returned return counts as wholly back. 7 taken, 2 put back: the page says 7 put back and 7 to take again; right is 2 and 2. NOT a text conflict, so git merges it silently.
2. The put-back button (line-stock-draft.ts, draftPutBack): needs v3, whole slip only, then "already been put back". Slice 3.
3. customization/src/published-posting-requirements.ts:255 knows only v3 as a valued return; a v7 return shows as a malformed binding in the accounts set-up. Not in the packet record.
4. customization/src/render.ts, approver sentence "Returning a slip puts back its full quantity." Untrue for v7.
5. Going back from a v7 design to a v3 one after a part return: the readers then take that return as whole, so demand and Take are too high. Not in the record. Slice 3 or 4 must refuse the change or keep the reading.
6. An owner-built total over slip lines counts what was taken, whatever came back. Already so today.

## Non-blocking notes
- The trigger re-adds quantity only, not cents. Cents in a race depend on the item-and-place locks every kernel writer takes; stock_books_reconcile would show a difference.
- Books closed and job archived together: the part is held and cannot be released until the job is restored. Refused in words, nothing is lost.
- Control `return-part-old-cost` is genuine but kills an older whole-return unit test; the part case is only asserted in PostgreSQL.

## Controls
All 14 new controls read as genuine. The moved controls (now aimed at 0227) keep their meaning; the one replaced expectation (unique index to `inventory.returnExceedsIssue`) tests the same harm.

## Join with packet/BATCH-253 (6c350416c)
- Migration number: 0227 (billing_charges_page) and 0228 (time_entry_notes) are taken. Use the next free number, 0229 or later, agreed with STOCK-BOOKS-CARRY-2 and BILL-TAKEN-1. It must stay after 0224, 0221 and 0215, whose functions it replaces. Rename it in 50 evidence entries over 13 files, in tests and docs, and regenerate db/schema.snapshot.json.
- Reader number clash, silent: STOCK_PART_RETURN_OPERATION_READER = 144 here and RUNNING_CHARGE_SURFACE_READER = 144 in BATCH-253, in different files, so no text conflict. Give this packet the next free number.
- Fix reader 1 above at the join, with a test of 7 taken and 2 back; or record it as a hard condition before v7.
- Test shards 196 to 199 are taken in BATCH-253 (to 200). Move the four new files to 201 and up, in ci.yml and package.json too.
- Text conflicts: ci.yml, package.json, scripts/run-matrix.sh, expected-red-live-target.test.ts (recount CLASSIFIED: 1567 here, 1564 there), reachability-producers.ts.
- Merge cleanly but re-read: line-stock.ts, line-stock-draft.ts, reader-rungs.ts, surface-list.ts, inventory-posting-service.ts, module-runtime-interpreter.ts, semantic-query-gateway.ts.
- STOCK-BOOKS-CARRY-2: conflicts in inventory-posting-service.ts, customization-service.ts, plain-refusals.ts, posting-kernel-guarantees.md and stock evidence files; its migration numbers move too. It compares the whole action block, so v3 to v7 switches stock accounting off until the accounts are confirmed again. That is safe, and slice 3 must tell the owner.
- OWNER-PURCHASE-2: no kernel overlap; screen, matrix and package.json conflicts. Its 0219_inventory_value_costs is an OLDER copy: keep BATCH-252's 0225.
- BILL-TAKEN-1: same for its 0223_inventory_value_costs: drop it, keep 0225. Its stock_line_out adds movements by slip line and is right for parts, because a part keeps the slip line's id. Test a part return after a bill: a credit must be due for the part only.
- TAKE-QUANTITY-1: already in BATCH-253; overlap is reader 1 and Take. The merged Take uses the part-aware position, which is right.

## Not verified
No test, control or CI run; speed with very many returns of one slip; row-security behaviour of the trigger's lock in a live database; a closed stock period for a return (same path as an issue, not traced); any screen.

Verdict: REVISE
a17fc4750203c2f46e20c8523c2ace3a9fb6bced

Independent code review of COST-HOME-1, slices 1 to 3, against 610cd3762 (packet/BATCH-274). By reading only (git show, grep, diff, merge-tree); no test was run and no gate result was read. One blocking point, with a small cure. Everything else holds or is filed.

## Blocking

**B1. After an arrival type is rolled back, a company with stock in its books cannot send goods back to a supplier, or take them in again. Nobody can, the owner included.**

- Where: `db/migrations/0327_cost_home.sql:59-69` makes `inventory_valued_route` answer NULL for everybody while `stock_cost_source_gone` is true. The kernel's booking of a send back or take back still asks that function: `db/migrations/0250_document_send_back.sql:230` (body now named `stock_book_document_v8`, renamed at `0288_stock_finish.sql:552`, called at `:560`). ROLE-CHOICES-1 moved the take and the put back to `inventory_press_route` (`0301_role_choices.sql:373,423`), but not this branch.
- Scenario: a company without the built-in receipts, bills and orders, stock in the books. Arrival type A brings 10 at 8.00, a later type B brings 10 at 12.00: 200.00 for 20. Customize, "Roll back the latest change", takes B out. Somebody sends 1 of A back.
- What happens: the review opens and says the cost is recorded but not shown (`stock_cost_unseen`, `inventory_press_history` and `stock_check_document` all allow it). The confirmation then raises `stockAccounting.valuedRefused`: "This company has enrolled in stock accounting. Valued stock posting is unavailable." (`inventory-posting-service.ts:13863`).
- Expected: 8.00 leaves, 192.00 for 19. The goods have left the building and the books keep them until B is activated again. The transaction rolls back, so no wrong figure is stored.
- Why it is a defect and not the design: the migration says "Who may PRESS is not cut" (`0327:54-57`), the kernel guarantee row says work goes on to the cent, and the design read allowed refusing a press only in words. A take in the same state books correctly.
- Why no test saw it: `cost-home-rights.test.ts:260` rolls back in a company without stock books and then presses only a take; `cost-home-freight.test.ts:122` sends back with books, but without a rollback.
- Cure: in the renumbered migration restate `stock_book_document_v8` whole, with `inventory_press_route` in place of `inventory_valued_route` in that one condition. No cost is shown by it. The take-stock tick does not widen it, because `stock_read_held` lets that tick count for `issue` and `return` only. One side effect, and it is what the role page already promises: a role that sees items through the "Sees items" tick can then send back in a company with books, which today ends in the same refusal.
- Proof: in a company with books, roll back one of two arrival types, send 1 of the other back (journal 8.00, value 192.00 once the type is back), take it in again. Red without the restatement. One control, since this is stock and money.

## Checked and found right

1. Rights. The value page and list, export, reports, standard cost and mark-up, order, shipment and invoice pages, a posted slip, review, press and refusal texts, freight, finish, count and opening stock all ask for every arrival type, header and lines. A person with only some of the types is told nothing, and a mixed document shows neither cost nor margin. Reads are asked per company. The tick stands in for `costSource` reads on a take and its put back only, in SQL and in TypeScript alike. A type added names the roles that lose sight of costs.
2. Figures, by hand: 5 of 200.00/20 = 50.00, leaving 150.00/15; freight 20.00 puts 15.00 on what is here and 5.00 on what is gone, 165.00/15; one 12.00 back, 153.00/14; after a rollback 7 of 14 of 142.00 = 71.00. No calculation, rounding or posted amount changes. With built-in types present the old path runs unchanged.
3. Migration 0327. `stock_read_held` (0311), `stock_cost_right` (0261) and `stock_difference_costs_read` (0299) are the newest texts on the base, whole, plus the stated lines. search_path, definer rights, revokes and tenant, environment and company separation are kept. Existing data is only indexed.
4. No new lock and no new lock order, so ADR-0094 point 9 is untouched. With any built-in type present no read is marked and no query is added, so approved designs compile to the same bytes.
5. No industry word; no guess from a name beyond the built-in list that was already there.
6. Design read points 1 to 6 are built, and the rights and stock ones have tests and controls.

## Filed (no round)

- Rolling back an arrival type hides every average cost from everybody, the owner included, and nothing says so beforehand. Say it beside the rollback button; adding a type is already announced.
- In the same state finishing goods, merging items and the "returned, credit expected" list are refused or empty (`0288:355`, `0258`, `0251:317,353`). Those show costs, so strict is right, but the texts should say that a record type is missing.
- `stock_cost_source_gone` looks at effect `receive` only, not `receipt`. If purchasing is taken out of a company that still holds built-in receipts, freight and counts would not notice them, and the value, order, shipment and invoice pages would fail with "Posted receipt valuation source is missing". Pre-tenant re-baseline covers it today; the packet that takes those modules out must settle it.
- A shop with no arrival type yet: standard cost is hidden from everybody and an opening stock's cost cannot be stated. Accepted in the design; say it on those pages.
- Order pages call goods whose only cost is an opening stock or a count "unvalued" where "not shown" is meant. Nothing leaks.
- `hasBuiltInCosts` ignores retired types while `readCostBook` and `itemCostSources` do not look at that. No owner path to it was found.
- Speed, only without built-in types: each order, shipment and invoice page also reads the whole stored cost book. Measure it on the large company of STOCK-SPEED-1.
- Design read point 7 (one sentence to the owner that reading the arrivals replaces the right to bills and orders) is not in the record; Status and slice results are still open there.
- No positive test for a person whose role counts in one company only. Read as right.

## At the join

**BATCH-275 (3042aa2e4).** Conflicts: ci.yml, schema snapshot, package.json, run-matrix.sh, expected-red-live-target.test.ts, reachability-producers.ts.
- It holds 0327 to 0334, so this migration becomes 0335 or later. **It must run after `0331_stock_speed.sql`**, which replaces `inventory_valued_route` whole (0331:51). In the other order 0331 overwrites the wrapper and a cost with a missing type is shown again, without any conflict in git. After the join check that `inventory_valued_route_reads` holds 0331's fast text and `inventory_valued_route` the wrapper. Later restatements go to `..._reads`.
- 0330:860 asks `inventory_valued_route` and 0334:189 asks `stock_cost_right`: both should get the new answers, no edit needed.
- Rename the migration in the evidence files (also FREIGHT-COST-1 and ROLE-CHOICES-1), the kernel guarantee row and the tests; set CLASSIFIED (2317 there) and the postgres shard numbers; regenerate the snapshot.
- Merged without conflict but touched by both, so read them: compiler.ts, document-posting-admission.ts, semantic-query-gateway.ts, serving-gateways.ts, render.ts, surface-runtime.ts.

**BILL-PRICE-1 (563188b3c)** sits on this head and merges clean; its own design read asks for changes. Its migration 0328 also collides with 275 and must be numbered after this one. It restates none of the functions restated here. If it gains a caller of `inventory_valued_route`, decide press or read. It also conflicts with 275 in staff-review-kinds.ts.

**PRICES-HOME-1 (2f4465d0d)** has no migration. Conflicts: ci.yml, package.json, run-matrix.sh, built-in-orders-exit.test.ts, reachability-producers.ts, without-built-in-orders.ts. In the exit test keep both packets' removals; a step repaired by either must not come back. compiler.ts and serving-gateways.ts merge silently: keep the item cost query's own reads and `commercialReadModelWithStoredCost(runtimePool)`. With 275 it also conflicts in record-fact.ts.

**Run:** the four cost-home PostgreSQL files and the unit file, the new B1 test, the stock-speed, freight, send back, finish, merge, count and role-choices files, built-in-orders-exit, the schema snapshot, and all controls of COST-HOME-1, FREIGHT-COST-1 and ROLE-CHOICES-1. **Keep:** the ten controls of this packet, plus the one for B1.

# INV-BOOKS-RECEIVE — a confirmed goods receipt books its actual cost to inventory and GRNI, to the cent

Status: BUILT (Critical review owed; full CI rides a train)
CI tier: full (pending)
INV-VALUATION P3 = X22 lane 1, as amended (design read amendments 2, 12, 13, 14; orchestrator ruling 2026-12-11).
Tier Critical (money; `db/migrations/**`; `inventory-posting-service.ts`). Base `origin/packet/TRAIN-3` `5ea65f0f`.
Migration **0141** (renumbered at integration). PG shard **64**. No new operation, query or reader rung. Stops: none.

**For a shop owner:** in a company that has switched stock accounting on, posting a goods receipt now also writes
its journal in the same step: Dr Inventory, Cr Goods received not invoiced, at the receipt's actual cost. A closed
ledger day keeps the stock and holds the journal until it is released; a receipt with no cost is refused.

## Claims
1. Enrolled receipt facts are `complete`; one cost component per movement: exact rationals, minor units rounded once per document and currency, half up, residual cents by largest remainder then line id.
2. Open ledger day: one balanced entry (one Dr asset / Cr designated clearing pair per movement) through ONE `ledger_write_entry` call, authorised by a claim whose digest equals the writer's inputs digest; outcome `posted` links it.
3. All-zero value: outcome `zeroValue`, no journal lines.
4. Unknown cost, unknown currency or mixed currencies refuse before anything commits (X22 A12, amendment 12).
5. Closed ledger day or inactive designated account: stock commits, outcome `held` (`ledgerClosed`/`missingMap`), zero writer calls (no claim row).
6. `stock_release_hold` books a held receipt once from its stored facts on a confirmed open instant; a second release refuses.
7. A full reversal of one booked receipt negates its stored components and mirrors its stored entry line for line; a partial compensation refuses; reversing an unreleased hold refuses.
8. GRNI entitlements: one per booked receipt movement, retired by its mirror; their sum equals the clearing balance (I4 as X22:108).
9. `stock_books_reconcile(company)`: facts vs every inventory-asset line, held known amounts, GRNI vs entitlements; names the first booked movement whose component is not its asset line; one company only.
10. Enrolment requires `negativeStock: reject`, and an enrolled company cannot change it (D9, amendment 14; both sides take the cutover lock).
11. A retried or competing receipt writes one entry and one outcome (kernel replay; test 1).
12. A manual journal still cannot touch the designated accounts (the claim view is real only for stock claims).

## Kernel functions touched (amendment 2; ledger-writer queue with ACCT-DOC-CORE, REVERSE-1, ME-3a)
- Replaced from 0104 (latest bodies copied): `platform.stock_finish_legacy`, `north_star_internal.stock_check_fresh`, `north_star_internal.stock_movement_complete`; the facts CHECK; the outcomes CHECK.
- Replaced from 0103: the VIEW `north_star_internal.ledger_claimed_origins` (now over `platform.stock_books_claims`). **`ledger_write_entry` and `open_item_post_plan` are NOT replaced.**
- New: `stock_books_receive`, `stock_books_write`, `stock_books_digest`, `stock_rational_of`, `stock_release_hold`, `stock_books_reconcile`, `stock_negative_policy`; tables `stock_accounting_releases`, `stock_clearing_entitlements`, `stock_books_claims`.
- TS: `#post` (the attested receipt review lines carry `costStatus`/`unitCost`/`currency`), `translateInventoryPostingError` (`STOCK_BOOKS_REFUSALS`).
- Hazard: a writer change to its inputs digest must change `stock_books_digest`; claim 2's test reds on any mismatch.

## Decisions (one line each)
- Holds and release stay in P3 (amendment 12 text); the orchestrator's interim-refusal option was not ruled.
- Release is setup-authority SQL (writer role, not runtime); the released operation with its grant, the worklist and the hold count are owed to P6A.
- Receipts keep the ordinary humanRequired grant; the cost in the attested image is checked against stored lines under lock (`goods-receipt.ts`). A review screen showing the journal is owed (P12/UI).
- Reconcile is internal SQL, not a declared query (B8 reads are P12). `inventory_book_history` is not widened (P4).
- No P2 dependency: `inventory_asset` and `accrued_liability` exist. No method row in P3; moving average is implied (P5).
- Release dates by an instant on the confirmed day, so the writer's civil-date admission is untouched.
- Rails suite bridge: it stocked its source with `allowWithFlag` after enrolment, now refused; it receives 100 instead, counts scoped to the transfer.
- X22-S1B-RAILS: 4 entries retargeted to the 0141 bodies (`x22-movement-anchor`, `-refuse-valued`, `-movement-outcome`, `-transfer-fact-values`).
- Schema snapshot regenerated locally on a C-collation cluster (en_US reorders overloads); the fresh-tenant replay snapshot is unchanged.

## Controls (`test/evidence/INV-BOOKS-RECEIVE.expected-red.json`, 8)
`books-one-rounding` (81.00 not 80.99) · `books-unknown-cost` · `books-closed-ledger-hold` · `books-partial-reversal` ·
`books-mirror-cents` · `books-reconcile-names-cent` · `books-reconcile-company` · `books-negative-policy`.
Claim 11 has no own red: no single mutation here can double-post (key replay, natural-effect reservation, source revision, obligation key); the inherited replay controls cover it.
Replay at `5071a943` (sandbox recipe): 28/28 reproduced and restored: these 8, X22-S1B-RAILS 14 (4 retargeted), X22-S1A-GATES 6.

## Gates
- Local: typecheck, eslint, prettier; `test:unit` 1500/1508, the 8 from a shallow clone and a tree edited mid-run; their 6 files re-run 102/102 after unshallow; rental walkthrough green (slowest step 66 s under load, limit 90 s unchanged).
- PostgreSQL (sandbox recipe): `stock-books-receive` 8/8 (~40 s local), `stock-accounting-rails` 2/2, `stock-ledger-gates`, `migrations`, architecture `tenant-completeness`, `test-reachability`; `regen-shared --check` clean.
- Full CI: not run (rides a train).

## Test it yourself
1. With the sandbox recipe: `node --import tsx --test test/postgres/stock-books-receive.test.ts` (~1-2 min): a receipt of 10 @ 8.00 and 3 @ 0.3333 posts one entry of 81.00; a receipt with no cost is refused; on a closed day the stock lands and the journal waits; released once; a full reversal puts both accounts back.
2. `SELECT * FROM north_star_internal.stock_books_reconcile('<company>')` in that database: difference 0, GRNI = entitlements.

## Filed
- P6A: released hold operation + grant, hold worklist, hold count in ACCT-DOC-COVERAGE, cost holds (A11 chain).
- P12: reconcile as a declared query with `inventory.cost.read`; receipt review screen showing the journal.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"INV-BOOKS-RECEIVE","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"85b22441642e340c30861dda93e1d02221e56333","changedPaths":["db/migrations/0141_stock_books_receive.sql","db/schema.snapshot.json","docs/architecture/posting-kernel-guarantees.md","packages/postgres-provider/src/inventory-posting-service.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/INV-BOOKS-RECEIVE.expected-red.json","test/evidence/X22-S1B-RAILS.expected-red.json","test/helpers/stock-books-fixture.ts","test/postgres/stock-accounting-rails.test.ts","test/postgres/stock-books-receive.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/inventory-posting-service.ts","name":"STOCK_BOOKS_REFUSALS"},{"path":"packages/postgres-provider/src/inventory-posting-service.ts","name":"translateInventoryPostingError"},{"path":"test/helpers/stock-books-fixture.ts","name":"stockReceipts"}]}
```

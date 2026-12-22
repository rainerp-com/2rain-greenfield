# RETURN-PART-1 — put back part of a slip: the kernel and the readers (slices 1 and 2)

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51171528792
Branch `packet/RETURN-PART-1` from `origin/packet/BATCH-252` 92c6860c8, joined twice, last with its e2d195620. Design: `origin/claude/design-RETURN-PART-1`. Critical: the posting kernel and one migration. Provisional numbers: migration `0231_document_stock_part_return`, reader rung 145, test shards 203 to 206 (numbers of BATCH-254). No table, role, permission, table grant or EXECUTE grant; the new functions are revoked from PUBLIC and both runtime roles.

**HARD RULE FOR THE JOIN: nothing may publish `documentStock/v7` before slice 2 is joined.** Customize does not write it; only test fixtures do.

**Exists.** A slip comes back whole or not at all: one return per posting and per movement (0100, 0104), an exact copy of its journal (0224), and readers that ask "is there a return?".
**Missing.** Bringing back 2 of 7: at what cost, on which accounts, and every reader counting 2.
**Slice.** A return with its own lines (v7), one database rule for every return, one cents formula, a journal of its own; then every reader on this base counts the quantity. No button yet (slice 3).

## Claims
1. Whatever the version or the writer, what is back of a movement never exceeds what went out. The database locks the original row, then sums; an older snapshot is refused.
2. A part comes back at the cost it went out at; the parts add up to the cent. The executor computes it, the database computes it again and refuses a difference.
3. The journal debits stock and credits cost of sales on the accounts and the record of the original entry; it never touches the receipt clearing account.
4. Zero, negative, too much, another slip's line and the same line twice are refused in words, never trimmed. No lines means everything still out.
5. A retry answers with what that return posted, also after a later return.
6. With the books closed or an account inactive, that part waits alone and releases its own cents. An archived job refuses it.
7. The receipt under parts still out cannot be reversed. The job page keeps counting them, and the job keeps their cost.
8. Planning demand, a line's shipped figure, the next Take and the hold's position count the quantity. Answers for whole returns (v3) are unchanged.
9. The stock check names a movement whose returned cents are not its share.

## Owner may change (rulings taken by the orchestrator)
- **O1.** Designs already published keep whole-slip returns; nothing is upgraded automatically.
- **O2.** Nothing is credited automatically when billed goods come back; that stays with the owner.
- The variance ledger role is untouched: a returned part goes back to the accounts of the original entry.

## Controls (`test/evidence/RETURN-PART-1.expected-red.json`, 14)
14/14 red and restored in the sandbox: `return-part-last-cent`, `-over-issued`, `-race`, `-not-a-receipt`, `-old-cost`, `-replay`, `-receipt-in-use`, `-job-count`, `-job-cost`, `-held-release`, `-slip-line`, `-demand`, `-other-slip`, `-whole-unchanged`. `-last-cent` and `-old-cost` run on the unit test of the cents: on PostgreSQL the database's own computation refuses a wrong amount first.

## Older controls moved, none dropped
49 entries follow their function or line to 0231 or to its new wording. Run red here (10): `x9-valued-unique` (now the sum rule), `x9-return-source`, `x9-valued-mirror`, `returned-slip-wrong-cost`, `slip-past-the-order`, `lsk-c13-stray-uncounted`, `line-returned`, `line-fresh-pass`, `line-reference-echo`, `line-negative`.
For the orchestrator to run (39): `document-books-` retire, cost, mirror; `cos1-panel-` once, not-included; `cos2-put-back-not-counted`; `books-reconcile-` names-cent, company, entitlement-amount, clearing-account; `books-release-` before-receipt, entitlement-lock; `jp1-` report-ties, company; `jp2-` record-complete, record-ties, own-record; `ship-books-` movement-role, zeroed, pool, held, specific; `unit-stock-` neutral-decision, before-books; `document-receive-` review, plan, sign; `receipt-books-` reconcile, hold, asset, price, decision, release, rights-quantity, held-mirror, release-mirror, held-quantity, release-quantity; `x9-return-scope`.

## Gates (sandbox PostgreSQL 16, Node 22.22.2)
- Typecheck, eslint and prettier on touched files, `regen-shared --check`, expected-red validate (4975 entries): green. `db/schema.snapshot.json` regenerated: only this packet's objects differ; the fresh-tenant replay snapshot was regenerated and is unchanged.
- New: `document-stock-part-return` 10/10, `-part-return-books` 10/10, `-part-return-rule` 7/7, `line-stock-part-return` 4/4; unit `document-part-return` 3/3. Touched: `document-stock-return` 10/10, `-valued` 3/3.
- GitHub, 62 of 63 controls green; `x9-return-scope` met a red restored suite: "the fact table independently refuses a second mirror" copied any return, sometimes the one the subtest before damages, which is refused as `returnMismatch` instead. The database refused both times. The test now picks an undamaged return.
- On the final joined commit: the six files above and `unit-stock-books` 7/7.
- Neighbours, before the last join (which touched storage preparation only): `document-stock-issue` 13, `line-stock` 14, `line-stock-hold` 8, `line-stock-hold-window` 11, `item-flow` 7, `stock-issue-cost-object` 10, `stock-accounting-rails` 18, `stock-books-receive` 23, `stock-account-setup` 2, `builder-line-billing` 4, `unit-stock-custody` 17, `unit-stock-costs` 10, `approval-composes` 11, `reservation-live-read` 1, `staff-stock-planning-part-1` 1, `-part-2` 1, `ledger-posting-coverage` 18, `confirmation-grant-stock` 6, `bill-clearing-reconciliation`, `bill-receipt-balance`, `bill-receipt-retirement` 1 each; 0 failed.
- `migrations` 10/10 and `trust-substrate` 3/3 on a C.UTF-8 cluster (the snapshots' order); on the sandbox's default en_US cluster their snapshot comparison fails.
- Unit: the 60 files that touch stock, item flow, postings or readers, 959 tests, 0 failed. Architecture: hygiene, reachability, live target 58 of 59 (the matrix-lock test needs a real `docker ps`), `tenant-completeness` 8/8. Language coverage preflight: nothing to commit.

## Not verified
Full CI. Any screen: nothing here can be clicked. Speed of the sum on an item with very many returns (there is an index; not measured). The hold's own suite with a v7 design: its position uses the same SQL as Take, which is tested. TAKE-QUANTITY-1's "Put back" column and BILL-TAKEN-1's `stock_line_out` are not on this base.

## Test it yourself
```
export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/document-stock-part-return.test.ts
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/line-stock-part-return.test.ts
```
In plain terms: the first takes 3 pieces that cost 10.00 and brings them back one at a time: 3.33, 3.34, 3.33, and the stock books agree after each. The second orders 6, takes 6, brings 2 back, and reads that 2 are needed again. There is nothing to click yet.

## Decisions (one line each)
1. The return line's parent is called `relation`, as in every other posting, so the existing freeze of posted lines covers it.
2. The database function for "returned so far" states the quantity only; cents follow from the formula, checked at every posting.
3. A return line may not keep more decimals than the slip line (refused at compile): otherwise a rest could never be brought back.
4. An archived job keeps today's sentence ("Restore the record or ask for access to it, then try again"), which already says what to do.
5. One new refusal code, `INVENTORY_DOCUMENT_RETURN_QUANTITY`, listed in `apps/web/src/plain-refusals.ts` so its sentence reaches the page.
6. `line-stock-draft.ts`: only what Take counts changed; its Put back still serves whole returns.

## For slice 3
`test/helpers/part-return-design.ts` shows the design Customize must write: a line table on the return (it needs a text field), a required link to the slip line, the pages under the record's workspace, then the v7 binding. Join: count parts in `line-stock-position-read.ts` (`slipLineBackSql` in `line-stock-guard.ts` gives both columns); a bill needs no change, since a return's stock fact names the slip line.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "RETURN-PART-1", "base": "e2d19562091a4cd9c60a3d18dc54370ace980851", "head": "df9a7d3b1fc9b326ba4fcdde5b997284c405e941", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/plain-refusals.ts", "db/migrations/0231_document_stock_part_return.sql", "db/schema.snapshot.json", "docs/architecture/posting-kernel-guarantees.md", "package.json", "packages/canonical-model/src/document-posting-engines.ts", "packages/canonical-model/src/document-posting-schema.ts", "packages/canonical-model/src/document-posting.ts", "packages/canonical-model/src/inventory-document-posting.ts", "packages/canonical-model/src/item-flow.ts", "packages/canonical-model/src/line-stock.ts", "packages/canonical-model/src/posted-amounts.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/canonical-model/src/surface-list.ts", "packages/compiler/src/document-stock-dependencies.ts", "packages/customization/src/published-stock-access.ts", "packages/customization/src/reservation-source.ts", "packages/postgres-provider/src/document-stock-cost.ts", "packages/postgres-provider/src/document-stock-executor.ts", "packages/postgres-provider/src/document-stock-part-return.ts", "packages/postgres-provider/src/document-stock.ts", "packages/postgres-provider/src/inventory-posting-error.ts", "packages/postgres-provider/src/inventory-posting-service.ts", "packages/postgres-provider/src/line-stock-draft.ts", "packages/postgres-provider/src/line-stock-guard.ts", "packages/postgres-provider/src/line-stock-hold.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "packages/postgres-provider/src/reservation-line-figures.ts", "packages/runtime/src/semantic-query-gateway.ts", "scripts/run-matrix.sh", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/BUILDER-ISSUE-BOOKS-1.expected-red.json", "test/evidence/BUILDER-RESERVE-LINE-FIGURES-1.expected-red.json", "test/evidence/COST-OBJECT-SOURCES-1.expected-red.json", "test/evidence/COST-OBJECT-SOURCES-2.expected-red.json", "test/evidence/INV-BOOKS-RECEIVE.expected-red.json", "test/evidence/JOB-PROFITABILITY-1.expected-red.json", "test/evidence/JOB-PROFITABILITY-2.expected-red.json", "test/evidence/ORDER-SHIPMENT-BOOKS-1.expected-red.json", "test/evidence/OWNER-DISTRIBUTION-1.expected-red.json", "test/evidence/PARTS-FROM-STOCK-1.expected-red.json", "test/evidence/RETURN-PART-1.expected-red.json", "test/evidence/UNIT-STOCK-2.expected-red.json", "test/evidence/X9-RECEIVE-1.expected-red.json", "test/evidence/X9-RECEIVE-BOOKS-1.expected-red.json", "test/evidence/X9-S2-RETURN.expected-red.json", "test/evidence/X9-S3-VALUED.expected-red.json", "test/helpers/document-stock-fixture.ts", "test/helpers/document-stock-world.ts", "test/helpers/part-return-design.ts", "test/helpers/part-return-world.ts", "test/helpers/reachability-producers.ts", "test/postgres/document-stock-part-return-books.test.ts", "test/postgres/document-stock-part-return-rule.test.ts", "test/postgres/document-stock-part-return.test.ts", "test/postgres/document-stock-return.test.ts", "test/postgres/document-stock-valued.test.ts", "test/postgres/line-stock-part-return.test.ts", "test/unit/document-part-return.test.ts", "test/unit/inventory-valuation.test.ts", "test/unit/line-stock-customize.test.ts", "test/unit/reservation-line-figures.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/document-stock-part-return.ts", "name": "chooseReturnLines"}, {"path": "packages/postgres-provider/src/line-stock-guard.ts", "name": "slipLineBackSql"}, {"path": "packages/compiler/src/document-stock-dependencies.ts", "name": "DOCUMENT_PART_RETURN_DEPENDENCY_ROOT"}]}
```

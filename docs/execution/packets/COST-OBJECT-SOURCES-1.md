# COST-OBJECT-SOURCES-1 — Parts taken from stock count on the job; the job panel splits parts from other cost and says what it leaves out

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Branch `packet/COST-OBJECT-SOURCES-1` from `origin/claude/fix-245` at `b8c587ad3`. Critical: posting. Critical path: one migration, `db/migrations/0202_stock_issue_cost_object.sql` (next free number, provisional), which replaces two function bodies: `north_star_internal.stock_books_write` (last 0165) and `north_star_internal.ledger_record_pl` (last 0186). No table, grant, permission or role; no change to `inventory-posting-service.ts` or `stock-serializer.ts`. Reader rung 138 (provisional). PostgreSQL shard postgres-119. Stops: none. Part 2 (labour) left as a listed follow-up (decision 3).

## What exists, what was missing, what this slice builds (≤ 20 lines)
- Existed: invoice and bill lines store their job on journal lines (JP2, 0188, canonical `costObjectLink`); the job panel reads only its own posted lines, checks complete and tied (0186).
- Existed: every owner-built stock issue already names its record (`documentStock` role `costObject`; for "Lines take stock" the slip's host record), and its movement facts store it (`inventory_movement_facts.cost_object_*`, 0165). A valued issue in an enrolled company posts cost of sales at the cost the inventory engine froze (`inventory_cost_components`), but the journal line carried no record, so the job never saw its parts (gap G07).
- Existed: clocked time (`time_entry_revisions`, worker record per entry) and hours totals; no cost rate anywhere (gap G08).
- Missing: the record on the stock cost line; the panel saying parts and time are left out; any labour cost.
- Built 1: the valued issue binding takes `costObjectLink` (must equal its own `costObject` role, to a declared cost-object type, moving average only). `stock_books_write` puts that record on the cost-of-sales leg; the mirror legs of a return now carry the original's records exactly as the writer's own mirror does, so a put back reverses on the same record. Customize widens `declareLineStock` with `costObjectLink: 'record'` (form checkbox, approval sentence, drafter; one schema).
- Built 3: the panel's totals split cost into `parts` (stock postings) and `otherCost`; each posting names its source; `partsNotIncluded` counts stock taken for the record with no cost here; the page says what the margin counts and what it leaves out (time is never posted).
- Follow-ups: labour (COST-OBJECT-SOURCES-2), a take whose lines name another record (line scope), order shipments.

## Claims
1. A take whose issue declares the link stores its record on its cost-of-sales line, at the frozen cost; the asset line never carries it; undeclared issues, receipts and order shipments post as before.
2. A put back (and the release of a held return) credits the same record; the claimed legs equal the writer's mirror.
3. The compiler refuses the link unless it is the issue's own record link to a declared cost-object type on a moving-average issue; a release declaring it needs rung 138.
4. The panel counts each part once: parts + other cost = cost, from the record's own lines only (JP2's checks unchanged: other company, unreadable record, accounts outside income/expense withhold).
5. Without stock accounting nothing posts and the panel says how many part lines have no cost here.

## Controls (`test/evidence/COST-OBJECT-SOURCES-1.expected-red.json`)
`cos1-issue-keeps-record` → 1; `cos1-return-same-record` → 2; `cos1-compile-own-record` → 3; `cos1-panel-once` → 4; `cos1-panel-not-included` → 5. Re-pointed to 0202 with the same mutation: `jp1-report-ties`, `jp1-company`, `jp2-record-complete`, `jp2-record-ties`, `jp2-own-record`, `document-books-release`, `books-entitlement-amount`. No rate control: part 2 not built.

## Gates (lane, Node 22.23.5; repo pin 22.22.2 not available here)
Typecheck 0 errors; eslint clean and prettier clean on touched files; `regen-shared --check` current. Unit: `stock-issue-cost-object` 6/6; `line-stock-customize`, `ai-builder-parity`, `customize-forms`, `record-profitability-web`, `open-item-line-cost-object` 80/80. PostgreSQL (sandbox, fake docker): `stock-issue-cost-object` 5/5 (156 s), `builder-line-billing` 4/4, `ledger-record-profitability` 7/7, `open-item-line-cost-object` 4/4. Expected-red (run by COST-OBJECT-SOURCES-2 at this tip `d6d76e79d`, sandbox PostgreSQL, Node 22.22.2, 2026-12-20; each suite green before its mutation, the declared tests red after): all 12 red. New: `cos1-issue-keeps-record` 3 killed, `cos1-return-same-record` 1, `cos1-panel-once` 1, `cos1-panel-not-included` 1, `cos1-compile-own-record` 1. Re-pointed: `jp1-report-ties` 2, `jp1-company` 1, `jp2-record-complete` 1, `jp2-record-ties` 1, `jp2-own-record` 1, `books-entitlement-amount` 5 (its suite `stock-books-receive` green before the mutation), `document-books-release` 1 (`builder-line-billing`). COST-OBJECT-SOURCES-2 then re-points the seven controls on the panel body to its migration, 0203 after the merge into batch 246b (record there). `db/schema.snapshot.json`: only the two replaced functions' lines from a local regeneration (local collation reorders two unrelated overloads, kept in committed order).
Not verified: full CI; the fresh-tenant replay snapshot; a signed-in browser run of the checkbox and panel; other stock suites (the edited writer is unchanged for undeclared issues: `builder-line-billing` covers issue, return and held release).

## Test it yourself
```
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/stock-issue-cost-object.test.ts
node --import tsx --test test/unit/stock-issue-cost-object.test.ts
PATH=/tmp/fakebin:$PATH node test/helpers/expected-red.mjs run --manifest test/evidence/COST-OBJECT-SOURCES-1.expected-red.json
```
In plain terms: build a "Job" with lines in Customize, mark Job as a cost object, then in "Lines take stock" choose "Charge each slip to the record at moving average cost" and tick "Record part costs in each Job's profit". With stock accounting set up, take 6 parts worth 15.00 on a job and confirm: the job's "Profit and loss" shows Parts 15.00, Other cost 0.00, margin −15.00, and the posting marked "Stock taken". Put the parts back: parts net to 0.00, both postings listed. In a company without stock accounting, the same take posts nothing and the job says "1 part line taken from stock for this record has no cost here".

## Decisions (one line each)
1. The link is declared, not implied by the record type being a cost object, so existing releases post exactly as before (brief: same `costObjectLink` declaration).
2. Which issues name their record is read from the release the take was reviewed under (its `inventory_document_grants` row), so a later release cannot change an earlier take's posting.
3. Labour not built: rates are pay data, and who may see a job's labour cost is a permission question this brief does not settle. Owner ruling owed: recommended, labour cost shows only to people who may read the rate (a dated rate line on the worker record), labelled "not posted"; rejected, showing it to every reader of the job. Posting payroll: recommended to stay out until a payroll vertical (time cost is a management figure; posting it needs an accrual account and a period ruling).
4. The panel keeps its four-column table for a server without 0202 (fields absent), so older reads render unchanged.
5. A zero-value take counts as included; a held journal counts as not included until released.
6. Existing panel tests now expect `parts` and `otherCost` exactly (stronger, not weaker).

## Follow-ups (one line each)
- COST-OBJECT-SOURCES-2: dated labour cost rate on the worker or work type, labour (not posted) on the panel, after the owner's visibility ruling.
- COST-OBJECT-SOURCES-3: a take whose lines name another record (line scope via the host line's link), and order shipments.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "COST-OBJECT-SOURCES-1", "base": "b8c587ad38a7f4c29eb18e35db430eeaa8298780", "head": "d6d76e79d476b3a7cec01d8d02be1b496e9cdd4a", "changedPaths": ["apps/web/src/component-registry.ts", "apps/web/src/customize-screen.ts", "db/migrations/0202_stock_issue_cost_object.sql", "db/schema.snapshot.json", "package.json", "packages/canonical-model/src/document-posting-engines.ts", "packages/canonical-model/src/document-posting-schema.ts", "packages/canonical-model/src/document-posting.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/apply/line-stock.ts", "packages/customization/src/line-stock-draft.ts", "packages/customization/src/line-stock.ts", "packages/customization/src/render.ts", "packages/postgres-provider/src/document-stock-executor.ts", "packages/runtime/src/semantic-query-gateway.ts", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/BUILDER-ISSUE-BOOKS-1.expected-red.json", "test/evidence/COST-OBJECT-SOURCES-1.expected-red.json", "test/evidence/INV-BOOKS-RECEIVE.expected-red.json", "test/evidence/JOB-PROFITABILITY-1.expected-red.json", "test/evidence/JOB-PROFITABILITY-2.expected-red.json", "test/helpers/reachability-producers.ts", "test/postgres/ledger-record-profitability.test.ts", "test/postgres/open-item-line-cost-object.test.ts", "test/postgres/stock-issue-cost-object.test.ts", "test/unit/stock-issue-cost-object.test.ts"], "symbols": [{"path": "packages/canonical-model/src/document-posting.ts", "name": "declaresStockCostObject"}, {"path": "packages/canonical-model/src/document-posting.ts", "name": "documentPostingDeclarationProblem"}, {"path": "packages/customization/src/apply/line-stock.ts", "name": "declareLineStock"}, {"path": "packages/customization/src/line-stock-draft.ts", "name": "draftLineStock"}, {"path": "apps/web/src/component-registry.ts", "name": "profitabilityCoverage"}]}
```

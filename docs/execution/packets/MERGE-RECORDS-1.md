# MERGE-RECORDS-1 — One duplicate record becomes another: customers, suppliers, parts, and any type an owner built

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/MERGE-RECORDS-1` from `2d9771a8b` (BATCH-253 with older-controls-254, THREE-IN-ONE-1, RATE-CARD-1). Design: `docs/design-notes/MERGE-RECORDS.md`. **Critical: money and stock** (`db/migrations`, `inventory-posting-service.ts`, the database's stock checks). No permission, role, grant, table, dependency or limit added. No model call, no workflow dispatched.

## Start
- **Exists:** archive refuses while any live record links to the record (`storage.relations`, all `restrict`); built-in orders, invoices and bills name items and parties by a stored id that archive does not see; each archive writes one immutable change document (`trust_business_change_documents`); valued stock is a moving average with one frozen cost per movement; posting stock by hand is an existing right.
- **Missing:** any way to say "this record is that one", to find the kept record under the old name, or to move stock from one item to another.
- **Smallest slice (built):** 1a any record without open business; 1b parts with free stock; 2 a list of probable duplicates.
- **Follow-ups:** see Gaps.

## Claims
1. **One block.** "Merge duplicate" is on every record page whose type the person may archive and edit: find the other record, read every effect, confirm once. Clicked on customers, parts and an owner-built type.
2. **What is open refuses, by name.** Every link AND every stored id that names the duplicate is asked. Only a known finished record is let through; an unknown one blocks. A record the person may not open is counted, not named.
3. **History is not rewritten.** Only the duplicate's own row and its archive document change. A finished order keeps the customer it named, to the byte.
4. **The old name leads on.** Search and pickers answer the old code with the record that stays, along chains (A to B to C). The duplicate's page says where it went.
5. **All or nothing, once.** Stock and archive commit together or not at all. A second press returns the first result; two people at once move the stock once; opposite merges leave one record live.
6. **Not a cent moves.** All stock leaves at exactly its book value and enters at exactly that value, location by location. No journal: the inventory account is the same for both. The database refuses an unequal pair at commit whatever the application computed. Ledger and stock book agree before and after.
7. **Never across companies.** Undo is Restore, refused once stock moved (its page and its book would disagree).
8. **Probable duplicates.** The merge page lists live records of the same type and company whose codes differ only by capitals, spaces or punctuation (titles, when the type has no code): this record's own first, then other groups, at most ten of five. Only what the person can open; nothing is merged without the same preview.

## Test it yourself
1. Make two customers for the same company, "Acme" and "ACME Inc". Open the second, press **Merge duplicate**, find Acme, press Preview, then **Merge**. Search for "ACME Inc": Acme comes up. Open the old one: it says where it went. Restore takes it back.
2. Give the duplicate an unpaid invoice first: the preview names the invoice and offers no Merge. Pay it and look again.
3. Make two parts in the same unit and receive some of each at a different cost. Merge one: the preview names quantity and value. Afterwards the kept part has both quantities, the other has none, and the total value of stock is unchanged.
4. Make parts "AB-12" and "ab 12". Press Merge duplicate on one: the other is listed under "Almost the same code".

## Decisions
- "Merged into" is one more change inside the duplicate's own archive document: it cannot be edited, says who and when, and ends when the record is restored.
- Open business is never re-pointed; the person finishes or changes it. A customer or supplier with anything owed refuses.
- The merge goes through the ordinary archive (permission, confirmation, audit); the archive's own rule for everything else is unchanged.
- Stock also needs the existing right to post stock and to read what the cost comes from; without either it refuses in words.
- Refused: different base units, stock in several companies, stock below zero, an unfinished count, reserved stock, value not exactly known, mixed currencies in a company with stock in its books, a closed period.
- Finished states of the built-in documents are a small list in `packages/postgres-provider/src/finished-documents.ts`, because those types do not declare them. It names built-in types in generic code: the name guard REPORTS it (build mode) and will refuse it when enforced. The right home is their own declaration.

## Migrations (provisional numbers; the integrator renumbers)
- `0237_merged_records.sql`: one partial index; `require_record_archivable` gains merge-only refusals.
- `0238_merged_stock.sql`: four new functions, thirteen replaced whole with one branch each. EXECUTE to no role.
- 47 older controls follow their function to the new files, same mutation; five have reworded text (`unit-stock-books-company`, `unit-stock-books-transfer-only`, `unit-stock-history-proof`, `ship-books-pool`, `value-page-one-action-vouches`). Their manifests: BATCH-252, BOOKING-1, BUILDER-ISSUE-BOOKS-1, G19-CLASS-RESERVATION, INV-BOOKS-RECEIVE, ORDER-SHIPMENT-BOOKS-1, OWNER-DISTRIBUTION-1, STOCK-ACCOUNT-SETUP-1, UNIT-STOCK-1, UNIT-STOCK-2, X22-S1B-RAILS, X9-RECEIVE-1, X9-RECEIVE-BOOKS-1. **The other 42 were NOT re-run here; run them with the batch.**

## Gaps
- A part, supplier or customer with an open order, a price row or a "preferred supplier" must be cleaned up by hand first: moving open business is the next slice.
- A merge that moved stock has no undo. A return of an old shipment afterwards brings stock back under the duplicate.
- Merging stock needs a stock action with a cost switched on. A closed period or a needed approval shows only at Confirm.
- Restoring an archived document whose lines name a merged record is not checked. Line types show the link but refuse.
- Probable duplicates compare codes, not customers' names, when the type has a code. The list reads every live record of the type once per look (no index).
- The database snapshot from a full replay for a fresh tenant was not regenerated.

## Controls (`test/evidence/MERGE-RECORDS-1.expected-red.json`), each run red and restored here
`merge-value-lost`, `merge-unequal-cost-committed`, `merge-stock-without-archive`, `merge-other-company`, `merge-open-document-unseen`, `merge-history-rewritten`, `merge-restored-after-stock-moved`, `merge-cost-shown-too-widely`, `merge-stock-without-the-right`. Also run red: the five older ones with reworded text. "Stock moved twice" has no control of its own name: `merge-stock-without-archive` removes the database's pairing, and the test of two people at once counts one posting.

## Gates (sandbox PostgreSQL 16, Chromium, Node 22.22.2)
- typecheck, eslint and prettier on touched files, `check:boundaries`, `regen-shared --check`, expected-red list: clean.
- New PostgreSQL files: `merge-records` 10/10 (71 s), `merge-stock` 10/10, `owner-clicks-merge-part` 1/1 (**189 s alone, close to the 200 s limit**; 120 s is installing the company), `owner-clicks-merge-customer` 1/1 (137 s). `merge-costs` unit 4/4.
- Neighbours on PostgreSQL: document-stock return 10, issue 13, valued 2; stock-books-receive 23; unit-stock-books 7, costs 10; reconciliation-shipments 6; stock-accounting-rails 18; catalog-extras 1; list-search-key 5, list-search-tenants 1; record-import 1; booking-serving 5; stock-serializer 4: no failure.
- Unit parts 1 to 3: 3,108 tests; four failed once and pass now (three inventories of reviewed places had to list this block; one needs a clean tree). Walkthrough unit part 482/482. Surface contract 92/92. Integration 472: one failed, the recorded record pages, regenerated with its own switch; the new link is the only difference in them.
- After slice 2 re-run: `merge-records`, `merge-stock`, the customer click test, the name guard, the three lists and the surface contract. The part click test, the full unit, integration and architecture suites ran before it.
- Browser specs (Playwright) not run.
- Architecture: 365 pass, 4 fail, all because this sandbox has no `docker ps` (three "matrix pre-lock guard", one "matrix lock"). `release-size` and `test-lock-observability` not run.
- Three existing tests list more, none lost anything: readers of change documents (`g16-linked-reads-s2`, pinned to the two values read), doors that issue a confirmation (`link-set-later`: the preview issues one for the archive and, with stock, one for the post, both spent by one press of Merge), buttons (`learn-tour`: Search, Merge).

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "MERGE-RECORDS-1", "base": "2d9771a8b62ba86ef4767ff93d3a6b25fd23563b", "head": "666b51a0b3c5012d98927cac7ec952967dc9fb31", "changedPaths": [".github/workflows/ci.yml", "apps/api/src/composition-root.ts", "apps/api/src/pilot-composition-root.ts", "apps/web/src/app-server.ts", "apps/web/src/component-registry.ts", "apps/web/src/record-merge.ts", "apps/web/src/surface-runtime.ts", "db/migrations/0237_merged_records.sql", "db/migrations/0238_merged_stock.sql", "db/schema.snapshot.json", "docs/architecture/posting-kernel-guarantees.md", "docs/design-notes/MERGE-RECORDS.md", "docs/execution/packets/MERGE-RECORDS-1.md", "package.json", "packages/postgres-provider/src/composed-application-runtime.ts", "packages/postgres-provider/src/document-stock-cost-inputs.ts", "packages/postgres-provider/src/document-stock-cost.ts", "packages/postgres-provider/src/finished-documents.ts", "packages/postgres-provider/src/inventory-posting-error.ts", "packages/postgres-provider/src/inventory-posting-service.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "packages/postgres-provider/src/record-labels.ts", "packages/postgres-provider/src/record-merge-alike.ts", "packages/postgres-provider/src/record-merge-references.ts", "packages/postgres-provider/src/record-merge-state.ts", "packages/postgres-provider/src/record-merge-stock.ts", "packages/postgres-provider/src/record-merge.ts", "packages/postgres-provider/src/record-writer-transaction.ts", "packages/postgres-provider/src/serving-gateways.ts", "scripts/run-matrix.sh", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/BATCH-252.expected-red.json", "test/evidence/BOOKING-1.expected-red.json", "test/evidence/BUILDER-ISSUE-BOOKS-1.expected-red.json", "test/evidence/G19-CLASS-RESERVATION.expected-red.json", "test/evidence/INV-BOOKS-RECEIVE.expected-red.json", "test/evidence/MERGE-RECORDS-1.expected-red.json", "test/evidence/ORDER-SHIPMENT-BOOKS-1.expected-red.json", "test/evidence/OWNER-DISTRIBUTION-1.expected-red.json", "test/evidence/STOCK-ACCOUNT-SETUP-1.expected-red.json", "test/evidence/UNIT-STOCK-1.expected-red.json", "test/evidence/UNIT-STOCK-2.expected-red.json", "test/evidence/X22-S1B-RAILS.expected-red.json", "test/evidence/X9-RECEIVE-1.expected-red.json", "test/evidence/X9-RECEIVE-BOOKS-1.expected-red.json", "test/fixtures/section-blocks-s1/golden-renders.json", "test/helpers/reachability-producers.ts", "test/postgres/merge-records.test.ts", "test/postgres/merge-stock.test.ts", "test/postgres/owner-clicks-merge-customer.test.ts", "test/postgres/owner-clicks-merge-part.test.ts", "test/unit/g16-linked-reads-s2.test.ts", "test/unit/learn-tour.test.ts", "test/unit/link-set-later.test.ts", "test/unit/merge-costs.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/record-merge.ts", "name": "createRecordMergeGateway"}, {"path": "packages/postgres-provider/src/record-merge-references.ts", "name": "openReferences"}, {"path": "packages/postgres-provider/src/record-merge-state.ts", "name": "standingMerges"}, {"path": "packages/postgres-provider/src/record-merge-stock.ts", "name": "readMergeStock"}, {"path": "packages/postgres-provider/src/document-stock-cost.ts", "name": "freezeMergeCosts"}, {"path": "packages/postgres-provider/src/finished-documents.ts", "name": "FINISHED_DOCUMENT_STATES"}, {"path": "apps/web/src/record-merge.ts", "name": "readRecordMergeAsk"}]}
```

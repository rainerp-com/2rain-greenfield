# COST-MANY-1 — Any number of record types collect cost, each cost on one record, and a record shows the figures of those linked to it

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/COST-MANY-1` from `packet/BATCH-253`, then merged `claude/older-controls-254`, `packet/THREE-IN-ONE-1` (daac0dec8) and the accepted `packet/REPAIR-EDGES-1` (3e4c1a27d). No migration, permission, role, grant, reader rung, limit or dependency changed; no workflow dispatched. Shards 204 and 208 are provisional.

## Start: what exists, what was missing, the slice
- **Exists:** `costObjects` in the language is a list of up to 64 types (`schemas.ts`). The compiler, the ledger writer, stock postings, bill lines and posting rules all accept any type in it. A ledger line holds at most one cost object, and nothing rewrites it.
- **Why it was one per company:** Customize only. The single way into the list was `declareJournalCostObject`, which binds the one manual journal, and that journal names one type. Once Jobs had it, every other type was refused ("Only one record type can"). Neither the schema, the posting nor the page held the limit.
- **Exists (R4):** REPAIR-EDGES-1's reader of what was invoiced from a record.
- **Missing:** a way in without the journal; the difference between invoiced and cost; a record that shows the figures of the records linked to it.
- **Slice:** the same change kind, with its three journal choices left out; one reader over the person's own queries; one table on the page.

## What was built
1. **Any type collects cost.** `declareJournalCostObject` with `entityId` alone marks the type. The first type still takes the journal, byte for byte as before; the next ones join without it. Offered in "New record with lines", in the boxes for an existing type, on the Customize screen ("Costs on a record type") and to the AI drafter. The review says "No cost already posted to another record moves."
2. **Invoiced less cost**, per currency, under the invoiced table. A currency that only has a cost keeps its row. When the cost is not shown to the person, no difference is worked out.
3. **With linked records:** where other cost-collecting types link to this one, a table shows one line for this record, one per linked type with how many records, and one *Together*. A linked cost stays on its own record and is not in the margin; the page says so. A record with two links here counts once, and what links to the linked record in turn is not added.
4. **What may not be read** is "Not shown", and so is every sum it would be part of. A type the person may not open is said to be left out, the same whether or not any record links here.
5. A page of a type with fields only now shows the invoiced part too; before, only pages with lines or actions did.

## Proof
- `cost-many` (service and served pages): Requests collect cost and post CAD 15.00; a later design adds Visits and lets Units collect cost; the request's figures are unchanged. The visit costs 2.50 and is invoiced 70.00. Each cost line names one record. The unit shows 15.00 and 2.50, together 70.00 invoiced, 17.50 cost, 52.50; looking adds no ledger entry, movement or denied read.
- `three-in-one-profit` (clicked, signed in): job 45.00 less 7.50 = 37.50; rental 70.00 less 2.50 = 67.50; the unit 115.00 less 10.00 = 105.00; cost of sales in the trial balance is 10.00. Gaps R4 and R5 are marked closed in THREE-IN-ONE-1's table by this test.

## Controls (`test/evidence/COST-MANY-1.expected-red.json`, each run red and restored here)
`cost-many-linked-twice` (a cost counted on two lines), `cost-many-journal-moved` (a design that would move a type's journal), `cost-many-withheld-as-nothing`, `cost-many-unread-type-forgotten`, `cost-many-words-withheld-as-zero`.

## Gates (sandbox PostgreSQL 16, Chromium, Node 22.22.2)
- PostgreSQL: `cost-many` 1/1 (new, about 110 s), `three-in-one-profit` 1/1 (new: **278 s alone, 356 s with three other jobs beside it**; close to the 300 s limit, about 120 s of it compile and install; database 121 MB). Neighbours: `record-invoiced` 1/1, `stock-issue-cost-object` 10/10, `staff-record-additions` 1/1, `ledger-record-profitability` 7/7, `open-item-line-cost-object` 4/4, `labour-cost` 10/10.
- Unit core 1038, 931 and 1136, all green (`cost-many` 5 new, `record-invoiced-words` 3 new). `surface-runtime-contract` with the runtime seam 100/100. Architecture: data binding 5/5, state writers 12/12, surface grammar 28/28, hygiene 12 of 13 (`matrix lock and legacy-process waits` needs a real docker, red in earlier lanes too).
- `tsc` 0 errors; eslint and prettier clean on touched files; `regen-shared --check` current; expected-red validate OK (5103 entries).
- **Not verified:** full CI and hosted runners; the five older three-in-one journeys and `owner-clicks-*` (their product pages now carry one more sentence); the other architecture, the compiler, walkthrough and compile-perf suites; browser spec suites; the new Customize form was not clicked in a browser; the pages at a narrow width; the owner's own browser route for making the unit collect cost (the journey installs the configuration).

## Listed, not built
- **The unit is named twice on a rental:** once by booking it, once in the ordinary link "Rented unit", which the figures use. Nothing compares the two. Finding rentals by their booking needs a new SQL read, so a migration and an EXECUTE grant to the ERP's login; this brief allows neither without asking. A rental without the link is missing from the unit.
- **Manual journals** still name one record type only.
- **Sending it for review:** marking an existing type that already takes stock changes no storage, and a review of such a change alone is refused today (the box says "Tick it together with another choice"). A type without lines, such as the unit, is marked on the Customize screen or by its drafter, not by a box in the signed-in Builder.
- More than 50 linked records of one type are said to be too many and nothing is added up. A unit let every week reaches that in a year; adding them in SQL is the next step.
- Time recorded is not in these figures; the job's own Labour lines still show it. A type linked to itself is left out. Credit notes are not taken off.

## For the owner: should the margin itself include what was invoiced?
- **A. As now:** the margin is what is posted to the record; invoiced and the difference stand beside it.
- **B.** Billed lines also post their revenue to the record they came from. The margin and the difference then agree, for invoices from that day on. This changes what the books store, so it was not done here.

## Test it yourself
1. `export PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu`, PostgreSQL as in the lane brief.
2. `node --import tsx --test test/postgres/cost-many.test.ts` (2 minutes), then `test/postgres/three-in-one-profit.test.ts` (4 to 5 minutes).
3. In the ERP: make two record types with *Record the cost of taken stock on each record*. Take stock on one record of each: each page shows its own *Profit and loss*, and the other's does not change.

## Decisions
- Widened the existing change kind instead of adding one. Its name still says "journal".
- Two unit tests that asserted the old limit now assert the new behaviour; `three-in-one-setup` test R5 likewise. The extra three-in-one configuration is opt-in (`costs: true`), so the five older journeys run as before.
- Join note: THREE-IN-ONE-1 has newer, unfinished commits (03a7266e2, with RATE-CARD-1) that were not merged. They conflict with this branch only in generated lists and in its table: keep its wording and close rows R4 and R5. Small edits in shared files: `surface-runtime.ts`, `component-registry.ts`, `customize-screen.ts`, both composition roots.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "COST-MANY-1", "base": "ba211bdf2ab655ba9809b5a3dfaa048fef87f847", "head": "850b3802150201162680d88aa171cce9de0b082c", "changedPaths": [".github/workflows/ci.yml", "apps/api/src/composition-root.ts", "apps/api/src/pilot-composition-root.ts", "apps/web/src/component-registry.ts", "apps/web/src/customize-screen.ts", "apps/web/src/record-invoiced.ts", "apps/web/src/surface-runtime.ts", "package.json", "packages/canonical-model/src/record-linked-figures.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/ai-draft.ts", "packages/customization/src/apply/ledger-cost-object.ts", "packages/customization/src/linked-document-draft.ts", "packages/customization/src/patch.ts", "packages/customization/src/record-additions.ts", "packages/customization/src/render.ts", "packages/customization/src/targets.ts", "packages/postgres-provider/src/composed-application-runtime.ts", "packages/postgres-provider/src/record-invoiced-read.ts", "packages/postgres-provider/src/record-linked-figures-read.ts", "packages/postgres-provider/src/staff-field-preview.ts", "scripts/run-matrix.sh", "test/architecture/repository-hygiene.test.ts", "test/evidence/COST-MANY-1.expected-red.json", "test/helpers/reachability-producers.ts", "test/helpers/three-in-one-setup.ts", "test/helpers/three-in-one.ts", "test/postgres/cost-many.test.ts", "test/postgres/three-in-one-profit.test.ts", "test/unit/cost-many.test.ts", "test/unit/linked-document-options.test.ts", "test/unit/record-additions.test.ts", "test/unit/record-invoiced-words.test.ts", "test/unit/three-in-one-setup.test.ts"], "symbols": [{"path": "packages/customization/src/linked-document-draft.ts", "name": "costObjectMember"}, {"path": "packages/postgres-provider/src/record-linked-figures-read.ts", "name": "recordLinkedFiguresRead"}, {"path": "apps/web/src/record-invoiced.ts", "name": "linkedFiguresWords"}]}
```

# PART-FOR-JOB-1 — Buy something for a record: ordered for its line, held when it arrives, its cost on that record

Status: BUILDING (review round 1 said REVISE at `e341e0e57`; its lane works on this branch from `b965952cb`. All below, "No migration" too, is the first build up to `646c34043`, not that round)
CI tier: pending full
Branch `packet/PART-FOR-JOB-1` from `packet/BATCH-257` (merged again before the last gates). Critical: purchasing, stock, cost. No migration, permission, grant, role, change kind or AI exception. Reader rung 157 is provisional; shards 269 to 272 were given by the integrator.

## Start: what existed, what was missing, the slice
- **Existed:** an owner-built order whose lines count as On order, and an arrival matched to it line by line ("Receive stock and reduce On order": `linked-document-draft.ts`, `item-flow.ts`).
- **Existed:** "Lines take stock" on any record type and its hold (the supplied reservation row, `line-stock-hold.ts`); ordered, taken and owed per line on the record (`line-stock-position-read.ts`); the cost of a take on the record (`costObjectLink`); a bill line that names a record as its cost.
- **Missing:** nothing tied an order's line to the record's line it is bought for. What arrived was free for anybody.
- **Slice:** one optional setting, `orderedOn`, on the existing change "Lines take stock". It adds an optional link "For ..." on the order's lines and an optional "Expected on" date on the order. The compiler derives where an arrival is held and which moves let go, and compares.
- **Reached:** owner-built documents (Customize, "Add to"). **Not reached:** the built-in purchase screens.

## What a person sees
| Wanted | Now |
|---|---|
| 1 Order | A record with short lines shows "N still to order". "Order for this" opens the order's own form, filled, each line naming the record's line; or adds to an order still in draft, so one order serves several records. The person chooses the supplier and saves with their own right. |
| 2 Both pages | The record: ordered, on which order, expected on, received, here and held. The order: which record and line each line is for. A figure the reader may not see is not shown, and not told as zero. |
| 3 Arrival | A confirmed receipt holds what came for that line in its own posting transaction, never more than the line needs. Taking held stock is refused in words. |
| 4 Cost | Through the take, at cost, once. The order and the bill of the arrival add nothing to the record. |
| 5 Service | A bill line naming the record is its cost, once ("Record each line against" in Customize). Existing block, proved here, not changed. |
| 6 Need gone | Cancel or close lets the hold go; a lowered line gives up the rest. The order's line stays and says that what arrives is free stock. |

**Still to order** = needed − taken − held − still coming (draft and open orders) − free on the shelf. Lines sharing a shelf share its free stock in turn.

## Proof
Own arithmetic, `part-for-record-cost` (moving average):
| Step | Stock | Record's cost |
|---|---|---|
| Opening | 20.00 | 0 |
| Arrival for the record, 32.00 | 52.00 | 0 |
| Its two taken at 13.00 | 26.00 | 26.00 |
| Bill of that arrival | 26.00 | 26.00 |
| Outside service billed, 45.00 | 26.00 | 71.00 |
- `part-for-record-hold` (5 subtests): two records on one order in parts, cancel, lowered line, other item or place, and **two connections**: cancel meets receive in a forced order.
- `part-for-record-pages` (4): short lines step by step, the order's words, rights, a record that cannot be ordered for; read as the restricted database role in a read-only snapshot.
- `owner-clicks-part-for-record` (Chromium, ordinary owner, Customize to the last page): green, 788 s: design and approve, order for two jobs on one order, receive, a refused take of held stock, cancel, take, cost 7.50 once; stock 5 in, 3 out, 5.00 left.
- Unit `part-for-record` (9): derivation, byte-identical designs without the setting, the box, the assistant's draft, the approver's words, the arithmetic.
- **Controls, 10, each run red and restored:** `arrival-never-over-need`, `arrival-held-when-cancelled`, `lowered-line-keeps-arrival`, `arrival-of-another-item-held`, `same-shelf-offered-twice`, `ordered-again-what-is-coming`, `unread-hold-shown`, `ending-move-keeps-arrival`, `ordering-comes-with-a-right`, `arrival-record-lock`.
- Two older controls follow their lines, same meaning: `hold-relief-applied`, `hold-edit-rides-hold-writers-late-hold`. Both run red, and so is `ui-gaps-task-sentence-shown` (its page changed).

## Gates (lane, first build)
- Typecheck, production build, ESLint, Prettier on touched files, `regen-shared --check`, expected-red manifests (5,483 entries): clean.
- PostgreSQL: 35 files, 169 tests, all pass: the four new ones, every `line-stock*`, `hold-*` and `put-back-*` file, stock documents, `cost-many`, staff pages, `approval-composes`.
- Unit, compiler, architecture, integration, agent: 419 files, 5,258 of 5,264 tests pass. The 6 that fail (3 `dependency-boundaries`, 1 `repository-hygiene`, 2 `test-lock-observability`) fail on BATCH-257 here too: no Docker, and run as root.
- These ran on `e341e0e57` (seven of the PostgreSQL files on `646c34043`). The integrator's later merge changed tests and shard lists only; after it typecheck, manifests, shared lists and three architecture files were run again.
- **One test is red until the join:** "shards are numbered 1..N without a gap", because 269 to 272 leave room for lanes not joined yet.
- `line-stock.test.ts` needs more than 2 GB of heap here, on BATCH-257 as well (13 of 13 with 5 GB).

## Not verified
- Hosted CI, the other PostgreSQL files and owner journeys, the browser suites, a real model call (the assistant's draft is proved on its tool input).
- Undoing the setting while something is held; more than one receipt for the same line at the same moment.

## Test it yourself
1. Customize → Add to → a record type whose lines take stock. Under "Order what its lines are short of on" choose your order type. Preview, read what it says, approve, go live.
2. Make a job with 3 of a part you do not have, and open it. It says "3 still to order". Press "Order for this", choose the supplier, set "Expected on", save.
3. Open a second job that is short, and press the name of that draft order. Save, open the order: it says what each line is for.
4. Receive both. Each job says its part is here and held. Try to take it for a third job: refused, in words.
5. Cancel the second job: the order says that line is free stock now. Take the part on the first job: its cost shows once.

## Decisions (one line each)
- The hold is the reservation that already exists; its release and relief are the kernel's own.
- The link on the order's line keeps its record's reference, so a record's line can still be removed.
- A line that names two records holds for neither. Numbered (lot or serial) items are not held: nobody chose the number.
- Saving the order uses the person's ordinary right to create orders; without it the button is not offered.
- Any refusal said in words now comes as a whole page (`surface-runtime.ts`); it was a bare fragment.

## Owner may change (built: the choice that changes nothing today)
- Should every new business get this switched on? Recommended: no, chosen per record type as built.
- Should stock already held for a closed record move to the next record waiting? Recommended: no, it becomes free stock.

## Follow-ups and limits
- One order type and one table of lines per record type. "Expected on" changes only while the order is a draft. An arrival at another place than the line's is free stock. A part put back is held again only if the record has a hold step.
- While something is held, the record's place cannot change. **Undoing this setting while something is held leaves the hold with no way out** until it is added again; it needs a guard at activation (not tested).
- A bill typed by hand for the same part and naming the record would count beside the take; the system cannot tell them apart.
- The "Lines take stock" form does not offer the setting; the "Add to" box and the assistant do. A refusal page has no link back.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"PART-FOR-JOB-1","base":"9bf2909d5284927b8a3fbfa16a2e9177b66f874d","head":"646c340438b0d55e6e30ad0b68af826438c0d5e9","changedPaths":[".github/workflows/ci.yml","apps/api/src/composition-root.ts","apps/api/src/pilot-composition-root.ts","apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/document-editor.ts","apps/web/src/ordered-for.ts","apps/web/src/plain-refusals.ts","apps/web/src/surface-runtime.ts","docs/architecture/posting-kernel-guarantees.md","package.json","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/line-stock.ts","packages/canonical-model/src/ordered-for.ts","packages/canonical-model/src/reader-rungs.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/ai-draft.ts","packages/customization/src/apply/line-stock-edit.ts","packages/customization/src/apply/line-stock.ts","packages/customization/src/apply/move-meaning.ts","packages/customization/src/line-stock.ts","packages/customization/src/ordered-on-words.ts","packages/customization/src/patch.ts","packages/customization/src/record-additions.ts","packages/customization/src/render.ts","packages/postgres-provider/src/change-title.ts","packages/postgres-provider/src/composed-application-runtime.ts","packages/postgres-provider/src/fulfillment-lifecycle.ts","packages/postgres-provider/src/inventory-posting-service.ts","packages/postgres-provider/src/line-stock-hold.ts","packages/postgres-provider/src/line-stock-position-read.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/ordered-for-read.ts","packages/postgres-provider/src/release-verification-service.ts","packages/postgres-provider/src/staff-field-preview.ts","scripts/run-matrix.sh","test/architecture/repository-hygiene.test.ts","test/evidence/CUSTOM-RESERVATION-SOURCE-1.expected-red.json","test/evidence/HOLD-EDIT-1.expected-red.json","test/evidence/PART-FOR-JOB-1.expected-red.json","test/fixtures/g2/language-conformance/decisions/PART-FOR-JOB-1.json","test/helpers/part-for-record-designs.ts","test/helpers/part-for-record-world.ts","test/helpers/reachability-producers.ts","test/postgres/owner-clicks-part-for-record.test.ts","test/postgres/part-for-record-cost.test.ts","test/postgres/part-for-record-hold.test.ts","test/postgres/part-for-record-pages.test.ts","test/unit/part-for-record.test.ts"],"symbols":[{"path":"packages/canonical-model/src/line-stock.ts","name":"lineStockArrivals"},{"path":"packages/canonical-model/src/ordered-for.ts","name":"stillToOrder"},{"path":"packages/postgres-provider/src/line-stock-hold.ts","name":"arrivalStockFacts"},{"path":"packages/postgres-provider/src/ordered-for-read.ts","name":"orderedForRead"},{"path":"packages/customization/src/ordered-on-words.ts","name":"orderedOnSentence"},{"path":"apps/web/src/plain-refusals.ts","name":"STOCK_HELD"}]}
```

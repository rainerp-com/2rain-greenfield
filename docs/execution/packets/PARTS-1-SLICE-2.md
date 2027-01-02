# PARTS-1 slice 2 protects saved values when a part is put away

Status: READY FOR JOIN
CI tier: pull request
- If a candle is kept in pieces, putting Units away means a new candle gets “piece” automatically. An old form or file that sends “kg” is refused. An edit leaves the existing unit intact, even if the old unit was different.
- The same rule applies to a company’s own fields, links and answers. A role that cannot read a field cannot compare guesses with its fixed value through a document, editor or CSV. Unknown and hidden file columns receive the same treatment.
- No shipping part gains a field. No new login, role, application permission or staff sign-in route. The tests use invented record types and test-only parts. Slice 3 checks existing records before a part can go.

## What enforces it
- The input contract names absent fields, links and choices. A fixed number accepts equivalent decimal notation. Text requires the exact spelling. Required text cannot have a blank fixed value. Stale address components are checked even if the scalar is empty.
- Record, document, import, workflow and program writers use the same rule. Direct stock writers also check the values they change, including reservation quantities, reasons and states, count links, dates, actors and document transitions. A failed write leaves the order, held quantity and available stock unchanged.
- Settlement and invoice writers protect stored currency. A currency still needed by a balance must stay. The invoice test uses the older invoice design. Payments applied to a balance remain protected.
- Migration `0512_program_parts.sql` adds the owner-only `north_star_internal.program_keeps_parts` helper. It checks exact fixed values, omission, null and barred answers against the release pinned by the session. Only postgres can execute it. It tightens the existing `program_act_write`, including the company used to read back state and history. No new grant to an application login.

## Review and evidence
- From `b7c9cc41da` with batch 307. Independent review accepted the stock guards, role checks and SQL at `d7bf719015`. Run 53120145113 regenerated the schema at that commit. The fresh-tenant replay file was byte-identical. The schema changed for two routines and one owner privilege.
- The parts units passed 110 cases and the unit distribution passed seven. Address and direct-update checks passed locally. Checked formatting, lint, 512 migrations, 13 live-target tests, and the manifest at `df950c269b` with 10,425 targets across 881 files.
- At `02680dcacb` run 53117063601 passed stock, bills, program and line-stock-hold-window. At `92be64449d` run 53117270349 passed flow and both record-created workflow tests. A stale map address fixture instead encountered its real connector dependency. The corrected probe uses an old form and leaves the map protection in place.
- Four controls passed in 53117066867. The remaining unit fixture first met an earlier dependency. It now tests that dependency separately. The corrected deliberate break failed as expected and the original passed locally and in 53117767303. The address control passed in 53117273232.
- Runs 53118377917 and 53120154411 passed all six program, role and readback controls. Run 53119418440 passed ten checks. A space in the release-state test part ID caused a schema failure before the eleventh and blocked control 53119425260. The fixture now uses “Releases”.
- Run 53118373843 passed program-app-do and parts-away-program. Run 53120150467 passed the full build, both type checks, doors and program. At `df950c269b`, independent reader read_billing accepted the corrected fixture and snapshot. The stock proof and its deliberate break passed in 53121571666 and 53121574875.

## Integration and limits
- Renumber 0512 beside slices 3 and PARTS-2. Keep the company readback and both database checks if another migration restates this writer. Preserve the field kind, role checks, timings and shared form changes across the join. Confirm both workflow timeout cases with the smaller CHECK-JOIN-2 groups. Full suites and browser checks remain for integration.
- To reproduce, run `test/unit/parts-away-wall.test.ts` and the PostgreSQL files `parts-away-doors`, `parts-away-stock` and `parts-away-program`.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "PARTS-1-SLICE-2", "base": "b7c9cc41dad6f8921b4cb5fd5569f0fdff932925", "head": "df950c269b2849d68ed6c72ebf7cfb3c52da731d",
 "changedPaths": [
  ".github/workflows/ci.yml", "apps/api/src/program-answer.ts", "apps/api/src/program-door.ts", "apps/web/src/address-field.ts", "apps/web/src/document-editor.ts",
  "apps/web/src/refusal-words.ts", "apps/web/src/surface-contract.ts", "apps/web/src/surface-runtime.ts", "apps/web/test/browser/composed-application.spec.ts", "db/migrations/0512_program_parts.sql",
  "db/schema.snapshot.json", "package.json", "packages/canonical-model/src/absent-values.ts", "packages/canonical-model/src/parts-away-schema.ts", "packages/canonical-model/src/parts-away.ts",
  "packages/canonical-model/src/row-writers.ts", "packages/canonical-model/src/run-ends.ts", "packages/compiler/src/unplaced.ts", "packages/postgres-provider/src/absent-row.ts", "packages/postgres-provider/src/billing-generate.ts",
  "packages/postgres-provider/src/booking-capability-executor.ts", "packages/postgres-provider/src/company-moves.ts", "packages/postgres-provider/src/docgen-bill.ts", "packages/postgres-provider/src/docgen-collect.ts", "packages/postgres-provider/src/docgen-time.ts",
  "packages/postgres-provider/src/document-stock-executor.ts", "packages/postgres-provider/src/file-import-jobs.ts", "packages/postgres-provider/src/file-rows.ts", "packages/postgres-provider/src/fulfillment-capability-executor.ts", "packages/postgres-provider/src/fulfillment-lifecycle.ts",
  "packages/postgres-provider/src/inventory-posting-capability-executor.ts", "packages/postgres-provider/src/inventory-posting-service.ts", "packages/postgres-provider/src/line-stock-draft.ts", "packages/postgres-provider/src/line-stock-hold.ts", "packages/postgres-provider/src/line-stock-owed.ts",
  "packages/postgres-provider/src/module-runtime-interpreter.ts", "packages/postgres-provider/src/open-item-capability-executor.ts", "packages/postgres-provider/src/own-equipment-step.ts", "packages/postgres-provider/src/posting-rows.ts", "packages/postgres-provider/src/program-kit-read.ts",
  "packages/postgres-provider/src/purchasing-order-lifecycle.ts", "packages/postgres-provider/src/receiving-capability-executor.ts", "packages/postgres-provider/src/record-file-import.ts", "packages/postgres-provider/src/record-file-read.ts", "packages/postgres-provider/src/record-merge.ts",
  "packages/postgres-provider/src/record-with-lines.ts", "packages/postgres-provider/src/settlement-capability-executor.ts", "packages/postgres-provider/src/stock-count-route.ts", "packages/postgres-provider/src/unit-stock-transfer.ts", "packages/postgres-provider/src/waiting-stock.ts",
  "packages/postgres-provider/src/worked-lines.ts", "packages/postgres-provider/src/workflow-execution.ts", "packages/runtime/src/import-profile/plan.ts", "packages/runtime/src/program-call.ts", "packages/runtime/src/semantic-operation-gateway.ts",
  "packages/runtime/src/semantic-query-gateway.ts", "scripts/run-matrix.sh", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/COMBINED-BUSINESS-1.expected-red.json",
  "test/evidence/CUSTOM-RESERVATION-SOURCE-1.expected-red.json", "test/evidence/PARTS-1-SLICE-2.expected-red.json", "test/helpers/billing-drafts-fixture.ts", "test/helpers/line-stock-world.ts", "test/helpers/parts-away-doors-world.ts",
  "test/helpers/program-door-world.ts", "test/helpers/reachability-producers.ts", "test/helpers/signed-app-world.ts", "test/helpers/unit-part-seconds.json", "test/postgres/fulfillment.test.ts",
  "test/postgres/inventory-backdate-policy.test.ts", "test/postgres/inventory-backup-restore.test.ts", "test/postgres/inventory-posting.test.ts", "test/postgres/inventory-reconciliation.test.ts", "test/postgres/inventory-stock-count.test.ts",
  "test/postgres/joined-work.test.ts", "test/postgres/parts-away-bills.test.ts", "test/postgres/parts-away-doors.test.ts", "test/postgres/parts-away-flow.test.ts", "test/postgres/parts-away-program.test.ts",
  "test/postgres/parts-away-step.test.ts", "test/postgres/parts-away-stock.test.ts", "test/postgres/prices-home-own-records.test.ts", "test/postgres/receivables.test.ts", "test/postgres/starting-values-rights.test.ts",
  "test/unit/parts-away-places.test.ts", "test/unit/parts-away-wall.test.ts"
 ],
 "symbols": [
  {"path": "apps/web/src/address-field.ts", "name": "absentValueFromForm"},
  {"path": "packages/canonical-model/src/absent-values.ts", "name": "judgeAbsent"},
  {"path": "packages/postgres-provider/src/absent-row.ts", "name": "requireAllowedChange"},
  {"path": "packages/postgres-provider/src/absent-row.ts", "name": "absentColumns"}
 ]
}
```

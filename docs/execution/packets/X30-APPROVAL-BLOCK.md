# X30-APPROVAL-BLOCK · approved lifecycle moves and staged changes

Status: STOPPED at Stage 2. Placement with approval off and upgrade of pinned Place order buttons need rulings.
CI tier: pending full

## Stage checkpoints

Stage 1: 7918e6455 — X1-X7, X11 (see the design note). Evidence at that head: https://github.com/rainerp-com/2rain-greenfield/actions/runs/46311277914 , https://github.com/rainerp-com/2rain-greenfield/actions/runs/46311306898 , controls https://github.com/rainerp-com/2rain-greenfield/actions/runs/46311281330 , snapshots https://github.com/rainerp-com/2rain-greenfield/actions/runs/46311284789 (all GREEN).
Stage 2: X13, X15–X18 at `f109f3c6d`. Edge coverage, move and field checks, the shared-header insert race and their original controls are recorded at `26688cdeb`.
Stage 2: X19 option (b), owner ruling. The requester enters the approved move's declared arguments. The decider sees them in the stored review. Consumption requires exactly those arguments and writes the fields with the state change. The PO design assigns its optional supplier reference to Release order.
Stage 2: Generic argument declaration, Customize, scoped review service and transactional writer built at `b9d11cf4c`. The PostgreSQL journey refuses substitution at both decision and consumption, then writes the originally reviewed reference. A compiled PO surface fixture checks that Place can bind only its declared reference. The authored PO, worklist and browser journeys still use the old executor.
Stage 3: not started. Its prerequisite is green rewritten PO journeys.

## Decision needed

A2 makes approval off by default. A4 and X10 preserve entry of an optional supplier reference on Place order. X11 removes the approval declaration when disabled. ADR-0050 §5 closes the resulting ordinary move over record ID and revision.
1. Recommended: keep the current placement interaction. Authorize an ordinary move to accept its explicitly declared fields when the block is off.
2. Keep the ordinary move state-only. A buyer enters the supplier reference on the draft before placing when the block is off.
X19 settles the approval-on contract. Neither option permits substitution after review.
A second STOP is a reproduced CI red. A saved Place order popup pins the previous operation digest. ADR-0079 requires refusal of a changed target, while the archived upgrade journey expects successful replay. It returns `INCOMPATIBLE_TYPE` for `purchase_order_release`. Decide whether the upgrade explicitly rebinds the saved reference into review or refuses until the tenant rebinds it. The PostgreSQL test still asserts successful replay and failed again on full CI: https://github.com/rainerp-com/2rain-greenfield/actions/runs/46552073862/job/142318236581 .

## Evidence and remaining scope

- X1–X8 and X15–X19 controls are in `test/evidence/X30-APPROVAL-BLOCK.expected-red.json`. X19 binds the argument digest in the consuming UPDATE. A changed argument leaves the decision available.
- Merge `caa4212f7` has main `394b21a4a` as its second parent. Migration 0105 follows 0104. Operation floors are 31 (move approval), 32 (capability moves), and 33 (reviewed arguments). Both newly merged machine writers check the transition inside the writing transaction: open items (`89eae2fbe`) and declared stock documents (`784886d69`).
- Archived readers on the composed PO release must refuse at its declared capability-move floor. The exact-refusal pins, the move-only release rule loader, the X19 language coverage and the stable family of pre-existing reader rungs were corrected after full run https://github.com/rainerp-com/2rain-greenfield/actions/runs/46549636470 . Stock-count and stock-issue fixtures isolate their reader floors; all five checks passed: https://github.com/rainerp-com/2rain-greenfield/actions/runs/46551843333 . At `ada7beb06` the line-fill and cost-object tests isolate their readers and the popup test binds its historical button on its own base: https://github.com/rainerp-com/2rain-greenfield/actions/runs/46554310201 . Targeted evidence: https://github.com/rainerp-com/2rain-greenfield/actions/runs/46550269686 , https://github.com/rainerp-com/2rain-greenfield/actions/runs/46550276478 , https://github.com/rainerp-com/2rain-greenfield/actions/runs/46550479077 , https://github.com/rainerp-com/2rain-greenfield/actions/runs/46550620685 .
- X19 checkpoint PostgreSQL and architecture: https://github.com/rainerp-com/2rain-greenfield/actions/runs/46545814235 . Merged X30 and live-target: https://github.com/rainerp-com/2rain-greenfield/actions/runs/46548458458 . The stock-document writer was fixed and retested in https://github.com/rainerp-com/2rain-greenfield/actions/runs/46549524575 . The earlier merge exposed the open-item writer and an out-of-order test script. The writer census and repository hygiene passed after both fixes in https://github.com/rainerp-com/2rain-greenfield/actions/runs/46547571716 .
- Re-pointed `line-totals-s1-create-only-update` at the compiler's new writable-field predicate. It still removes create-only protection only from updates. All eleven controls passed on the merged code: https://github.com/rainerp-com/2rain-greenfield/actions/runs/46548511315 . End-of-code controls: https://github.com/rainerp-com/2rain-greenfield/actions/runs/46551944601 .
- CI-generated snapshots: https://github.com/rainerp-com/2rain-greenfield/actions/runs/46548466288 . Both regenerated snapshots match the merged tree byte for byte. Tenant completeness: https://github.com/rainerp-com/2rain-greenfield/actions/runs/46548499114.
- Local: build and test TypeScript and touched-file ESLint passed before the final test-fixture correction. The earlier nine-file unit run passed 226/226. All three corrected files passed in the linked CI run. Final full CI is dispatched on the record commit.
- Remaining Stage 2: wire the PO move and staged amendment through declared operations with self-approval enabled, preserve the receipt floor and replay trust IDs, port X10's evidence, and carry stored approval-on through upgrade (X12). Stage 3 still owes the pending-row refusal, legacy deletion and baseline lowering.
- Before first tenant: linked-record dependencies in the approval image (X7), request-time guard UX (X13), and the remaining first-party capability declarations. The consume-time guard is binding.

## Test it yourself

Run `node --import tsx --test test/unit/x30-approval-block.test.ts test/unit/canonical-model/surface-composition.test.ts`. The move accepts its own declared field and the fixture refuses an undeclared Place argument. In the linked X30 PostgreSQL run, open “a move writes only its reviewed arguments (X19)” to inspect the transactional assertions.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "X30-APPROVAL-BLOCK",
  "base": "394b21a4a4276297cdd1dd5187a5b65c9645185c",
  "head": "81e2373e8fa14d932b18c8081baa9f574d57271d",
  "changedPaths": [
    "apps/web/release/app.authored.json", "apps/web/release/app.compiled.json", "db/migrations/0105_record_move_approvals.sql", "db/schema.snapshot.json", "package.json",
    "packages/canonical-model/src/capability-moves.ts", "packages/canonical-model/src/index.ts", "packages/canonical-model/src/move-approval.ts", "packages/canonical-model/src/normalize.ts", "packages/canonical-model/src/reader-rungs.ts",
    "packages/canonical-model/src/schemas.ts", "packages/canonical-model/src/surface-composition.ts", "packages/compiler/src/compiler.ts", "packages/compiler/src/move-approvals.ts", "packages/compiler/src/projections.ts",
    "packages/compiler/src/verification.ts", "packages/compiler/src/workflows.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/apply.ts", "packages/customization/src/apply/approval.ts",
    "packages/customization/src/patch.ts", "packages/customization/src/upgrade-diagnostics.ts", "packages/domain/src/purchasing/approvals.ts", "packages/domain/src/purchasing/definition.ts", "packages/postgres-provider/src/current-policy.ts",
    "packages/postgres-provider/src/document-stock-executor.ts", "packages/postgres-provider/src/document-stock.ts", "packages/postgres-provider/src/fulfillment-lifecycle.ts", "packages/postgres-provider/src/inventory-posting-service.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts",
    "packages/postgres-provider/src/move-approval-service.ts", "packages/postgres-provider/src/move-approval.ts", "packages/postgres-provider/src/open-item-capability-executor.ts", "packages/postgres-provider/src/purchase-order-approval-executor.ts", "packages/postgres-provider/src/purchasing-order-lifecycle.ts",
    "packages/postgres-provider/src/receiving-order-capability.ts", "packages/postgres-provider/src/record-state-move.ts", "packages/postgres-provider/src/release-repository.ts", "packages/postgres-provider/src/release-verification-service.ts", "packages/postgres-provider/src/request-runtime-view-service.ts",
    "packages/postgres-provider/src/settlement-capability-executor.ts", "packages/runtime/src/semantic-operation-gateway.ts", "scripts/renumber-rungs.mjs", "test/agent/build-eval-cases.ts", "test/architecture/expected-red-live-target.test.ts",
    "test/architecture/record-state-writers.test.ts", "test/architecture/repository-hygiene.test.ts", "test/architecture/tenant-completeness.manifest.json", "test/architecture/x30-line-writer-header-lock.test.ts", "test/compiler/booking-commitments.test.ts",
    "test/compiler/document-posting.test.ts", "test/evidence/LINE-TOTALS-s1.expected-red.json", "test/evidence/X30-APPROVAL-BLOCK.expected-red.json", "test/fixtures/g2/language-conformance/coverage-decisions.json", "test/fixtures/g2/language-conformance/decisions/X30-APPROVAL-BLOCK.json",
    "test/helpers/application-before-stock-count-workflow.ts", "test/helpers/date-maths-fixture.ts", "test/helpers/derived-chains-fixture.ts", "test/helpers/document-stock-fixture.ts", "test/helpers/filtered-aggregates-fixture.ts",
    "test/helpers/line-totals-fixture.ts", "test/helpers/reachability-producers.ts", "test/helpers/report-analysis-case.ts", "test/helpers/without-capability-moves.ts", "test/postgres/billing-terms-cycle-journeys.test.ts",
    "test/postgres/document-templates.test.ts", "test/postgres/inventory-posting.test.ts", "test/postgres/line-logical-fields.test.ts", "test/postgres/logical-fields.test.ts", "test/postgres/planner-map.test.ts",
    "test/postgres/presentation-list.test.ts", "test/postgres/report-company-reader-bytes.test.ts", "test/postgres/report-company-reader-invoice-report.test.ts", "test/postgres/request-runtime-view.test.ts", "test/postgres/x30-approval-block.test.ts",
    "test/unit/canonical-model/surface-composition.test.ts", "test/unit/customization-upgrade.test.ts", "test/unit/customization.test.ts", "test/unit/field-validation.test.ts", "test/unit/formula-validation.test.ts",
    "test/unit/line-fill.test.ts", "test/unit/line-rows.test.ts", "test/unit/open-item-posting-customize.test.ts", "test/unit/purchasing-definition.test.ts", "test/unit/x30-approval-block.test.ts",
    "test/unit/x30-capability-moves.test.ts"
  ],
  "symbols": [
    {
      "path": "packages/postgres-provider/src/move-approval-service.ts",
      "name": "PostgresMoveApprovalService"
    },
    {
      "path": "packages/postgres-provider/src/record-state-move.ts",
      "name": "assertRecordStateMove"
    },
    {
      "path": "packages/postgres-provider/src/module-runtime-interpreter.ts",
      "name": "transitionRecordState"
    }
  ]
}
```

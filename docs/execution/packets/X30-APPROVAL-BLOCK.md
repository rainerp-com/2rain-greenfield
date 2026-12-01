# X30-APPROVAL-BLOCK · approved lifecycle moves and staged changes

Status: STOPPED at Stage 2 on the X12 upgrade decision below.
CI tier: pending full

## Stage checkpoints

Stage 1: `7918e6455`. X1–X7 and X11 cover authorization, revision images, exact consumption, Customize and atomic changes. [PostgreSQL](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46311277914) · [Controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46311281330).
Stage 2: X13 and X15–X19 bind the guard, capability edge, field bound and reviewed arguments at consumption. The generic move rejects substituted arguments and writes the originally reviewed reference. [X30 PostgreSQL](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46581601051).
Stage 2, R1: `d52e6b36c` was the first commit of this continuation and was pushed separately. ADR-0050 permits an ordinary move's declared fields under header validation, including the supplier reference. Turning the block off retains the declaration. [PostgreSQL](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46579605855).
Stage 2, R2: archived popup replay verifies the exact historical Place order contract and its successor with the declared capability edge, then checks every retained input binding. The saved “Send to vendor” journey passes. Production placement and its review still use the legacy executor. R2's final review handoff remains open. [Archived upgrade](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46579305676).
Stage 2, X4/X9: existing-line writers take the line before the header. The new approved-value operation invokes the receiving writer in the update transaction. Buyer refusal, receipt-floor rollback, receiving during review and four identical trust IDs on retry are asserted. The current worklist remains legacy. [PO journey](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46582001001).
Stage 3: pending Stage 2's production placement, amendment worklist, X10 journeys and X12. The three legacy entities, pending-row refusal, executor removal and baseline reduction have not shipped.

## Decisions needed

1. X12. A change to the stored approval switch alters neither release ID. Migration 0032 admits one immutable upgrade candidate for that source/base pair. A candidate drafted with approval off can be stale before activation. Recommend freezing the legacy switch from upgrade draft through activation and allowing later changes in Customize. Alternatively, keep the switch editable, invalidate stale drafts and include the settings revision in upgrade identity. The first-party placement switch depends on this ruling.
2. Stage 3. The storage planner returns `COMPILER_STORAGE_TRANSITION_UNSUPPORTED` independently for removal of `purchase_order_approval`, `purchase_order_amendment` and `purchasing_settings`. ADR-0066 requires a fresh baseline after that refusal. The archived button journey asserts activation in the original database. Recommend proving in-place carryforward at Stage 2, then a pending-row refusal and fresh baseline at Stage 3. Preserving that same final in-place upgrade instead requires retaining the storage declarations.

## Gates

- The previously failing Calendar and Map/report probes now start from an application their predecessors can open. Input-tax isolates its exact operation floor. The original loaded/refusal and exact-version assertions pass. [Three regression tests](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46583719017).
- Integrated main `b3b23c0cc`. Migration 0110 follows 0109. Operation readers 34–38 cover approval, capability edges, reviewed arguments, ordinary declared arguments and staged writers. [CI snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46582662866).
- X30's mutation controls include receipt-floor enforcement on an approved line amendment. The linked batch includes the three affected controls for create-only updates, validation veto and transition guards. [Controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46583024178) · [Merged PostgreSQL and live-target](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46582701396).
- [Full run on ef5f875eb](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46584489693) exposed a historical fixture carrying two new permissions, a stock root and import reader measured on a changed base, and a critical ESLint dependency advisory. The archived fixture now omits the two deciders, the original root and exact import floor remain pinned, and cross-spawn 7.1.0 clears the advisory. [Archived drafts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46585496477) · [Compiler fixtures](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46586656965).
- The [next full run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46586779514) passed the earlier failures and exposed an outdated operation census. The new receiving operation is explicitly counted and classified. The agent reads the related receipt lines. The update-invariant probe tracks the shared update/arguments branch and the 14 rendered release hashes changed, preserving every other expected byte. [Census](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46588859224) · [Integration](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46589242899) · [Invariant control](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46589247580) · [Agent coverage](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46589490395).
- [Run on 3d5631fcc](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46591645167) passed quality, browser and all 88 commercial assertions, then hit the commercial runner’s 30-minute limit before evidence upload. The measured 454-second X30 journey now runs alone on shard 26. Booking serving moves to shard 23 (416 seconds combined of 480 budgeted). The 30-minute limit, test bodies and executed-file requirement are intact.
- Before first tenant: linked-record dependencies in the approval image (X7), request-time guard UX (X13) and remaining first-party capability declarations. The consume-time guard is binding.

## Test it yourself

Run `node --import tsx --test test/unit/x30-approval-block.test.ts test/unit/canonical-model/surface-composition.test.ts`. The cases exercise Customize and Place order with the block on and off. In the PO journey above, open the purchase-approvals job to inspect the receipt-floor and replay assertions.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "X30-APPROVAL-BLOCK",
  "base": "b3b23c0ccf2c637c86d1d32c068e31a8a893ea2d",
  "head": "d189d826882baf0ccc80c8bceeb38bf782dafa0d",
  "changedPaths": [
    "apps/web/release/app.authored.json", "apps/web/release/app.compiled.json", "apps/web/release/current-policy-bindings.json", "db/migrations/0110_record_move_approvals.sql", "db/schema.snapshot.json", "docs/architecture/posting-kernel-guarantees.md",
    "docs/decisions/ADR-0050-the-record-transition-carrier.md", "docs/design-notes/X30-APPROVAL-BLOCK.md", "docs/execution/packets/X30-APPROVAL-BLOCK.md", "package.json", "packages/canonical-model/src/capability-moves.ts", "packages/canonical-model/src/index.ts",
    "packages/canonical-model/src/move-approval.ts", "packages/canonical-model/src/normalize.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/canonical-model/src/schemas.ts", "packages/canonical-model/src/surface-composition.ts", "packages/compiler/src/compiler.ts",
    "packages/compiler/src/move-approvals.ts", "packages/compiler/src/projections.ts", "packages/compiler/src/verification.ts", "packages/compiler/src/workflows.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/apply.ts",
    "packages/customization/src/apply/approval.ts", "packages/customization/src/patch.ts", "packages/customization/src/popup-revision.ts", "packages/customization/src/upgrade-diagnostics.ts", "packages/customization/src/upgrade-replay.ts", "packages/domain/src/app/capability-children.ts",
    "packages/domain/src/purchasing/approvals.ts", "packages/domain/src/purchasing/definition.ts", "packages/postgres-provider/src/capability-operation-executor-factory.ts", "packages/postgres-provider/src/composed-application-runtime.ts", "packages/postgres-provider/src/current-policy.ts", "packages/postgres-provider/src/document-stock-executor.ts",
    "packages/postgres-provider/src/document-stock.ts", "packages/postgres-provider/src/fulfillment-lifecycle.ts", "packages/postgres-provider/src/goods-receipt.ts", "packages/postgres-provider/src/inventory-posting-service.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "packages/postgres-provider/src/move-approval-service.ts",
    "packages/postgres-provider/src/move-approval.ts", "packages/postgres-provider/src/open-item-capability-executor.ts", "packages/postgres-provider/src/purchase-order-approval-executor.ts", "packages/postgres-provider/src/purchasing-order-lifecycle.ts", "packages/postgres-provider/src/receiving-capability-executor.ts", "packages/postgres-provider/src/receiving-order-capability.ts",
    "packages/postgres-provider/src/record-state-move.ts", "packages/postgres-provider/src/release-repository.ts", "packages/postgres-provider/src/release-verification-service.ts", "packages/postgres-provider/src/request-runtime-view-service.ts", "packages/postgres-provider/src/serving-gateways.ts", "packages/postgres-provider/src/settlement-capability-executor.ts",
    "packages/runtime/src/date-time-working-company.ts", "packages/runtime/src/semantic-operation-gateway.ts", "pnpm-lock.yaml", "pnpm-workspace.yaml", "scripts/renumber-rungs.mjs", "test/agent/build-eval-cases.ts",
    "test/architecture/expected-red-live-target.test.ts", "test/architecture/record-state-writers.test.ts", "test/architecture/repository-hygiene.test.ts", "test/architecture/tenant-completeness.manifest.json", "test/architecture/x30-line-writer-header-lock.test.ts", "test/compiler/booking-commitments.test.ts",
    "test/compiler/document-posting.test.ts", "test/compiler/reversibility-census.test.ts", "test/evidence/CUSTOMIZE-3.expected-red.json", "test/evidence/LINE-TOTALS-s1.expected-red.json", "test/evidence/X3-GUARDED-MOVES.expected-red.json", "test/evidence/X30-APPROVAL-BLOCK.expected-red.json",
    "test/fixtures/g2/language-conformance/coverage-decisions.json", "test/fixtures/g2/language-conformance/decisions/X30-APPROVAL-BLOCK.json", "test/fixtures/section-blocks-s1/golden-renders.json", "test/helpers/application-before-stock-count-workflow.ts", "test/helpers/date-maths-fixture.ts", "test/helpers/derived-chains-fixture.ts",
    "test/helpers/document-stock-fixture.ts", "test/helpers/filtered-aggregates-fixture.ts", "test/helpers/line-totals-fixture.ts", "test/helpers/reachability-producers.ts", "test/helpers/record-import-fixture.ts", "test/helpers/report-analysis-case.ts",
    "test/helpers/reports-preceding-release.ts", "test/helpers/without-capability-moves.ts", "test/integration/module-write-invariants.test.ts", "test/postgres/billing-terms-cycle-journeys.test.ts", "test/postgres/booking-serving.test.ts", "test/postgres/document-templates.test.ts",
    "test/postgres/inventory-posting.test.ts", "test/postgres/line-logical-fields.test.ts", "test/postgres/link-grouped-views.test.ts", "test/postgres/logical-fields.test.ts", "test/postgres/planner-map.test.ts", "test/postgres/presentation-list.test.ts",
    "test/postgres/purchase-approvals.test.ts", "test/postgres/report-company-reader-bytes.test.ts", "test/postgres/report-company-reader-invoice-report.test.ts", "test/postgres/request-runtime-view.test.ts", "test/postgres/x30-approval-block.test.ts", "test/unit/canonical-model/surface-composition.test.ts",
    "test/unit/customization-upgrade.test.ts", "test/unit/customization.test.ts", "test/unit/field-validation.test.ts", "test/unit/formula-validation.test.ts", "test/unit/inventory-definition.test.ts", "test/unit/line-fill.test.ts",
    "test/unit/line-rows.test.ts", "test/unit/open-item-posting-customize.test.ts", "test/unit/purchasing-definition.test.ts", "test/unit/x30-approval-block.test.ts", "test/unit/x30-capability-moves.test.ts"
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

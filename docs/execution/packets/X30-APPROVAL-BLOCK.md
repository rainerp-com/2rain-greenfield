# X30-APPROVAL-BLOCK · approved lifecycle moves and staged changes

Status: BUILT
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46684088795

## Stage checkpoints

- Stage 1 built at `7918e6455`. X1–X7 and X11 cover authority, revision images, exact consumption, Customize and atomic changes. [PostgreSQL](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46311277914) · [Controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46311281330).
- Stage 2 built and proven in place at `5716a6560`. The archived button retains its input bindings through upgrade, production review and placement. R1 preserves declared placement inputs with approval off. X10 covers buyer and manager permissions, approval and decline, immediate and approved amendments, the receipt floor and trust IDs on retry. [Archived upgrade](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46606840895/job/142501790873) · [X10 purchase order journey](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46606840895/job/142501790896).
- Stage 3 built at `d31ef0dcb`. The re-baselined release omits the three legacy approval entities and their named executor. Migration 0113 refuses either pending request family and preserves existing rows. The first-party name baseline is lowered. [Pending-row refusal](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46608592085/job/142507755386) · [Final purchase order journey](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46608592085/job/142507755443).

## Owner rulings

- X12 freezes legacy switch edits from upgrade draft through activation. The setting transaction rolls back and reports the freeze. After activation the setting is editable in Customize.
- Stage 3 uses ADR-0066 after the Stage 2 in-place proof. The planner refused all three entity removals. The pre-tenant release lineage now starts from the release without those entities.
- ADR-0050 amendment read applied: pinned keys are checked before normalization, protected fields are refused at compile time, stored-company policy and exact replay are verified through the gateway, header rules validate proposed changes, and decisions bind the exact transition and resolved date/time values under the release fence.

## Gates

- ADR-0050 focused files and full CI passed at `9be779150`. Ten controls passed in the original batches. Two corrected controls passed at `e241ab7a6`. [Files](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46684088502) · [Admission and validation](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46684088114) · [Scope and replay](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46684088456) · [Decision binding](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46684089389) · [Corrected kill lists](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46702205638) · [Schema snapshot](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46668805927).
- Re-merged `origin/main` at `b3b23c0cc`. Migrations 0110–0113 and operation readers 34–38 are gapless. [Both schema snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46625802077).
- The earlier Stage 3 matrix exposed fixtures that still compiled retired PO storage. Archived byte comparisons use the pre-reset compiler and live refusals use compatible fixtures, including the cross-module receipt count. The byte-envelope benchmark retains its original budget. [X10 browser journey](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46621263328/job/142551616261).
- Controls cover decision identity, arguments, rights, release and record images, the staged receipt floor, and each pending legacy family. `expected-red-live-target` checks live definitions. All twenty affected and receipt controls killed their mutations and passed restored. [Controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46615283793) · [Decision bindings](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46615283813) · [Writer controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46615285693) · [Approval and floor controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46615284417) · [Receipt and retirement controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46615286840).
- The draft editor regression cases exercise the declared PO transition. The approval-off receiving browser journey exercises quantity, posting, correction, reversal and close remainder. The planner reads the receipt references for both line quantity actions.
- Before first tenant, X7 linked-record dependencies and X13 request-time guard feedback remain open. The consume-time guard is binding and tested.

## Test it yourself

Run `node --import tsx --test test/unit/x30-approval-block.test.ts` to check the compiler's field protection and the retained allowlist when approval is enabled. The linked PostgreSQL file run shows the gateway refusals and exact replay. The Stage 2 journey shows Place order and the amendment floor. The Stage 3 purchase order ending job shows both migration refusals.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "X30-APPROVAL-BLOCK",
  "base": "b3b23c0ccf2c637c86d1d32c068e31a8a893ea2d",
  "head": "e241ab7a661a5033c5cf7a31ca49c3f236611123",
  "changedPaths": [
    "apps/api/src/composition-root.ts", "apps/api/src/erp-capabilities.ts", "apps/api/src/pilot-composition-root.ts", "apps/web/release/app.authored.json", "apps/web/release/app.compiled.json", "apps/web/release/current-policy-bindings.json", "apps/web/src/app-server.ts", "apps/web/src/document-editor.ts",
    "apps/web/src/receiving-section.ts", "apps/web/src/surface-composition.ts", "apps/web/src/surface-runtime.ts", "apps/web/test/browser/composed-application.spec.ts", "apps/web/test/browser/purchase-approvals.spec.ts", "apps/web/test/browser/receiving.composed-application.spec.ts", "apps/web/test/surface-runtime-contract.test.ts", "db/migrations/0110_record_move_approvals.sql",
    "db/migrations/0111_record_approval_worklist.sql", "db/migrations/0112_legacy_approval_upgrade_freeze.sql", "db/migrations/0113_refuse_pending_legacy_approvals.sql", "db/schema.snapshot.json", "docs/architecture/posting-kernel-guarantees.md", "docs/decisions/ADR-0050-the-record-transition-carrier.md", "docs/design-notes/X30-APPROVAL-BLOCK.md", "docs/execution/packets/X30-APPROVAL-BLOCK.md",
    "docs/operations/compiler-slos.md", "package.json", "packages/canonical-model/src/capability-moves.ts", "packages/canonical-model/src/date-time-field.ts", "packages/canonical-model/src/index.ts", "packages/canonical-model/src/move-approval.ts", "packages/canonical-model/src/normalize.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/canonical-model/src/schemas.ts",
    "packages/canonical-model/src/surface-composition.ts", "packages/canonical-model/src/surface-workspace.ts", "packages/compiler/src/compiler.ts", "packages/compiler/src/conformance.ts", "packages/compiler/src/move-approvals.ts", "packages/compiler/src/projections.ts", "packages/compiler/src/verification.ts", "packages/compiler/src/workflows.ts",
    "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/apply.ts", "packages/customization/src/apply/approval.ts", "packages/customization/src/patch.ts", "packages/customization/src/popup-revision.ts", "packages/customization/src/upgrade-diagnostics.ts", "packages/customization/src/upgrade-replay.ts", "packages/domain/src/app/builder.ts",
    "packages/domain/src/app/capability-children.ts", "packages/domain/src/app/list-declarations.ts", "packages/domain/src/app/order-entry.ts", "packages/domain/src/inventory/contracts.ts", "packages/domain/src/purchasing/approval-arguments.ts", "packages/domain/src/purchasing/approval-workspace.ts", "packages/domain/src/purchasing/approvals.ts", "packages/domain/src/purchasing/definition.ts",
    "packages/domain/src/purchasing/workspace.ts", "packages/operations-agent/src/session.ts", "packages/postgres-provider/package.json", "packages/postgres-provider/src/capability-operation-executor-factory.ts", "packages/postgres-provider/src/commercial-read-model.ts", "packages/postgres-provider/src/composed-application-runtime.ts", "packages/postgres-provider/src/current-policy.ts", "packages/postgres-provider/src/document-stock-executor.ts",
    "packages/postgres-provider/src/document-stock.ts", "packages/postgres-provider/src/fulfillment-lifecycle.ts", "packages/postgres-provider/src/goods-receipt.ts", "packages/postgres-provider/src/inventory-posting-service.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "packages/postgres-provider/src/move-approval-service.ts", "packages/postgres-provider/src/move-approval.ts", "packages/postgres-provider/src/open-item-capability-executor.ts",
    "packages/postgres-provider/src/purchase-order-approval-executor.ts", "packages/postgres-provider/src/purchase-order-approval.ts", "packages/postgres-provider/src/purchasing-order-lifecycle.ts", "packages/postgres-provider/src/receiving-capability-executor.ts", "packages/postgres-provider/src/receiving-order-capability.ts", "packages/postgres-provider/src/record-state-move.ts", "packages/postgres-provider/src/release-repository.ts", "packages/postgres-provider/src/release-verification-service.ts",
    "packages/postgres-provider/src/request-runtime-view-service.ts", "packages/postgres-provider/src/serving-gateways.ts", "packages/postgres-provider/src/settlement-capability-executor.ts", "packages/runtime/src/date-time-working-company.ts", "packages/runtime/src/record-approvals.ts", "packages/runtime/src/semantic-operation-gateway.ts", "pnpm-lock.yaml", "pnpm-workspace.yaml",
    "scripts/renumber-rungs.mjs", "test/agent/assistant-endpoint.test.ts", "test/agent/build-eval-cases.ts", "test/agent/business-map.test.ts", "test/agent/dev-tasks.ts", "test/architecture/expected-red-live-target.test.ts", "test/architecture/first-party-names.baseline.json", "test/architecture/ledger-journal-core.test.ts",
    "test/architecture/module-press-law.test.ts", "test/architecture/record-creation-writers.test.ts", "test/architecture/record-state-writers.test.ts", "test/architecture/repository-hygiene.test.ts", "test/architecture/surface-grammar-conformance.baseline.ts", "test/architecture/surface-grammar-conformance.test.ts", "test/architecture/tenant-completeness.manifest.json", "test/architecture/x30-line-writer-header-lock.test.ts",
    "test/compiler/booking-commitments.test.ts", "test/compiler/document-posting.test.ts", "test/compiler/inventory-contract.release.golden.json", "test/compiler/report-company-access.test.ts", "test/compiler/reversibility-census.test.ts", "test/evidence/CUSTOMIZE-3.expected-red.json", "test/evidence/LINE-TOTALS-s1.expected-red.json", "test/evidence/UPGRADE-1.expected-red.json",
    "test/evidence/X3-GUARDED-MOVES.expected-red.json", "test/evidence/X30-APPROVAL-BLOCK.expected-red.json", "test/fixtures/g1/compiler/package-byte-envelope.authored.json", "test/fixtures/g2/language-conformance/coverage-decisions.json", "test/fixtures/g2/language-conformance/decisions/X30-APPROVAL-BLOCK.json", "test/fixtures/section-blocks-s1/golden-renders.json", "test/helpers/application-before-stock-count-workflow.ts", "test/helpers/archived-customization-runtime.ts",
    "test/helpers/archived-runtime-process.ts", "test/helpers/billing-terms-suite.ts", "test/helpers/composed-application-suite.ts", "test/helpers/customization-fixture.ts", "test/helpers/date-maths-fixture.ts", "test/helpers/derived-chains-fixture.ts", "test/helpers/document-stock-fixture.ts", "test/helpers/filtered-aggregates-fixture.ts",
    "test/helpers/generate-fresh-tenant-full-replay-schema.ts", "test/helpers/line-totals-fixture.ts", "test/helpers/order-entry-fixture.ts", "test/helpers/reachability-producers.ts", "test/helpers/record-import-fixture.ts", "test/helpers/record-template-library.ts", "test/helpers/record-template-reader.ts", "test/helpers/report-analysis-case.ts",
    "test/helpers/reports-preceding-release.ts", "test/helpers/verified-fixture-release.ts", "test/helpers/without-capability-moves.ts", "test/helpers/workflow-trigger-reader.ts", "test/integration/module-write-invariants.test.ts", "test/integration/surface-data-binding.test.ts", "test/postgres/agent-tasks.test.ts", "test/postgres/billing-terms-compiler.test.ts",
    "test/postgres/billing-terms-cycle-journeys.test.ts", "test/postgres/booking-serving.test.ts", "test/postgres/calendar-view.test.ts", "test/postgres/customization-boot-and-record-upgrade.test.ts", "test/postgres/customization-live-approval-and-owner.test.ts", "test/postgres/customization-live-draft-and-purchase-order.test.ts", "test/postgres/customization-validation-literal.test.ts", "test/postgres/customization-validation-record-button.test.ts",
    "test/postgres/customization-world.test.ts", "test/postgres/date-time-field-preceding-and-ceiling.test.ts", "test/postgres/document-tax-issue.test.ts", "test/postgres/document-templates.test.ts", "test/postgres/filtered-aggregates.test.ts", "test/postgres/fresh-tenant-full-replay-schema.snapshot.json", "test/postgres/inventory-posting.test.ts", "test/postgres/line-logical-fields.test.ts",
    "test/postgres/link-grouped-views.test.ts", "test/postgres/logical-fields.test.ts", "test/postgres/open-item-posting.test.ts", "test/postgres/open-items.test.ts", "test/postgres/planner-map.test.ts", "test/postgres/presentation-list.test.ts", "test/postgres/purchase-approvals.test.ts", "test/postgres/purchase-order-ending.test.ts",
    "test/postgres/receiving-authorization.test.ts", "test/postgres/report-admission.test.ts", "test/postgres/report-company-reader-bytes.test.ts", "test/postgres/report-company-reader-invoice-report.test.ts", "test/postgres/request-runtime-view.test.ts", "test/postgres/workflow-record-created-occurrences.test.ts", "test/postgres/x30-approval-block.test.ts", "test/unit/canonical-model/surface-composition.test.ts",
    "test/unit/canonical-model/surface-list.test.ts", "test/unit/customization-board.test.ts", "test/unit/customization-upgrade.test.ts", "test/unit/customization.test.ts", "test/unit/date-time-field.test.ts", "test/unit/field-validation.test.ts", "test/unit/formula-validation.test.ts", "test/unit/inventory-definition.test.ts",
    "test/unit/line-fill.test.ts", "test/unit/line-logical-field.test.ts", "test/unit/line-rows.test.ts", "test/unit/logical-field.test.ts", "test/unit/open-item-posting-customize.test.ts", "test/unit/purchasing-definition.test.ts", "test/unit/workspace-contract.test.ts", "test/unit/x30-approval-block.test.ts",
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

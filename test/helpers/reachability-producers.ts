import {
  ciShardJobs,
  readGeneralShards,
} from '../../scripts/postgres-shards.mjs';
import {
  postgresGeneralShardNumbers,
  postgresSuiteFiles,
} from './postgres-suites.js';

export type ReachabilityRunner = 'node:test' | 'playwright';

export interface ReachabilityProducer {
  readonly id: string;
  readonly runner: ReachabilityRunner;
  readonly command: string;
  readonly argv: readonly string[];
  readonly ciJob: string;
  readonly ciInvocation: string;
  readonly evidencePath: string;
  readonly rawEvidencePath?: string;
  readonly invocationEvidencePath?: string;
  readonly implementation:
    | {
        readonly kind: 'script';
        readonly manifestPath: 'package.json' | 'apps/web/package.json';
        readonly script: string;
      }
    | { readonly kind: 'helper'; readonly sourcePath: string };
}

export const observabilityTestFiles = [
  'test/unit/observability.test.ts',
  'test/integration/observability-ci-contract.test.ts',
  'test/postgres/observability-health.test.ts',
] as const;

const shardJobs = new Map(
  ciShardJobs(readGeneralShards(process.cwd())).flatMap(({ job, shards }) =>
    shards.map((number) => [number, job] as const),
  ),
);

export const reachabilityProducers = [
  // CI-SPEED-4: the unit suite runs as parts, one ci.yml `unit` matrix job
  // each. The lists are generated: scripts/unit-parts.mjs places a new file in
  // the lightest part (`node scripts/regen-shared.mjs`); test:unit:core runs
  // every part in one command.
  nodeProducer('unit-1', 'unit', 'test:unit:core:1', [
    'test/unit/customization.test.ts',
    'test/unit/logical-field.test.ts',
    'test/unit/customer-credit-refund.test.ts',
    'test/unit/calculations-joint.test.ts',
    'test/unit/surface-presentation.test.ts',
    'test/unit/line-stock-customize.test.ts',
    'test/unit/g16-linked-reads-s2.test.ts',
    'test/unit/booking-slot-ui.test.ts',
    'test/unit/line-totals.test.ts',
    'test/unit/time-clock-customize.test.ts',
    'test/unit/linked-step-move.test.ts',
    'test/unit/workflow-conditions.test.ts',
    'test/unit/workspace-contract.test.ts',
    'test/unit/reservation-line-read.test.ts',
    'test/unit/customization-sandbox-step-cache.test.ts',
    'test/unit/rated-sources.test.ts',
    'test/unit/customization-booking-set.test.ts',
    'test/unit/dispatch-exact-set.test.ts',
    'test/unit/ledger-dimensions.test.ts',
    'test/unit/dev-environment.test.ts',
    'test/unit/signature-slot-admission.test.ts',
    'test/unit/link-set-dependents.test.ts',
    'test/unit/staff-services.test.ts',
    'test/unit/reservation-place-figures.test.ts',
    'test/unit/billable-sources-customize.test.ts',
    'test/unit/derived-chains.test.ts',
    'test/unit/line-pricing.test.ts',
    'test/unit/reservation-order-line.test.ts',
    'test/unit/customization-two-stage-draft.test.ts',
    'test/unit/filtered-aggregates.test.ts',
    'test/unit/posted-freeze.test.ts',
    'test/unit/structure.test.ts',
    'test/unit/unique-scope.test.ts',
    'test/unit/catalog-extras.test.ts',
    'test/unit/date-maths.test.ts',
    'test/unit/record-import-task.test.ts',
    'test/unit/cancel-effects.test.ts',
    'test/unit/canonical-model/surface-composition.test.ts',
    'test/unit/customization-ai-draft-slice2.test.ts',
    'test/unit/document-from-source.test.ts',
    'test/unit/line-stock-hold.test.ts',
    'test/unit/universal-calculations.test.ts',
    'test/unit/canonical-model/negative-contracts.test.ts',
    'test/unit/document-template-draft.test.ts',
    'test/unit/location-definition.test.ts',
    'test/unit/viewer-filters.test.ts',
    'test/unit/acct-doc-baseline.test.ts',
    'test/unit/ai-import-corpus.test.ts',
    'test/unit/canonical-model/compile-perf-equivalence.test.ts',
    'test/unit/canonical-model/predicate-admission.test.ts',
    'test/unit/cca-pool.test.ts',
    'test/unit/close-fixture-app.test.ts',
    'test/unit/connector-transport.test.ts',
    'test/unit/date-maths-member.test.ts',
    'test/unit/fab-gaps-2.test.ts',
    'test/unit/fixed-asset-review.test.ts',
    'test/unit/intercompany-review.test.ts',
    'test/unit/inventory-valuation.test.ts',
    'test/unit/ledger-posting-coverage.test.ts',
    'test/unit/map-imagery.test.ts',
    'test/unit/merge-queue.test.ts',
    'test/unit/observability.test.ts',
    'test/unit/prepared-template.test.ts',
    'test/unit/published-stock-access-read.test.ts',
    'test/unit/query-catalog-memo.test.ts',
    'test/unit/receipt-issue-stage.test.ts',
    'test/unit/record-import-csv.test.ts',
    'test/unit/record-writer-request-key.test.ts',
    'test/unit/report-pivot.test.ts',
    'test/unit/reverse-on-surface.test.ts',
    'test/unit/signature-receipt.test.ts',
    'test/unit/staff-activation-failure-text.test.ts',
    'test/unit/tax-catalog-bindings.test.ts',
    'test/unit/upgrade-staging-retry.test.ts',
    'test/unit/visible-text.test.ts',
    'test/unit/workflow-condition-replay.test.ts',
    'test/unit/unit-parts.test.ts',
    'test/unit/posting-rule.test.ts',
    'test/unit/verification-sentence-ports.test.ts',
    'test/unit/approval-read-state.test.ts',
    'test/unit/change-title.test.ts',
    'test/unit/from-blank-debts.test.ts',
    'test/unit/retired-plan-cache.test.ts',
    'test/unit/declare-labour-cost-customize.test.ts',
    'test/unit/unit-stock-compile.test.ts',
    'test/unit/unit-stock-customize.test.ts',
    'test/unit/linked-document-options.test.ts',
    'test/unit/customer-credit-hold.test.ts',
    'test/unit/record-additions.test.ts',
    'test/unit/open-item-history.test.ts',
    'test/unit/linked-move-approval.test.ts',
    'test/unit/stock-action-meaning.test.ts',
    'test/unit/locked-stages.test.ts',
    'test/unit/form-fill.test.ts',
    'test/unit/billing-dates-orders.test.ts',
    'test/unit/shared-names.test.ts',
    'test/unit/cost-many.test.ts',
    'test/unit/credit-invoice-lines.test.ts',
    'test/unit/supplier-credit.test.ts',
    'test/unit/customize-open.test.ts',
    'test/unit/booked-stock.test.ts',
    'test/unit/draft-head-start.test.ts',
    'test/unit/stock-tracking-binding.test.ts',
    'test/unit/line-stock-part-returns.test.ts',
    'test/unit/rate-start.test.ts',
    'test/unit/bill-at-cap.test.ts',
    'test/unit/bill-at-cap-corrected.test.ts',
    'test/unit/rate-start-search.test.ts',
    'test/unit/bill-at-cap-drafts.test.ts',
    'test/unit/step-list.test.ts',
    'test/unit/merge-costs.test.ts',
    'test/unit/merge-points-at.test.ts',
    'test/unit/record-move-after.test.ts',
    'test/unit/part-for-record.test.ts',
    'test/unit/stored-release-reads.test.ts',
    'test/unit/taken-billing.test.ts',
    'test/unit/booking-edges-order.test.ts',
    'test/unit/opened-stages.test.ts',
    'test/unit/record-facts.test.ts',
    'test/unit/lists-meet-holds.test.ts',
    'test/unit/record-finish.test.ts',
    'test/unit/steps-that-stay.test.ts',
    'test/unit/step-field.test.ts',
    'test/unit/step-posting.test.ts',
    'test/unit/stored-set-replay.test.ts',
    'test/unit/agreed-prices.test.ts',
    'test/unit/work-plan-read.test.ts',
    'test/unit/part-pairs-1.test.ts',
    'test/unit/part-pairs-4.test.ts',
    'test/unit/part-pairs.test.ts',
  ]),
  nodeProducer('unit-2', 'unit', 'test:unit:core:2', [
    'test/unit/customize-forms.test.ts',
    'test/unit/date-time-field.test.ts',
    'test/unit/billing-binding-customize.test.ts',
    'test/unit/customization-booking-slot.test.ts',
    'test/unit/line-logical-field.test.ts',
    'test/unit/universal-calculations-2.test.ts',
    'test/unit/booking-slot-tracked.test.ts',
    'test/unit/line-fill.test.ts',
    'test/unit/compile-chain-work.test.ts',
    'test/unit/entered-units.test.ts',
    'test/unit/open-item-posting-customize.test.ts',
    'test/unit/open-item-issue-apply.test.ts',
    'test/unit/docgen-customize.test.ts',
    'test/unit/customization-timeline-view.test.ts',
    'test/unit/unit-down.test.ts',
    'test/unit/sales-definition.test.ts',
    'test/unit/linked-step-return.test.ts',
    'test/unit/booking-slot-ui-states.test.ts',
    'test/unit/docgen-bill-customize.test.ts',
    'test/unit/builtin-links-2.test.ts',
    'test/unit/reservation-line-figures.test.ts',
    'test/unit/logic-block-use.test.ts',
    'test/unit/fab-gaps-3-s1.test.ts',
    'test/unit/contract-signing-http.test.ts',
    'test/unit/regen-shared.test.ts',
    'test/unit/logic-block-review-fixes.test.ts',
    'test/unit/logic-block.test.ts',
    'test/unit/time-totals.test.ts',
    'test/unit/guard-move-customize.test.ts',
    'test/unit/link-set-later.test.ts',
    'test/unit/resolved-values.test.ts',
    'test/unit/document-tax-customize.test.ts',
    'test/unit/hold-writers.test.ts',
    'test/unit/published-stock-access.test.ts',
    'test/unit/customization-display-limits.test.ts',
    'test/unit/move-kind.test.ts',
    'test/unit/bank-receipt-selection.test.ts',
    'test/unit/customization-ai-draft.test.ts',
    'test/unit/open-item-detail.test.ts',
    'test/unit/web-surface-generic-styling-ratchet.test.ts',
    'test/unit/custody.test.ts',
    'test/unit/customize-link-later.test.ts',
    'test/unit/field-validation.test.ts',
    'test/unit/report-field-bindings.test.ts',
    'test/unit/address-connector.test.ts',
    'test/unit/calculated-display.test.ts',
    'test/unit/canonical-model/normalization.test.ts',
    'test/unit/filtered-aggregates-member.test.ts',
    'test/unit/schedule-spread.test.ts',
    'test/unit/x30-approval-block.test.ts',
    'test/unit/bank-completion-review.test.ts',
    'test/unit/canonical-model/diagnostic-ordering.test.ts',
    'test/unit/catalog-definition.test.ts',
    'test/unit/change-kind-descriptors.test.ts',
    'test/unit/commercial-amounts.test.ts',
    'test/unit/customization-ai-draft-gates.test.ts',
    'test/unit/dated-factor-oracle.test.ts',
    'test/unit/files-fields.test.ts',
    'test/unit/g16-linked-reads.test.ts',
    'test/unit/inventory-costing-property.test.ts',
    'test/unit/language-coverage-credit.test.ts',
    'test/unit/ledger-report.test.ts',
    'test/unit/match-clearing.test.ts',
    'test/unit/module-provider-error-mappings.test.ts',
    'test/unit/openai-model.test.ts',
    'test/unit/production-start.test.ts',
    'test/unit/published-stock-books-facts.test.ts',
    'test/unit/reader-rung-registry.test.ts',
    'test/unit/receipt-reversal-history.test.ts',
    'test/unit/record-profitability-web.test.ts',
    'test/unit/reminder-deadline.test.ts',
    'test/unit/request-work-meter.test.ts',
    'test/unit/schedule-work.test.ts',
    'test/unit/signature-slot-consent-plan.test.ts',
    'test/unit/staff-role-terms.test.ts',
    'test/unit/time-clock-web.test.ts',
    'test/unit/ux-empty-wording.test.ts',
    'test/unit/web-surface-hex-literal-ratchet.test.ts',
    'test/unit/x3-guarded-moves.test.ts',
    'test/unit/customize-posting-rule.test.ts',
    'test/unit/task-dismiss-edit.test.ts',
    'test/unit/task-refusal-certainty.test.ts',
    'test/unit/cost-object-sources-followups.test.ts',
    'test/unit/close-in-order.test.ts',
    'test/unit/long-list-words.test.ts',
    'test/unit/zone-data-entries.test.ts',
    'test/unit/labour-cost-routes.test.ts',
    'test/unit/named-approver.test.ts',
    'test/unit/booked-record-draft.test.ts',
    'test/unit/task-sections.test.ts',
    'test/unit/signed-move.test.ts',
    'test/unit/discovery-step.test.ts',
    'test/unit/new-record-proposal.test.ts',
    'test/unit/take-quantity.test.ts',
    'test/unit/withheld-list-names.test.ts',
    'test/unit/document-part-return.test.ts',
    'test/unit/bill-differences.test.ts',
    'test/unit/record-invoiced-words.test.ts',
    'test/unit/move-approval-form.test.ts',
    'test/unit/form-fill-customize.test.ts',
    'test/unit/file-words.test.ts',
    'test/unit/three-in-one-setup.test.ts',
    'test/unit/priced-supply.test.ts',
    'test/unit/rate-card.test.ts',
    'test/unit/billing-followups.test.ts',
    'test/unit/item-costs.test.ts',
    'test/unit/daily-work.test.ts',
    'test/unit/unit-exchange-customize.test.ts',
    'test/unit/unit-exchange-page.test.ts',
    'test/unit/early-out-cap.test.ts',
    'test/unit/early-out-moved.test.ts',
    'test/unit/early-out.test.ts',
    'test/unit/step-actions.test.ts',
    'test/unit/merge-live-bodies.test.ts',
    'test/unit/declare-stock-costs-customize.test.ts',
    'test/unit/totals-kept.test.ts',
    'test/unit/bill-stage-issue-words.test.ts',
    'test/unit/totals-shown.test.ts',
    'test/unit/record-read-query.test.ts',
    'test/unit/booking-edges.test.ts',
    'test/unit/returned-unit.test.ts',
    'test/unit/record-wait-ring.test.ts',
    'test/unit/line-account.test.ts',
    'test/unit/stock-hold-binding.test.ts',
    'test/unit/line-host.test.ts',
    'test/unit/step-posting-words.test.ts',
    'test/unit/steps-beside-others.test.ts',
    'test/unit/declare-document-email-customize.test.ts',
    'test/unit/customization-work-plan.test.ts',
    'test/unit/work-plan.test.ts',
    'test/unit/part-pairs-2.test.ts',
    'test/unit/part-pairs-5.test.ts',
    'test/unit/proof-refusals.test.ts',
    'test/unit/pairs-fix.test.ts',
  ]),
  nodeProducer('unit-3', 'unit', 'test:unit:core:3', [
    'test/unit/publish-set.test.ts',
    'test/unit/language-conformance-ledger.test.ts',
    'test/unit/document-match-customize.test.ts',
    'test/unit/workflow-triggers.test.ts',
    'test/unit/customization-board.test.ts',
    'test/unit/publish-set-review.test.ts',
    'test/unit/line-rows.test.ts',
    'test/unit/remerge-packet.test.ts',
    'test/unit/open-item-carry-in.test.ts',
    'test/unit/signature-slot-customize.test.ts',
    'test/unit/apply-split-digests.test.ts',
    'test/unit/inventory-definition.test.ts',
    'test/unit/customization-map.test.ts',
    'test/unit/customer-credit-refund-parity.test.ts',
    'test/unit/progress-chain.test.ts',
    'test/unit/open-item-customize.test.ts',
    'test/unit/canonical-model/surface-list.test.ts',
    'test/unit/stock-issue-cost-object.test.ts',
    'test/unit/linked-step.test.ts',
    'test/unit/builtin-links.test.ts',
    'test/unit/approval-composes.test.ts',
    'test/unit/item-flow-customize.test.ts',
    'test/unit/signature-slot-form.test.ts',
    'test/unit/pack-postgres-shards.test.ts',
    'test/unit/dispatch-timeline.test.ts',
    'test/unit/purchasing-definition.test.ts',
    'test/unit/published-posting-requirements.test.ts',
    'test/unit/ai-builder-parity.test.ts',
    'test/unit/customization-resource-rows.test.ts',
    'test/unit/line-fill-member.test.ts',
    'test/unit/recognition.test.ts',
    'test/unit/work-log-customize.test.ts',
    'test/unit/learn-guide.test.ts',
    'test/unit/rollups-nested.test.ts',
    'test/unit/line-fill-append.test.ts',
    'test/unit/progress-binder.test.ts',
    'test/unit/canonical-model/surface-launcher.test.ts',
    'test/unit/customization-calendar.test.ts',
    'test/unit/open-item-line-cost-object.test.ts',
    'test/unit/ai-coverage-reachability.test.ts',
    'test/unit/canonical-model/field-numbering.test.ts',
    'test/unit/customer-decision-admission.test.ts',
    'test/unit/derived-value-member.test.ts',
    'test/unit/fixture-process.test.ts',
    'test/unit/reservation-source.test.ts',
    'test/unit/calendar-recurrence.test.ts',
    'test/unit/customer-link-protocol.test.ts',
    'test/unit/formula-validation.test.ts',
    'test/unit/staff-role-selection.test.ts',
    'test/unit/x30-capability-moves.test.ts',
    'test/unit/bank-statement-csv.test.ts',
    'test/unit/canonical-model/disclosure-tier.test.ts',
    'test/unit/catalog-planning-fields.test.ts',
    'test/unit/clearing-relief.test.ts',
    'test/unit/connector-secrets.test.ts',
    'test/unit/customize-screen.test.ts',
    'test/unit/document-tolerance.test.ts',
    'test/unit/fixed-asset-depreciation.test.ts',
    'test/unit/import-profile.test.ts',
    'test/unit/inventory-costing.test.ts',
    'test/unit/learn-tour.test.ts',
    'test/unit/linear-text.test.ts',
    'test/unit/match-variance.test.ts',
    'test/unit/new-change-kind.test.ts',
    'test/unit/party-definition.test.ts',
    'test/unit/publish-speed-memos.test.ts',
    'test/unit/published-stock-books-selection.test.ts',
    'test/unit/receipt-issue-reversal.test.ts',
    'test/unit/receipt-reversal-stage.test.ts',
    'test/unit/record-type-reuse.test.ts',
    'test/unit/report-authorization.test.ts',
    'test/unit/reservation-capacity.test.ts',
    'test/unit/search-key.test.ts',
    'test/unit/sole-owner-sentences.test.ts',
    'test/unit/surface-assets.test.ts',
    'test/unit/ui-gaps-1.test.ts',
    'test/unit/verification-cleanup-order.test.ts',
    'test/unit/work-log-web.test.ts',
    'test/unit/xlsx-writer.test.ts',
    'test/unit/hold-edit.test.ts',
    'test/unit/verification-leftovers.test.ts',
    'test/unit/task-journal-refused-missing.test.ts',
    'test/unit/declare-permission-by-name-customize.test.ts',
    'test/unit/decisions-title-reads.test.ts',
    'test/unit/label-key.test.ts',
    'test/unit/zone-data-guard.test.ts',
    'test/unit/billing-many-bindings.test.ts',
    'test/unit/staff-drafting-setting.test.ts',
    'test/unit/rate-prices.test.ts',
    'test/unit/app-being-updated.test.ts',
    'test/unit/contract-draft.test.ts',
    'test/unit/staff-names.test.ts',
    'test/unit/starter-install.test.ts',
    'test/unit/charge-so-far.test.ts',
    'test/unit/postgres-failure-log.test.ts',
    'test/unit/credit-note-draft.test.ts',
    'test/unit/form-fill-sheet.test.ts',
    'test/unit/form-fill-proof.test.ts',
    'test/unit/bank-deposit-review.test.ts',
    'test/unit/billing-cover-orders.test.ts',
    'test/unit/time-billing.test.ts',
    'test/unit/document-send.test.ts',
    'test/unit/stock-dimensions.test.ts',
    'test/unit/stock-tracking-screen.test.ts',
    'test/unit/rate-start-lengths.test.ts',
    'test/unit/ready-to-bill.test.ts',
    'test/unit/bill-at-cap-late.test.ts',
    'test/unit/rate-other-form.test.ts',
    'test/unit/bill-at-cap-over.test.ts',
    'test/unit/early-out-earlier.test.ts',
    'test/unit/early-out-sums.test.ts',
    'test/unit/workflow-happened.test.ts',
    'test/unit/step-catalog.test.ts',
    'test/unit/merge-owed.test.ts',
    'test/unit/approved-linked-step.test.ts',
    'test/unit/bill-stages.test.ts',
    'test/unit/due-again-customize.test.ts',
    'test/unit/return-credit.test.ts',
    'test/unit/invoice-words.test.ts',
    'test/unit/record-hold-model.test.ts',
    'test/unit/record-fact-values.test.ts',
    'test/unit/record-wait-truth.test.ts',
    'test/unit/step-edges.test.ts',
    'test/unit/record-finish-lists.test.ts',
    'test/unit/stock-lists-without-orders.test.ts',
    'test/unit/line-hours-words.test.ts',
    'test/unit/mirror-refusal.test.ts',
    'test/unit/many-makers.test.ts',
    'test/unit/billed-charge.test.ts',
    'test/unit/reached-percentages.test.ts',
    'test/unit/staff-review-kinds.test.ts',
    'test/unit/staff-housekeeping.test.ts',
    'test/unit/staff-customize.test.ts',
    'test/unit/staff-provider-key.test.ts',
    'test/unit/ext-fields.test.ts',
    'test/unit/part-pairs-3.test.ts',
    'test/unit/part-pairs-6.test.ts',
  ]),
  nodeProducer(
    'unit-walkthroughs',
    'unit-walkthroughs',
    'test:unit:walkthroughs',
    [
      'test/unit/fab-project-discovery.test.ts',
      'test/unit/rental-customize-discovery.test.ts',
      'test/unit/dist-discovery.test.ts',
      'test/unit/handyman-discovery.test.ts',
      'test/unit/logistics-discovery.test.ts',
      'test/unit/combined-business-compose.test.ts',
      'test/unit/resource-allocation.test.ts',
      'test/unit/language-coverage-recursion.test.ts',
      'test/unit/customization-upgrade.test.ts',
    ],
  ),
  // COMPILE-PERF-3 times one cold isolated compile against the worker's
  // unchanged 90 s wall clock. It runs alone, in its own step of the
  // walkthroughs job, so the walkthrough files do not share its CPU.
  nodeProducer(
    'unit-compile-perf',
    'unit-walkthroughs',
    'test:unit:compile-perf',
    ['test/unit/compile-perf-combined.test.ts'],
  ),
  nodeProducer('compiler', 'node-suites', 'test:compiler', [
    'test/compiler/adopted-language-shape.test.ts',
    'test/compiler/billing-supply-seam.test.ts',
    'test/compiler/booking-commitments.test.ts',
    'test/compiler/compiler-semantic-profile.test.ts',
    'test/compiler/determinism.test.ts',
    'test/compiler/disclosure-tier-projection.test.ts',
    'test/compiler/document-posting.test.ts',
    'test/compiler/field-kind-projection.test.ts',
    'test/compiler/freeze-b.test.ts',
    'test/compiler/g2-module-conformance.test.ts',
    'test/compiler/g2-module-storage.test.ts',
    'test/compiler/golden-vectors.test.ts',
    'test/compiler/legal-entity-query-scope.test.ts',
    'test/compiler/predicate-lowering.test.ts',
    'test/compiler/publish-path-breadth-envelope.test.ts',
    'test/compiler/relation-target-projection.test.ts',
    'test/compiler/reversibility-census.test.ts',
    'test/compiler/report-company-access.test.ts',
    'test/compiler/report-analysis.test.ts',
  ]),
  nodeProducer('performance', 'performance', 'test:performance', [
    'test/compiler/performance-budget.test.ts',
  ]),
  nodeProducer('integration', 'node-suites', 'test:integration', [
    'test/integration/**/*.test.ts',
  ]),
  nodeProducer('agent', 'node-suites', 'test:agent', [
    'test/agent/assistant-endpoint.test.ts',
    'test/agent/booking-slot-assistant.test.ts',
    'test/agent/business-map.test.ts',
    'test/agent/capability-coverage.test.ts',
    'test/agent/catalog-discovery.test.ts',
    'test/agent/location-discovery.test.ts',
    'test/agent/operations-agent.test.ts',
    'test/agent/party-discovery.test.ts',
  ]),
  nodeProducer('architecture', 'architecture', 'test:architecture', [
    'test/architecture/**/*.test.ts',
  ]),
  nodeProducer(
    'contracts',
    'node-suites',
    'test:contracts',
    ['test/surface-runtime-contract.test.ts'],
    'apps/web/package.json',
  ),
  // HOT-FILES-1: each PostgreSQL suite's files come from the
  // `// postgres-suite: <id>` tag in the file itself (postgres-suites.ts).
  // CI-SPEED-1: so does the set of general shards -- one producer per
  // `postgres-<n>` any tag names, so a new shard is that tag line alone.
  // BATCH-258: in the CI job that lists the shard, `postgres` or `postgres-b`.
  ...postgresGeneralShardNumbers().map((number) =>
    postgresSuiteProducer(
      `postgres-${String(number)}`,
      shardJobs.get(number) ?? 'postgres',
      `test:postgres:${String(number)}`,
    ),
  ),
  postgresSuiteProducer(
    'postgres-composed',
    'postgres-composed',
    'test:postgres:composed',
  ),
  postgresSuiteProducer(
    'postgres-composed-relation-install',
    'postgres-composed-relation-install',
    'test:postgres:composed-relation-install',
  ),
  postgresSuiteProducer(
    'postgres-composed-advancement',
    'postgres-composed-advancement',
    'test:postgres:composed-advancement',
  ),
  postgresSuiteProducer(
    'postgres-commercial',
    'postgres-commercial',
    'test:postgres:commercial',
  ),
  postgresSuiteProducer(
    'postgres-commercial-2',
    'postgres-commercial-2',
    'test:postgres:commercial-2',
  ),
  postgresSuiteProducer(
    'postgres-sales',
    'postgres-sales',
    'test:postgres:sales',
  ),
  postgresSuiteProducer(
    'postgres-sales-tasks',
    'postgres-sales-tasks',
    'test:postgres:sales-tasks',
  ),
  postgresSuiteProducer(
    'postgres-inventory',
    'postgres-inventory',
    'test:postgres:inventory:balances',
  ),
  postgresSuiteProducer(
    'postgres-inventory-counts',
    'postgres-inventory-counts',
    'test:postgres:inventory:counts',
  ),
  postgresSuiteProducer(
    'postgres-inventory-posting',
    'postgres-inventory-posting',
    'test:postgres:inventory:posting',
  ),
  playwrightProducer(
    'browser',
    'test:browser',
    'apps/web/playwright.config.ts',
  ),
  playwrightProducer(
    'browser-operations',
    'test:browser:operations',
    'apps/web/playwright.operations.config.ts',
  ),
  playwrightProducer(
    'browser-purchasing',
    'test:browser:purchasing',
    'apps/web/playwright.purchasing.config.ts',
  ),
  playwrightProducer(
    'browser-inventory',
    'test:browser:inventory',
    'apps/web/playwright.inventory.config.ts',
  ),
  playwrightProducer(
    'browser-surfaces',
    'test:browser:surfaces',
    'apps/web/playwright.surfaces.config.ts',
  ),
  playwrightProducer(
    'browser-composed',
    'test:browser:composed',
    'apps/web/playwright.composed.config.ts',
  ),
  playwrightProducer(
    'browser-customization',
    'test:browser:customization',
    'apps/web/playwright.customization.config.ts',
  ),
  playwrightProducer(
    'browser-customization-fields',
    'test:browser:customization-fields',
    'apps/web/playwright.customization-fields.config.ts',
  ),
  playwrightProducer(
    'browser-customization-orders',
    'test:browser:customization-orders',
    'apps/web/playwright.customization-orders.config.ts',
  ),
  playwrightProducer(
    'browser-rules',
    'test:browser:rules',
    'apps/web/playwright.rules.config.ts',
  ),
  {
    id: 'observability',
    runner: 'node:test',
    command: 'node --import tsx test/helpers/run-observability-producer.ts',
    argv: observabilityTestFiles,
    ciJob: 'observability',
    ciInvocation:
      'node --import tsx test/helpers/run-observability-producer.ts',
    evidencePath: 'test-results/reachability/observability.json',
    implementation: {
      kind: 'helper',
      sourcePath: 'test/helpers/run-observability-producer.ts',
    },
  },
] as const satisfies readonly ReachabilityProducer[];

const quickBrowserCommand =
  'corepack pnpm exec bash scripts/run-suite.sh quick-browser --normalize-playwright -- playwright test --config apps/web/playwright.quick.config.ts';
const quickBrowserProducer: ReachabilityProducer = {
  id: 'quick-browser',
  runner: 'playwright',
  command: quickBrowserCommand,
  argv: ['test', '--config', 'apps/web/playwright.quick.config.ts'],
  ciJob: 'node-suites',
  ciInvocation: quickBrowserCommand,
  evidencePath: 'test-results/reachability/quick-browser.json',
  rawEvidencePath: 'test-results/reachability/quick-browser.raw.json',
  invocationEvidencePath: 'test-results/reachability/quick-browser.argv.json',
  implementation: {
    kind: 'helper',
    sourcePath: 'apps/web/playwright.quick.config.ts',
  },
};

export type ReachabilityProducerId =
  (typeof reachabilityProducers)[number]['id'];

export function getReachabilityProducer(id: string): ReachabilityProducer {
  if (id === 'quick-browser') return quickBrowserProducer;
  const producer = reachabilityProducers.find(
    (candidate) => candidate.id === id,
  );
  if (!producer) throw new Error(`Unknown reachability producer: ${id}`);
  return producer;
}

export interface PlaywrightReachabilityProducer extends ReachabilityProducer {
  readonly runner: 'playwright';
  readonly rawEvidencePath: string;
  readonly invocationEvidencePath: string;
}

/**
 * The Playwright producer a config's reporter or its normalization works for.
 * Each config names its own, so two browser jobs never read or write each
 * other's evidence; anything that is not a declared Playwright producer is
 * refused rather than defaulted.
 */
export function getPlaywrightReachabilityProducer(
  id: unknown,
): PlaywrightReachabilityProducer {
  if (typeof id !== 'string' || id.length === 0) {
    throw new Error('A Playwright reachability producer id is required');
  }
  const producer = getReachabilityProducer(id);
  const { rawEvidencePath, invocationEvidencePath } = producer;
  if (
    producer.runner !== 'playwright' ||
    rawEvidencePath === undefined ||
    invocationEvidencePath === undefined
  ) {
    throw new Error(`Not a Playwright reachability producer: ${id}`);
  }
  return {
    ...producer,
    runner: 'playwright',
    rawEvidencePath,
    invocationEvidencePath,
  };
}

function nodeProducer(
  id: string,
  ciJob: string,
  script: string,
  argv: readonly string[],
  manifestPath: 'package.json' | 'apps/web/package.json' = 'package.json',
): ReachabilityProducer {
  const command = `corepack pnpm ${script}`;
  return {
    id,
    runner: 'node:test',
    command,
    argv,
    ciJob,
    ciInvocation: command,
    evidencePath: `test-results/reachability/${id}.json`,
    implementation: { kind: 'script', manifestPath, script },
  };
}

function playwrightProducer(
  id: string,
  script: string,
  config: string,
): ReachabilityProducer {
  const command = `corepack pnpm ${script}`;
  return {
    id,
    runner: 'playwright',
    command,
    argv: ['test', '--config', config],
    ciJob: id,
    ciInvocation: command,
    evidencePath: `test-results/reachability/${id}.json`,
    rawEvidencePath: `test-results/reachability/${id}.raw.json`,
    invocationEvidencePath: `test-results/reachability/${id}.argv.json`,
    implementation: { kind: 'script', manifestPath: 'package.json', script },
  };
}

/** HOT-FILES-1: the script runs test/helpers/run-postgres-suite.ts <id>. */
export const POSTGRES_SUITE_RUNNER = 'test/helpers/run-postgres-suite.ts';

function postgresSuiteProducer(
  id: string,
  ciJob: string,
  script: string,
): ReachabilityProducer {
  return nodeProducer(id, ciJob, script, postgresSuiteFiles(id));
}

import { postgresSuiteFiles } from './postgres-suites.js';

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

export const reachabilityProducers = [
  nodeProducer('unit', 'unit', 'test:unit:core', [
    'test/unit/apply-split-digests.test.ts',
    'test/unit/billing-binding-customize.test.ts',
    'test/unit/line-stock-customize.test.ts',
    'test/unit/booking-slot-tracked.test.ts',
    'test/unit/linked-step.test.ts',
    'test/unit/linked-step-return.test.ts',
    'test/unit/customize-forms.test.ts',
    'test/unit/booking-slot-ui.test.ts',
    'test/unit/time-clock-customize.test.ts',
    'test/unit/time-clock-web.test.ts',
    'test/unit/work-log-customize.test.ts',
    'test/unit/work-log-web.test.ts',
    'test/unit/guard-move-customize.test.ts',
    'test/unit/unit-down.test.ts',
    'test/unit/customization-resource-rows.test.ts',
    'test/unit/customization-booking-set.test.ts',
    'test/unit/docgen-customize.test.ts',
    'test/unit/document-template-draft.test.ts',
    'test/unit/link-set-later.test.ts',
    'test/unit/link-set-dependents.test.ts',
    'test/unit/docgen-bill-customize.test.ts',
    'test/unit/calculated-display.test.ts',
    'test/unit/close-fixture-app.test.ts',
    'test/unit/canonical-model/diagnostic-ordering.test.ts',
    'test/unit/canonical-model/disclosure-tier.test.ts',
    'test/unit/canonical-model/field-numbering.test.ts',
    'test/unit/canonical-model/negative-contracts.test.ts',
    'test/unit/canonical-model/normalization.test.ts',
    'test/unit/canonical-model/predicate-admission.test.ts',
    'test/unit/canonical-model/surface-composition.test.ts',
    'test/unit/canonical-model/surface-launcher.test.ts',
    'test/unit/canonical-model/surface-list.test.ts',
    'test/unit/catalog-definition.test.ts',
    'test/unit/catalog-extras.test.ts',
    'test/unit/commercial-amounts.test.ts',
    'test/unit/custody.test.ts',
    'test/unit/customization-ai-draft-gates.test.ts',
    'test/unit/customization-ai-draft-slice2.test.ts',
    'test/unit/customization-ai-draft.test.ts',
    'test/unit/customization-board.test.ts',
    'test/unit/customization-booking-slot.test.ts',
    'test/unit/customization-calendar.test.ts',
    'test/unit/dispatch-exact-set.test.ts',
    'test/unit/dispatch-timeline.test.ts',
    'test/unit/customization-display-limits.test.ts',
    'test/unit/customization.test.ts',
    'test/unit/customize-link-later.test.ts',
    'test/unit/customize-screen.test.ts',
    'test/unit/date-time-field.test.ts',
    'test/unit/dev-environment.test.ts',
    'test/unit/document-tax-customize.test.ts',
    'test/unit/field-validation.test.ts',
    'test/unit/files-fields.test.ts',
    'test/unit/fixture-process.test.ts',
    'test/unit/formula-validation.test.ts',
    'test/unit/g16-linked-reads.test.ts',
    'test/unit/inventory-definition.test.ts',
    'test/unit/inventory-valuation.test.ts',
    'test/unit/language-conformance-ledger.test.ts',
    'test/unit/language-coverage-credit.test.ts',
    'test/unit/ledger-report.test.ts',
    'test/unit/line-logical-field.test.ts',
    'test/unit/line-rows.test.ts',
    'test/unit/line-fill.test.ts',
    'test/unit/line-totals.test.ts',
    'test/unit/derived-chains.test.ts',
    'test/unit/derived-value-member.test.ts',
    'test/unit/date-maths.test.ts',
    'test/unit/date-maths-member.test.ts',
    'test/unit/filtered-aggregates.test.ts',
    'test/unit/filtered-aggregates-member.test.ts',
    'test/unit/rollups-nested.test.ts',
    'test/unit/location-definition.test.ts',
    'test/unit/logical-field.test.ts',
    'test/unit/merge-queue.test.ts',
    'test/unit/module-provider-error-mappings.test.ts',
    'test/unit/observability.test.ts',
    'test/unit/open-item-customize.test.ts',
    'test/unit/open-item-detail.test.ts',
    'test/unit/open-item-posting-customize.test.ts',
    'test/unit/openai-model.test.ts',
    'test/unit/party-definition.test.ts',
    'test/unit/viewer-filters.test.ts',
    'test/unit/production-start.test.ts',
    'test/unit/progress-binder.test.ts',
    'test/unit/purchasing-definition.test.ts',
    'test/unit/query-catalog-memo.test.ts',
    'test/unit/reader-rung-registry.test.ts',
    'test/unit/record-import-csv.test.ts',
    'test/unit/record-import-task.test.ts',
    'test/unit/record-writer-request-key.test.ts',
    'test/unit/remerge-packet.test.ts',
    'test/unit/fab-gaps-2.test.ts',
    'test/unit/request-work-meter.test.ts',
    'test/unit/resolved-values.test.ts',
    'test/unit/sales-definition.test.ts',
    'test/unit/surface-assets.test.ts',
    'test/unit/web-surface-hex-literal-ratchet.test.ts',
    'test/unit/web-surface-generic-styling-ratchet.test.ts',
    'test/unit/workspace-contract.test.ts',
    'test/unit/address-connector.test.ts',
    'test/unit/customization-map.test.ts',
    'test/unit/customization-sandbox-step-cache.test.ts',
    'test/unit/map-imagery.test.ts',
    'test/unit/reminder-deadline.test.ts',
    'test/unit/surface-presentation.test.ts',
    'test/unit/workflow-triggers.test.ts',
    'test/unit/x30-approval-block.test.ts',
    'test/unit/x30-capability-moves.test.ts',
    'test/unit/workflow-condition-replay.test.ts',
    'test/unit/workflow-conditions.test.ts',
    'test/unit/tax-catalog-bindings.test.ts',
    'test/unit/customization-two-stage-draft.test.ts',
    'test/unit/customer-link-protocol.test.ts',
    'test/unit/unique-scope.test.ts',
    'test/unit/ux-empty-wording.test.ts',
    'test/unit/x3-guarded-moves.test.ts',
    'test/unit/customer-decision-admission.test.ts',
    'test/unit/signature-receipt.test.ts',
    'test/unit/signature-slot-admission.test.ts',
    'test/unit/signature-slot-customize.test.ts',
    'test/unit/signature-slot-consent-plan.test.ts',
    'test/unit/signature-slot-form.test.ts',
    'test/unit/contract-signing-http.test.ts',
    'test/unit/search-key.test.ts',
    'test/unit/regen-shared.test.ts',
    'test/unit/ai-coverage-reachability.test.ts',
    'test/unit/customization-timeline-view.test.ts',
    'test/unit/booking-slot-ui-states.test.ts',
    'test/unit/inventory-costing-property.test.ts',
    'test/unit/inventory-costing.test.ts',
    'test/unit/dated-factor-oracle.test.ts',
    'test/unit/schedule-work.test.ts',
    'test/unit/calendar-recurrence.test.ts',
    'test/unit/ledger-dimensions.test.ts',
    'test/unit/ledger-posting-coverage.test.ts',
    'test/unit/document-tolerance.test.ts',
    'test/unit/document-match-customize.test.ts',
    'test/unit/match-variance.test.ts',
    'test/unit/clearing-relief.test.ts',
    'test/unit/open-item-issue-apply.test.ts',
    'test/unit/reverse-on-surface.test.ts',
    'test/unit/g16-linked-reads-s2.test.ts',
    'test/unit/open-item-carry-in.test.ts',
    'test/unit/progress-chain.test.ts',
    'test/unit/connector-secrets.test.ts',
    'test/unit/connector-transport.test.ts',
    'test/unit/report-authorization.test.ts',
    'test/unit/report-field-bindings.test.ts',
    'test/unit/line-fill-member.test.ts',
    'test/unit/line-fill-append.test.ts',
    'test/unit/catalog-planning-fields.test.ts',
    'test/unit/schedule-spread.test.ts',
    'test/unit/cca-pool.test.ts',
    'test/unit/xlsx-writer.test.ts',
    'test/unit/import-profile.test.ts',
    'test/unit/report-pivot.test.ts',
    'test/unit/ai-import-corpus.test.ts',
    'test/unit/structure.test.ts',
    'test/unit/acct-doc-baseline.test.ts',
    'test/unit/learn-guide.test.ts',
    'test/unit/learn-tour.test.ts',
    'test/unit/item-flow-customize.test.ts',
    'test/unit/fab-gaps-3-s1.test.ts',
    'test/unit/time-totals.test.ts',
    'test/unit/match-clearing.test.ts',
    'test/unit/reservation-source.test.ts',
    'test/unit/customer-credit-refund-parity.test.ts',
    'test/unit/customer-credit-refund.test.ts',
    'test/unit/reservation-order-line.test.ts',
    'test/unit/reservation-line-read.test.ts',
    'test/unit/reservation-capacity.test.ts',
    'test/unit/reservation-place-figures.test.ts',
    'test/unit/reservation-line-figures.test.ts',
    'test/unit/published-posting-requirements.test.ts',
    'test/unit/published-stock-access-read.test.ts',
    'test/unit/published-stock-access.test.ts',
    'test/unit/published-stock-books-facts.test.ts',
    'test/unit/receipt-issue-reversal.test.ts',
    'test/unit/receipt-issue-stage.test.ts',
    'test/unit/receipt-reversal-history.test.ts',
    'test/unit/receipt-reversal-stage.test.ts',
    'test/unit/published-stock-books-selection.test.ts',
    'test/unit/staff-role-selection.test.ts',
    'test/unit/line-pricing.test.ts',
    'test/unit/linked-step-move.test.ts',
    'test/unit/ai-builder-parity.test.ts',
    'test/unit/document-from-source.test.ts',
    'test/unit/record-profitability-web.test.ts',
    'test/unit/compile-chain-work.test.ts',
    'test/unit/logic-block.test.ts',
    'test/unit/change-kind-descriptors.test.ts',
    'test/unit/new-change-kind.test.ts',
    'test/unit/entered-units.test.ts',
    'test/unit/canonical-model/compile-perf-equivalence.test.ts',
    'test/unit/open-item-line-cost-object.test.ts',
    'test/unit/staff-services.test.ts',
    'test/unit/builtin-links.test.ts',
    'test/unit/fixed-asset-depreciation.test.ts',
    'test/unit/staff-role-terms.test.ts',
    'test/unit/recognition.test.ts',
    'test/unit/bank-receipt-selection.test.ts',
    'test/unit/bank-statement-csv.test.ts',
    'test/unit/builtin-links-2.test.ts',
    'test/unit/universal-calculations.test.ts',
    'test/unit/billable-sources-customize.test.ts',
    'test/unit/rated-sources.test.ts',
    'test/unit/universal-calculations-2.test.ts',
    'test/unit/calculations-joint.test.ts',
    'test/unit/logic-block-review-fixes.test.ts',
    'test/unit/logic-block-use.test.ts',
    'test/unit/approval-composes.test.ts',
    'test/unit/line-stock-hold.test.ts',
    'test/unit/move-kind.test.ts',
    'test/unit/publish-speed-memos.test.ts',
    'test/unit/stock-issue-cost-object.test.ts',
    'test/unit/hold-writers.test.ts',
    'test/unit/bank-completion-review.test.ts',
    'test/unit/intercompany-review.test.ts',
    'test/unit/publish-set.test.ts',
    'test/unit/publish-set-review.test.ts',
    'test/unit/record-type-reuse.test.ts',
    'test/unit/cancel-effects.test.ts',
    'test/unit/verification-cleanup-order.test.ts',
    'test/unit/fixed-asset-review.test.ts',
    'test/unit/upgrade-staging-retry.test.ts',
    'test/unit/linear-text.test.ts',
    'test/unit/staff-activation-failure-text.test.ts',
    'test/unit/sole-owner-sentences.test.ts',
    'test/unit/visible-text.test.ts',
    'test/unit/posted-freeze.test.ts',
    'test/unit/ui-gaps-1.test.ts',
    'test/unit/verification-leftovers.test.ts',
    'test/unit/verification-sentence-ports.test.ts',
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
  ...Array.from({ length: 53 }, (_, index) =>
    postgresSuiteProducer(
      `postgres-${String(index + 1)}`,
      'postgres',
      `test:postgres:${String(index + 1)}`,
    ),
  ),
  postgresSuiteProducer('postgres-54', 'postgres', 'test:postgres:54'),
  // X14-S3: shard 56 (55 is allocated to a parallel lane).
  postgresSuiteProducer('postgres-56', 'postgres', 'test:postgres:56'),
  postgresSuiteProducer('postgres-57', 'postgres', 'test:postgres:57'),
  // BILLING-BINDINGS-1A: shard 58 (52 was over budget).
  postgresSuiteProducer('postgres-58', 'postgres', 'test:postgres:58'),
  // CUSTOMIZE-LINK-LATER: shard 59 (58 is billing).
  postgresSuiteProducer('postgres-59', 'postgres', 'test:postgres:59'),
  // BOOKING-SLOT-UI-1: shard 60 (59 is link-later plus the slot journey).
  postgresSuiteProducer('postgres-60', 'postgres', 'test:postgres:60'),
  // X5-DOCGEN-1: shard 61 (60 is reserved for a parallel lane).
  postgresSuiteProducer('postgres-61', 'postgres', 'test:postgres:61'),
  // X14-SIGN-4A1: shard 62.
  postgresSuiteProducer('postgres-62', 'postgres', 'test:postgres:62'),
  // PARTS-FROM-STOCK-1: shard 63.
  postgresSuiteProducer('postgres-63', 'postgres', 'test:postgres:63'),
  // BOOKING-SLOT-2: shard 64 (61 is X5-DOCGEN-1; 60 was at 470 of 480 s).
  postgresSuiteProducer('postgres-64', 'postgres', 'test:postgres:64'),
  // BILLING-BINDINGS-1B2: shard 65 (64 measured 491 of 480 s).
  postgresSuiteProducer('postgres-65', 'postgres', 'test:postgres:65'),
  postgresSuiteProducer('postgres-66', 'postgres', 'test:postgres:66'),
  // LINKED-STEP-S1: shard 68 (65-67 are held by parallel lanes).
  postgresSuiteProducer('postgres-68', 'postgres', 'test:postgres:68'),
  postgresSuiteProducer('postgres-69', 'postgres', 'test:postgres:69'),
  // LIST-SEARCH-1: shard 70.
  postgresSuiteProducer('postgres-70', 'postgres', 'test:postgres:70'),
  // WORK-LOG-1: shard 71 (70 is allocated to a parallel lane).
  postgresSuiteProducer('postgres-71', 'postgres', 'test:postgres:71'),
  postgresSuiteProducer('postgres-72', 'postgres', 'test:postgres:72'),
  postgresSuiteProducer('postgres-73', 'postgres', 'test:postgres:73'),
  // FILES-STAGING-1: shard 74 (two tenant installs, about 480 s).
  postgresSuiteProducer('postgres-74', 'postgres', 'test:postgres:74'),
  // BOOKING-START-GUARD-1: shard 75 (the 74 shard held no room).
  postgresSuiteProducer('postgres-75', 'postgres', 'test:postgres:75'),
  // LINK-SET-LATER-S1: shard 76.
  postgresSuiteProducer('postgres-76', 'postgres', 'test:postgres:76'),
  // LINK-SET-LATER-S2: shard 77.
  postgresSuiteProducer('postgres-77', 'postgres', 'test:postgres:77'),
  // X5-DOCGEN-2: shard 78 (docgen-bill, one tenant install, about 420 s).
  postgresSuiteProducer('postgres-78', 'postgres', 'test:postgres:78'),
  // SIGN-SLOT-CUSTOMIZE-S2: shard 79 (77-78 are held by parallel lanes).
  postgresSuiteProducer('postgres-79', 'postgres', 'test:postgres:79'),
  // LINKED-STEP-S2: shard 80 (76-79 are held by parallel lanes).
  postgresSuiteProducer('postgres-80', 'postgres', 'test:postgres:80'),
  // TIMELINE-VIEW-S1: shard 81.
  postgresSuiteProducer('postgres-81', 'postgres', 'test:postgres:81'),
  // BOOKING-SLOT-UI-3: shard 83.
  postgresSuiteProducer('postgres-83', 'postgres', 'test:postgres:83'),
  // BOOKING-SLOT-UI-3 (exact-set journey): shard 84.
  postgresSuiteProducer('postgres-84', 'postgres', 'test:postgres:84'),
  // TRAIN-9: shard 85.
  postgresSuiteProducer('postgres-85', 'postgres', 'test:postgres:85'),
  // TRAIN-10: postgres-64 and postgres-57 split under the 480 s budget (85 is TRAIN-9's).
  postgresSuiteProducer('postgres-86', 'postgres', 'test:postgres:86'),
  postgresSuiteProducer('postgres-87', 'postgres', 'test:postgres:87'),
  postgresSuiteProducer('postgres-88', 'postgres', 'test:postgres:88'),
  postgresSuiteProducer('postgres-89', 'postgres', 'test:postgres:89'),
  postgresSuiteProducer('postgres-90', 'postgres', 'test:postgres:90'),
  postgresSuiteProducer('postgres-91', 'postgres', 'test:postgres:91'),
  postgresSuiteProducer('postgres-92', 'postgres', 'test:postgres:92'),
  postgresSuiteProducer('postgres-93', 'postgres', 'test:postgres:93'),
  postgresSuiteProducer('postgres-94', 'postgres', 'test:postgres:94'),
  postgresSuiteProducer('postgres-95', 'postgres', 'test:postgres:95'),
  postgresSuiteProducer('postgres-96', 'postgres', 'test:postgres:96'),
  postgresSuiteProducer('postgres-97', 'postgres', 'test:postgres:97'),
  postgresSuiteProducer('postgres-98', 'postgres', 'test:postgres:98'),
  postgresSuiteProducer('postgres-99', 'postgres', 'test:postgres:99'),
  postgresSuiteProducer('postgres-100', 'postgres', 'test:postgres:100'),
  postgresSuiteProducer('postgres-101', 'postgres', 'test:postgres:101'),
  postgresSuiteProducer('postgres-102', 'postgres', 'test:postgres:102'),
  postgresSuiteProducer('postgres-103', 'postgres', 'test:postgres:103'),
  postgresSuiteProducer('postgres-104', 'postgres', 'test:postgres:104'),
  postgresSuiteProducer('postgres-105', 'postgres', 'test:postgres:105'),
  postgresSuiteProducer('postgres-106', 'postgres', 'test:postgres:106'),
  postgresSuiteProducer('postgres-107', 'postgres', 'test:postgres:107'),
  postgresSuiteProducer('postgres-108', 'postgres', 'test:postgres:108'),
  postgresSuiteProducer('postgres-109', 'postgres', 'test:postgres:109'),
  postgresSuiteProducer('postgres-110', 'postgres', 'test:postgres:110'),
  postgresSuiteProducer('postgres-111', 'postgres', 'test:postgres:111'),
  postgresSuiteProducer('postgres-112', 'postgres', 'test:postgres:112'),
  postgresSuiteProducer('postgres-113', 'postgres', 'test:postgres:113'),
  postgresSuiteProducer('postgres-114', 'postgres', 'test:postgres:114'),
  postgresSuiteProducer('postgres-115', 'postgres', 'test:postgres:115'),
  postgresSuiteProducer('postgres-116', 'postgres', 'test:postgres:116'),
  postgresSuiteProducer('postgres-117', 'postgres', 'test:postgres:117'),
  postgresSuiteProducer('postgres-118', 'postgres', 'test:postgres:118'),
  postgresSuiteProducer('postgres-119', 'postgres', 'test:postgres:119'),
  postgresSuiteProducer('postgres-120', 'postgres', 'test:postgres:120'),
  postgresSuiteProducer('postgres-121', 'postgres', 'test:postgres:121'),
  // fix-243: one or two combined-business publishes per shard (116-118, 122-131).
  postgresSuiteProducer('postgres-122', 'postgres', 'test:postgres:122'),
  postgresSuiteProducer('postgres-123', 'postgres', 'test:postgres:123'),
  postgresSuiteProducer('postgres-124', 'postgres', 'test:postgres:124'),
  postgresSuiteProducer('postgres-125', 'postgres', 'test:postgres:125'),
  postgresSuiteProducer('postgres-126', 'postgres', 'test:postgres:126'),
  postgresSuiteProducer('postgres-127', 'postgres', 'test:postgres:127'),
  postgresSuiteProducer('postgres-128', 'postgres', 'test:postgres:128'),
  postgresSuiteProducer('postgres-129', 'postgres', 'test:postgres:129'),
  postgresSuiteProducer('postgres-130', 'postgres', 'test:postgres:130'),
  postgresSuiteProducer('postgres-131', 'postgres', 'test:postgres:131'),
  // batch-244: owner-activation recovery and built-in links, after fix-243's 122-131.
  postgresSuiteProducer('postgres-132', 'postgres', 'test:postgres:132'),
  postgresSuiteProducer('postgres-133', 'postgres', 'test:postgres:133'),
  postgresSuiteProducer('postgres-134', 'postgres', 'test:postgres:134'),
  postgresSuiteProducer('postgres-135', 'postgres', 'test:postgres:135'),
  postgresSuiteProducer('postgres-136', 'postgres', 'test:postgres:136'),
  postgresSuiteProducer('postgres-137', 'postgres', 'test:postgres:137'),
  postgresSuiteProducer('postgres-138', 'postgres', 'test:postgres:138'),
  postgresSuiteProducer('postgres-139', 'postgres', 'test:postgres:139'),
  postgresSuiteProducer('postgres-140', 'postgres', 'test:postgres:140'),
  postgresSuiteProducer('postgres-141', 'postgres', 'test:postgres:141'),
  postgresSuiteProducer('postgres-142', 'postgres', 'test:postgres:142'),
  postgresSuiteProducer('postgres-143', 'postgres', 'test:postgres:143'),
  postgresSuiteProducer('postgres-144', 'postgres', 'test:postgres:144'),
  postgresSuiteProducer('postgres-145', 'postgres', 'test:postgres:145'),
  postgresSuiteProducer('postgres-146', 'postgres', 'test:postgres:146'),
  postgresSuiteProducer('postgres-147', 'postgres', 'test:postgres:147'),
  postgresSuiteProducer('postgres-148', 'postgres', 'test:postgres:148'),
  postgresSuiteProducer('postgres-149', 'postgres', 'test:postgres:149'),
  postgresSuiteProducer('postgres-150', 'postgres', 'test:postgres:150'),
  postgresSuiteProducer('postgres-151', 'postgres', 'test:postgres:151'),
  postgresSuiteProducer('postgres-152', 'postgres', 'test:postgres:152'),
  postgresSuiteProducer('postgres-153', 'postgres', 'test:postgres:153'),
  postgresSuiteProducer('postgres-154', 'postgres', 'test:postgres:154'),
  postgresSuiteProducer('postgres-155', 'postgres', 'test:postgres:155'),
  postgresSuiteProducer('postgres-156', 'postgres', 'test:postgres:156'),
  postgresSuiteProducer('postgres-157', 'postgres', 'test:postgres:157'),
  postgresSuiteProducer('postgres-158', 'postgres', 'test:postgres:158'),
  postgresSuiteProducer('postgres-159', 'postgres', 'test:postgres:159'),
  postgresSuiteProducer('postgres-160', 'postgres', 'test:postgres:160'),
  postgresSuiteProducer('postgres-161', 'postgres', 'test:postgres:161'),
  postgresSuiteProducer('postgres-162', 'postgres', 'test:postgres:162'),
  postgresSuiteProducer('postgres-163', 'postgres', 'test:postgres:163'),
  postgresSuiteProducer('postgres-164', 'postgres', 'test:postgres:164'),
  postgresSuiteProducer('postgres-165', 'postgres', 'test:postgres:165'),
  postgresSuiteProducer('postgres-166', 'postgres', 'test:postgres:166'),
  postgresSuiteProducer('postgres-167', 'postgres', 'test:postgres:167'),
  postgresSuiteProducer('postgres-168', 'postgres', 'test:postgres:168'),
  postgresSuiteProducer('postgres-169', 'postgres', 'test:postgres:169'),
  postgresSuiteProducer('postgres-170', 'postgres', 'test:postgres:170'),
  postgresSuiteProducer('postgres-171', 'postgres', 'test:postgres:171'),
  postgresSuiteProducer('postgres-172', 'postgres', 'test:postgres:172'),
  postgresSuiteProducer('postgres-173', 'postgres', 'test:postgres:173'),
  postgresSuiteProducer('postgres-174', 'postgres', 'test:postgres:174'),
  postgresSuiteProducer('postgres-175', 'postgres', 'test:postgres:175'),
  postgresSuiteProducer('postgres-176', 'postgres', 'test:postgres:176'),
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

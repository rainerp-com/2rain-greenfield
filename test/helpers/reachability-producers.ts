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
  nodeProducer('unit', 'quality', 'test:unit', [
    'test/unit/apply-split-digests.test.ts',
    'test/unit/builtin-source-links.test.ts',
    'test/unit/location-type-choices.test.ts',
    'test/unit/unique-scope.test.ts',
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
    'test/unit/customization-ai-draft-gates.test.ts',
    'test/unit/customization-ai-draft-slice2.test.ts',
    'test/unit/customization-ai-draft.test.ts',
    'test/unit/customization-board.test.ts',
    'test/unit/customization-display-limits.test.ts',
    'test/unit/customization-upgrade.test.ts',
    'test/unit/customization.test.ts',
    'test/unit/customize-screen.test.ts',
    'test/unit/date-time-field.test.ts',
    'test/unit/dev-environment.test.ts',
    'test/unit/document-tax-customize.test.ts',
    'test/unit/field-validation.test.ts',
    'test/unit/fixture-process.test.ts',
    'test/unit/formula-validation.test.ts',
    'test/unit/inventory-definition.test.ts',
    'test/unit/inventory-valuation.test.ts',
    'test/unit/language-conformance-ledger.test.ts',
    'test/unit/language-coverage-credit.test.ts',
    'test/unit/line-logical-field.test.ts',
    'test/unit/line-rows.test.ts',
    'test/unit/line-totals.test.ts',
    'test/unit/location-definition.test.ts',
    'test/unit/logical-field.test.ts',
    'test/unit/module-provider-error-mappings.test.ts',
    'test/unit/observability.test.ts',
    'test/unit/openai-model.test.ts',
    'test/unit/party-definition.test.ts',
    'test/unit/production-start.test.ts',
    'test/unit/purchasing-definition.test.ts',
    'test/unit/query-catalog-memo.test.ts',
    'test/unit/request-work-meter.test.ts',
    'test/unit/sales-definition.test.ts',
    'test/unit/surface-assets.test.ts',
    'test/unit/web-surface-hex-literal-ratchet.test.ts',
    'test/unit/workspace-contract.test.ts',
    'test/unit/address-connector.test.ts',
    'test/unit/customization-map.test.ts',
    'test/unit/customization-sandbox-step-cache.test.ts',
    'test/unit/map-imagery.test.ts',
    'test/unit/reminder-deadline.test.ts',
    'test/unit/surface-presentation.test.ts',
    'test/unit/workflow-triggers.test.ts',
    'test/unit/tax-catalog-bindings.test.ts',
  ]),
  nodeProducer('compiler', 'quality', 'test:compiler', [
    'test/compiler/adopted-language-shape.test.ts',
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
  nodeProducer('integration', 'quality', 'test:integration', [
    'test/integration/**/*.test.ts',
  ]),
  nodeProducer('agent', 'quality', 'test:agent', [
    'test/agent/assistant-endpoint.test.ts',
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
    'quality',
    'test:contracts',
    ['test/surface-runtime-contract.test.ts'],
    'apps/web/package.json',
  ),
  nodeProducer('postgres-1', 'postgres', 'test:postgres:1', [
    'test/postgres/customization-label-upgrade.test.ts',
  ]),
  nodeProducer('postgres-2', 'postgres', 'test:postgres:2', [
    'test/postgres/billing-terms-quote-gateways.test.ts',
  ]),
  nodeProducer('postgres-3', 'postgres', 'test:postgres:3', [
    'test/postgres/{!(address-authority|address-connector|agent-dev-tasks|agent-tasks|billing-drafts|billing-terms-compiler|billing-terms-cycle-journeys|billing-terms-quote-gateways|board-policy|booking-serving|boot-capabilities|build-eval-line-currency-and-refusals|build-eval-m03-and-logical-fields|build-eval-probes-workflows-and-repairs|build-eval-rate-plans|catalog-extras|commercial-totals|composed-application-advancement|composed-application-relation-install|composed-application-verification|counter-sale|customer-credit|customization-boot-and-record-upgrade|customization-display|customization-equipment-upgrade|customization-formulas|customization-governed-reads-today-card|customization-governed-reads-view-and-role|customization-inspection|customization-label-upgrade|customization-live-approval-and-owner|customization-live-draft-and-purchase-order|customization-validation-literal|customization-validation-record-button|customization-world|date-time-field-appointment-form|date-time-field-preceding-and-ceiling|date-time-field-window-index|declared-list|document-attachments|document-numbering|document-tax-issue|document-templates|engine-role-binding|expected-receipts|fulfillment|inventory-backdate-policy|inventory-backup-restore|inventory-dimension-set-replay|inventory-documents|inventory-onhand|inventory-posting|inventory-reconciliation|inventory-stock-count|inventory-stock-counts|inventory-storage|inventory-terminal-state|inventory-valuation|item-stock|ledger-document-post|line-logical-fields|line-rows|line-totals-derive-and-total|line-totals-maximum-and-template|logical-fields|module-runtime|module-storage-transition|open-item-posting|open-items|order-lists|order-lists-supply|order-pages|packing-retrieval|payables|period-lock-commands|planner-map|presentation-list|price-lists|purchase-approvals|purchase-order-ending|receivables|receiving-authorization|record-template-library|replenishment|report-analysis|report-analysis-reader|report-company-reader-bytes|report-company-reader-invoice-report|request-runtime-view|speed-fixes|stock-serializer|builtin-extension-kinds|builtin-source-links|location-type-choices|multi-line-tables|unique-scope|workflow-consumer|workflow-engine-fact|workflow-record-created-approval|workflow-record-created-occurrences|workflow-record-transitioned),*/**/*}.test.ts',
  ]),
  nodeProducer('postgres-4', 'postgres', 'test:postgres:4', [
    'test/postgres/date-time-field-window-index.test.ts',
  ]),
  nodeProducer('postgres-5', 'postgres', 'test:postgres:5', [
    'test/postgres/customization-boot-and-record-upgrade.test.ts',
  ]),
  nodeProducer('postgres-6', 'postgres', 'test:postgres:6', [
    'test/postgres/customization-validation-literal.test.ts',
  ]),
  nodeProducer('postgres-7', 'postgres', 'test:postgres:7', [
    'test/postgres/report-company-reader-invoice-report.test.ts',
  ]),
  nodeProducer('postgres-8', 'postgres', 'test:postgres:8', [
    'test/postgres/customization-live-draft-and-purchase-order.test.ts',
  ]),
  nodeProducer('postgres-9', 'postgres', 'test:postgres:9', [
    'test/postgres/report-analysis.test.ts',
  ]),
  nodeProducer('postgres-10', 'postgres', 'test:postgres:10', [
    'test/postgres/customization-world.test.ts',
  ]),
  nodeProducer('postgres-11', 'postgres', 'test:postgres:11', [
    'test/postgres/workflow-consumer.test.ts',
  ]),
  nodeProducer('postgres-12', 'postgres', 'test:postgres:12', [
    'test/postgres/workflow-record-created-approval.test.ts',
  ]),
  nodeProducer('postgres-13', 'postgres', 'test:postgres:13', [
    'test/postgres/record-template-library.test.ts',
  ]),
  nodeProducer('postgres-14', 'postgres', 'test:postgres:14', [
    'test/postgres/line-totals-maximum-and-template.test.ts',
  ]),
  nodeProducer('postgres-15', 'postgres', 'test:postgres:15', [
    'test/postgres/customization-governed-reads-view-and-role.test.ts',
  ]),
  nodeProducer('postgres-16', 'postgres', 'test:postgres:16', [
    'test/postgres/document-templates.test.ts',
  ]),
  nodeProducer('postgres-17', 'postgres', 'test:postgres:17', [
    'test/postgres/document-attachments.test.ts',
  ]),
  nodeProducer('postgres-18', 'postgres', 'test:postgres:18', [
    'test/postgres/planner-map.test.ts',
  ]),
  nodeProducer('postgres-19', 'postgres', 'test:postgres:19', [
    'test/postgres/logical-fields.test.ts',
  ]),
  nodeProducer('postgres-20', 'postgres', 'test:postgres:20', [
    'test/postgres/build-eval-rate-plans.test.ts',
  ]),
  nodeProducer('postgres-21', 'postgres', 'test:postgres:21', [
    'test/postgres/presentation-list.test.ts',
  ]),
  nodeProducer('postgres-22', 'postgres', 'test:postgres:22', [
    'test/postgres/line-logical-fields.test.ts',
  ]),
  nodeProducer('postgres-23', 'postgres', 'test:postgres:23', [
    'test/postgres/board-policy.test.ts',
  ]),
  nodeProducer('postgres-24', 'postgres', 'test:postgres:24', [
    'test/postgres/agent-tasks.test.ts',
  ]),
  nodeProducer('postgres-25', 'postgres', 'test:postgres:25', [
    'test/postgres/agent-dev-tasks.test.ts',
  ]),
  nodeProducer('postgres-26', 'postgres', 'test:postgres:26', [
    'test/postgres/booking-serving.test.ts',
  ]),
  nodeProducer('postgres-27', 'postgres', 'test:postgres:27', [
    'test/postgres/report-analysis-reader.test.ts',
  ]),
  nodeProducer('postgres-28', 'postgres', 'test:postgres:28', [
    'test/postgres/request-runtime-view.test.ts',
  ]),
  nodeProducer('postgres-29', 'postgres', 'test:postgres:29', [
    'test/postgres/workflow-record-transitioned.test.ts',
  ]),
  nodeProducer('postgres-30', 'postgres', 'test:postgres:30', [
    'test/postgres/address-connector.test.ts',
  ]),
  nodeProducer('postgres-31', 'postgres', 'test:postgres:31', [
    'test/postgres/address-authority.test.ts',
  ]),
  nodeProducer('postgres-32', 'postgres', 'test:postgres:32', [
    'test/postgres/boot-capabilities.test.ts',
  ]),
  nodeProducer('postgres-33', 'postgres', 'test:postgres:33', [
    'test/postgres/customization-inspection.test.ts',
  ]),
  nodeProducer('postgres-34', 'postgres', 'test:postgres:34', [
    'test/postgres/declared-list.test.ts',
  ]),
  nodeProducer('postgres-35', 'postgres', 'test:postgres:35', [
    'test/postgres/customization-display.test.ts',
    'test/postgres/unique-scope.test.ts',
    'test/postgres/multi-line-tables.test.ts',
  ]),
  nodeProducer('postgres-36', 'postgres', 'test:postgres:36', [
    'test/postgres/document-numbering.test.ts',
    'test/postgres/location-type-choices.test.ts',
  ]),
  nodeProducer('postgres-37', 'postgres', 'test:postgres:37', [
    'test/postgres/customization-formulas.test.ts',
    'test/postgres/builtin-source-links.test.ts',
  ]),
  nodeProducer('postgres-38', 'postgres', 'test:postgres:38', [
    'test/postgres/ledger-document-post.test.ts',
    'test/postgres/builtin-extension-kinds.test.ts',
  ]),
  nodeProducer('postgres-39', 'postgres', 'test:postgres:39', [
    'test/postgres/catalog-extras.test.ts',
    'test/postgres/speed-fixes.test.ts',
  ]),
  nodeProducer('postgres-40', 'postgres', 'test:postgres:40', [
    'test/postgres/module-runtime.test.ts',
    'test/postgres/module-storage-transition.test.ts',
  ]),
  nodeProducer('postgres-41', 'postgres', 'test:postgres:41', [
    'test/postgres/billing-terms-cycle-journeys.test.ts',
  ]),
  nodeProducer('postgres-42', 'postgres', 'test:postgres:42', [
    'test/postgres/date-time-field-preceding-and-ceiling.test.ts',
  ]),
  nodeProducer('postgres-43', 'postgres', 'test:postgres:43', [
    'test/postgres/build-eval-probes-workflows-and-repairs.test.ts',
  ]),
  nodeProducer('postgres-44', 'postgres', 'test:postgres:44', [
    'test/postgres/build-eval-m03-and-logical-fields.test.ts',
  ]),
  nodeProducer('postgres-45', 'postgres', 'test:postgres:45', [
    'test/postgres/customization-equipment-upgrade.test.ts',
    'test/postgres/date-time-field-appointment-form.test.ts',
  ]),
  nodeProducer('postgres-46', 'postgres', 'test:postgres:46', [
    'test/postgres/billing-terms-compiler.test.ts',
    'test/postgres/build-eval-line-currency-and-refusals.test.ts',
  ]),
  nodeProducer('postgres-47', 'postgres', 'test:postgres:47', [
    'test/postgres/customization-validation-record-button.test.ts',
  ]),
  nodeProducer('postgres-48', 'postgres', 'test:postgres:48', [
    'test/postgres/customization-live-approval-and-owner.test.ts',
  ]),
  nodeProducer('postgres-49', 'postgres', 'test:postgres:49', [
    'test/postgres/report-company-reader-bytes.test.ts',
    'test/postgres/customization-governed-reads-today-card.test.ts',
  ]),
  nodeProducer('postgres-50', 'postgres', 'test:postgres:50', [
    'test/postgres/workflow-record-created-occurrences.test.ts',
    'test/postgres/line-totals-derive-and-total.test.ts',
  ]),
  nodeProducer(
    'postgres-composed',
    'postgres-composed',
    'test:postgres:composed',
    [
      'test/postgres/composed-application-verification.test.ts',
      'test/postgres/line-rows.test.ts',
    ],
  ),
  nodeProducer(
    'postgres-composed-relation-install',
    'postgres-composed-relation-install',
    'test:postgres:composed-relation-install',
    ['test/postgres/composed-application-relation-install.test.ts'],
  ),
  nodeProducer(
    'postgres-composed-advancement',
    'postgres-composed-advancement',
    'test:postgres:composed-advancement',
    ['test/postgres/composed-application-advancement.test.ts'],
  ),
  nodeProducer(
    'postgres-commercial',
    'postgres-commercial',
    'test:postgres:commercial',
    [
      'test/postgres/commercial-totals.test.ts',
      'test/postgres/expected-receipts.test.ts',
      'test/postgres/payables.test.ts',
      'test/postgres/purchase-approvals.test.ts',
      'test/postgres/purchase-order-ending.test.ts',
      'test/postgres/receiving-authorization.test.ts',
      'test/postgres/open-item-posting.test.ts',
      'test/postgres/open-items.test.ts',
      'test/postgres/document-tax-issue.test.ts',
      'test/postgres/workflow-engine-fact.test.ts',
      'test/postgres/engine-role-binding.test.ts',
      'test/postgres/billing-drafts.test.ts',
      // SPEED-1: the page budget serves the composed application too.
      'test/performance/page-budget.test.ts',
    ],
  ),
  nodeProducer('postgres-sales', 'postgres-sales', 'test:postgres:sales', [
    'test/postgres/counter-sale.test.ts',
    'test/postgres/customer-credit.test.ts',
    'test/postgres/fulfillment.test.ts',
    'test/postgres/order-lists-supply.test.ts',
    'test/postgres/order-lists.test.ts',
    'test/postgres/order-pages.test.ts',
    'test/postgres/packing-retrieval.test.ts',
    'test/postgres/price-lists.test.ts',
    'test/postgres/receivables.test.ts',
  ]),
  nodeProducer(
    'postgres-inventory',
    'postgres-inventory',
    'test:postgres:inventory:balances',
    [
      'test/postgres/inventory-backdate-policy.test.ts',
      'test/postgres/inventory-backup-restore.test.ts',
      'test/postgres/inventory-dimension-set-replay.test.ts',
      'test/postgres/inventory-documents.test.ts',
      'test/postgres/inventory-onhand.test.ts',
      'test/postgres/inventory-reconciliation.test.ts',
      'test/postgres/inventory-stock-count.test.ts',
      'test/postgres/inventory-storage.test.ts',
      'test/postgres/inventory-terminal-state.test.ts',
      'test/postgres/inventory-valuation.test.ts',
      'test/postgres/item-stock.test.ts',
      'test/postgres/period-lock-commands.test.ts',
      'test/postgres/replenishment.test.ts',
      'test/postgres/stock-serializer.test.ts',
    ],
  ),
  nodeProducer(
    'postgres-inventory-counts',
    'postgres-inventory-counts',
    'test:postgres:inventory:counts',
    ['test/postgres/inventory-stock-counts.test.ts'],
  ),
  nodeProducer(
    'postgres-inventory-posting',
    'postgres-inventory-posting',
    'test:postgres:inventory:posting',
    ['test/postgres/inventory-posting.test.ts'],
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
  ciJob: 'quality',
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

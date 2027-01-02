import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import {
  chmodSync,
  globSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import test from 'node:test';
import { expandPostgresShardStep } from '../../scripts/postgres-shards.mjs';
import { expandUnitPartStep, partProblems } from '../../scripts/unit-parts.mjs';
import {
  postgresGeneralShardNumbers,
  readPostgresSuiteMembers,
  postgresSuiteFiles,
} from '../helpers/postgres-suites.js';
import {
  POSTGRES_SUITE_RUNNER,
  reachabilityProducers,
} from '../helpers/reachability-producers.js';

const workflowPath = '.github/workflows/ci.yml';
const packagePath = 'package.json';
const testLockRunnerPath = 'scripts/run-with-test-lock.mjs';
const testLockDowngradePath = 'scripts/downgrade-test-lock.sh';
const suiteDefinitions = [
  {
    discoveryPattern: 'test/unit/**/*.test.ts',
    excludedFiles: [
      'test/unit/fab-project-discovery.test.ts',
      'test/unit/rental-customize-discovery.test.ts',
      'test/unit/dist-discovery.test.ts',
      'test/unit/handyman-discovery.test.ts',
      'test/unit/logistics-discovery.test.ts',
      'test/unit/combined-business-compose.test.ts',
      'test/unit/compile-perf-combined.test.ts',
      'test/unit/resource-allocation.test.ts',
      'test/unit/language-coverage-recursion.test.ts',
      'test/unit/customization-upgrade.test.ts',
    ],
    expectedFiles: [
      'test/unit/acct-doc-baseline.test.ts',
      'test/unit/act-asks.test.ts',
      'test/unit/act-behavior.test.ts',
      'test/unit/action-asks.test.ts',
      'test/unit/address-connector.test.ts',
      'test/unit/agent-run-rights.test.ts',
      'test/unit/agent-run-state.test.ts',
      'test/unit/agent-run-talk.test.ts',
      'test/unit/agent-run-there.test.ts',
      'test/unit/agent-task-list.test.ts',
      'test/unit/agreed-prices.test.ts',
      'test/unit/ai-builder-parity.test.ts',
      'test/unit/ai-coverage-reachability.test.ts',
      'test/unit/ai-import-corpus.test.ts',
      'test/unit/ai-warns.test.ts',
      'test/unit/amount-words.test.ts',
      'test/unit/app-alone.test.ts',
      'test/unit/app-being-updated.test.ts',
      'test/unit/app-size-claim.test.ts',
      'test/unit/app-size-counts.test.ts',
      'test/unit/app-size-once.test.ts',
      'test/unit/app-size-replay.test.ts',
      'test/unit/apply-split-digests.test.ts',
      'test/unit/approval-by-lines.test.ts',
      'test/unit/approval-composes.test.ts',
      'test/unit/approval-read-state.test.ts',
      'test/unit/approval-steps-form.test.ts',
      'test/unit/approval-steps.test.ts',
      'test/unit/approve-by-amount.test.ts',
      'test/unit/approved-amount.test.ts',
      'test/unit/approved-linked-step.test.ts',
      'test/unit/ask-figures.test.ts',
      'test/unit/ask-from-list.test.ts',
      'test/unit/asked-short.test.ts',
      'test/unit/asked-when.test.ts',
      'test/unit/assistant-acts.test.ts',
      'test/unit/bank-completion-review.test.ts',
      'test/unit/bank-deposit-review.test.ts',
      'test/unit/bank-matched-customize.test.ts',
      'test/unit/bank-receipt-selection.test.ts',
      'test/unit/bank-statement-csv.test.ts',
      'test/unit/batch-268-join.test.ts',
      'test/unit/batch-275-older-price.test.ts',
      'test/unit/batch-276-undo-line.test.ts',
      'test/unit/batch-279-named-work.test.ts',
      'test/unit/batch-296-joined.test.ts',
      'test/unit/bill-at-cap-corrected.test.ts',
      'test/unit/bill-at-cap-drafts.test.ts',
      'test/unit/bill-at-cap-late.test.ts',
      'test/unit/bill-at-cap-over.test.ts',
      'test/unit/bill-at-cap.test.ts',
      'test/unit/bill-differences.test.ts',
      'test/unit/bill-first-chain.test.ts',
      'test/unit/bill-line-words.test.ts',
      'test/unit/bill-price-customize.test.ts',
      'test/unit/bill-price-live-bodies.test.ts',
      'test/unit/bill-rules-draft.test.ts',
      'test/unit/bill-rules.test.ts',
      'test/unit/bill-share.test.ts',
      'test/unit/bill-stage-issue-words.test.ts',
      'test/unit/bill-stages.test.ts',
      'test/unit/billable-sources-customize.test.ts',
      'test/unit/billed-arrivals.test.ts',
      'test/unit/billed-charge.test.ts',
      'test/unit/billed-moves.test.ts',
      'test/unit/billed-quantity.test.ts',
      'test/unit/billing-binding-customize.test.ts',
      'test/unit/billing-cover-orders.test.ts',
      'test/unit/billing-dates-orders.test.ts',
      'test/unit/billing-followups.test.ts',
      'test/unit/billing-many-bindings.test.ts',
      'test/unit/billing-rhythm-forms.test.ts',
      'test/unit/billing-rhythm.test.ts',
      'test/unit/bills-paid-customize.test.ts',
      'test/unit/blocks-proof-refusals.test.ts',
      'test/unit/booked-record-draft.test.ts',
      'test/unit/booked-stock.test.ts',
      'test/unit/booking-edges-order.test.ts',
      'test/unit/booking-edges.test.ts',
      'test/unit/booking-set-times-customize.test.ts',
      'test/unit/booking-slot-tracked.test.ts',
      'test/unit/booking-slot-ui-states.test.ts',
      'test/unit/booking-slot-ui.test.ts',
      'test/unit/books-exam-first-day.test.ts',
      'test/unit/books-exam-marker.test.ts',
      'test/unit/books-in-design.test.ts',
      'test/unit/books-names-kept.test.ts',
      'test/unit/brought-buttons-saved.test.ts',
      'test/unit/builtin-links-2.test.ts',
      'test/unit/builtin-links.test.ts',
      'test/unit/bulk-change.test.ts',
      'test/unit/bulk-selection.test.ts',
      'test/unit/button-files.test.ts',
      'test/unit/button-link.test.ts',
      'test/unit/button-lists.test.ts',
      'test/unit/calculated-display.test.ts',
      'test/unit/calculations-joint.test.ts',
      'test/unit/calendar-month-bills.test.ts',
      'test/unit/calendar-recurrence.test.ts',
      'test/unit/cancel-effects.test.ts',
      'test/unit/cancelled-asks.test.ts',
      'test/unit/cancelled-charges.test.ts',
      'test/unit/canonical-model/compile-perf-equivalence.test.ts',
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
      'test/unit/catalog-planning-fields.test.ts',
      'test/unit/cca-pool.test.ts',
      'test/unit/change-kind-descriptors.test.ts',
      'test/unit/change-kind-ids.test.ts',
      'test/unit/change-title.test.ts',
      'test/unit/charge-page.test.ts',
      'test/unit/charge-so-far.test.ts',
      'test/unit/charge-speed-credits.test.ts',
      'test/unit/choice-memory.test.ts',
      'test/unit/ci-times.test.ts',
      'test/unit/clearing-relief.test.ts',
      'test/unit/clock-asks.test.ts',
      'test/unit/close-fixture-app.test.ts',
      'test/unit/close-in-order.test.ts',
      'test/unit/closed-parts-kept.test.ts',
      'test/unit/closed-words-301.test.ts',
      'test/unit/code-drawing.test.ts',
      'test/unit/code-ring-states.test.ts',
      'test/unit/code-ring.test.ts',
      'test/unit/commercial-amounts.test.ts',
      'test/unit/companies-together-sums.test.ts',
      'test/unit/company-budget.test.ts',
      'test/unit/company-code-gives-way.test.ts',
      'test/unit/company-code-joined.test.ts',
      'test/unit/company-code.test.ts',
      'test/unit/company-query-design.test.ts',
      'test/unit/company-query-screen.test.ts',
      'test/unit/company-query-who.test.ts',
      'test/unit/company-query.test.ts',
      'test/unit/company-rule-press.test.ts',
      'test/unit/company-rule.test.ts',
      'test/unit/company-time.test.ts',
      'test/unit/compile-chain-work.test.ts',
      'test/unit/condition-words.test.ts',
      'test/unit/config-booking-guards.test.ts',
      'test/unit/config-booking.test.ts',
      'test/unit/config-check.test.ts',
      'test/unit/config-clock.test.ts',
      'test/unit/config-closed.test.ts',
      'test/unit/config-flow-cure.test.ts',
      'test/unit/config-flow.test.ts',
      'test/unit/config-keys.test.ts',
      'test/unit/config-later.test.ts',
      'test/unit/config-ledger-guards.test.ts',
      'test/unit/config-ledger.test.ts',
      'test/unit/config-machine.test.ts',
      'test/unit/config-ordinary.test.ts',
      'test/unit/config-papers.test.ts',
      'test/unit/config-reader.test.ts',
      'test/unit/config-roads.test.ts',
      'test/unit/config-rows.test.ts',
      'test/unit/config-stock-guards.test.ts',
      'test/unit/config-taken.test.ts',
      'test/unit/config-walk.test.ts',
      'test/unit/connector-secrets.test.ts',
      'test/unit/connector-transport.test.ts',
      'test/unit/contract-draft.test.ts',
      'test/unit/contract-signing-http.test.ts',
      'test/unit/copy-left.test.ts',
      'test/unit/cost-home-sources.test.ts',
      'test/unit/cost-many.test.ts',
      'test/unit/cost-object-sources-followups.test.ts',
      'test/unit/cost-plan.test.ts',
      'test/unit/cost-rate.test.ts',
      'test/unit/count-button.test.ts',
      'test/unit/credit-ahead-customize.test.ts',
      'test/unit/credit-ahead.test.ts',
      'test/unit/credit-invoice-lines.test.ts',
      'test/unit/credit-limit.test.ts',
      'test/unit/credit-note-draft.test.ts',
      'test/unit/csv-sheet.test.ts',
      'test/unit/custody.test.ts',
      'test/unit/customer-credit-hold.test.ts',
      'test/unit/customer-credit-refund-parity.test.ts',
      'test/unit/customer-credit-refund.test.ts',
      'test/unit/customer-decision-admission.test.ts',
      'test/unit/customer-link-days.test.ts',
      'test/unit/customer-link-protocol.test.ts',
      'test/unit/customization-ai-draft-gates.test.ts',
      'test/unit/customization-ai-draft-slice2.test.ts',
      'test/unit/customization-ai-draft.test.ts',
      'test/unit/customization-board.test.ts',
      'test/unit/customization-booking-set.test.ts',
      'test/unit/customization-booking-slot.test.ts',
      'test/unit/customization-calendar.test.ts',
      'test/unit/customization-display-limits.test.ts',
      'test/unit/customization-map.test.ts',
      'test/unit/customization-resource-rows.test.ts',
      'test/unit/customization-sandbox-step-cache.test.ts',
      'test/unit/customization-timeline-view.test.ts',
      'test/unit/customization-two-stage-draft.test.ts',
      'test/unit/customization-work-plan-waits.test.ts',
      'test/unit/customization-work-plan.test.ts',
      'test/unit/customization.test.ts',
      'test/unit/customize-forms.test.ts',
      'test/unit/customize-link-later.test.ts',
      'test/unit/customize-open.test.ts',
      'test/unit/customize-posting-rule.test.ts',
      'test/unit/customize-screen.test.ts',
      'test/unit/daily-work.test.ts',
      'test/unit/date-maths-member.test.ts',
      'test/unit/date-maths.test.ts',
      'test/unit/date-time-field.test.ts',
      'test/unit/dated-factor-oracle.test.ts',
      'test/unit/day-clock.test.ts',
      'test/unit/day-spans.test.ts',
      'test/unit/decisions-title-reads.test.ts',
      'test/unit/declare-budget-customize.test.ts',
      'test/unit/declare-buying-orders-customize.test.ts',
      'test/unit/declare-change-history-customize.test.ts',
      'test/unit/declare-clock-stages-customize.test.ts',
      'test/unit/declare-clock-start-customize.test.ts',
      'test/unit/declare-company-look-customize.test.ts',
      'test/unit/declare-cost-plan-customize.test.ts',
      'test/unit/declare-document-email-customize.test.ts',
      'test/unit/declare-due-terms-customize.test.ts',
      'test/unit/declare-engine-part-customize.test.ts',
      'test/unit/declare-expected-need-customize.test.ts',
      'test/unit/declare-far-dates-customize.test.ts',
      'test/unit/declare-file-import-customize.test.ts',
      'test/unit/declare-follower-customize.test.ts',
      'test/unit/declare-held-money-customize.test.ts',
      'test/unit/declare-journal-tax-customize.test.ts',
      'test/unit/declare-labour-cost-customize.test.ts',
      'test/unit/declare-made-plan-customize.test.ts',
      'test/unit/declare-matching-customize.test.ts',
      'test/unit/declare-menu-count-customize.test.ts',
      'test/unit/declare-menu-customize.test.ts',
      'test/unit/declare-monthly-books-customize.test.ts',
      'test/unit/declare-new-beside-customize.test.ts',
      'test/unit/declare-no-bill-yet-customize.test.ts',
      'test/unit/declare-numbering-customize.test.ts',
      'test/unit/declare-odd-rule-customize.test.ts',
      'test/unit/declare-ordered-cost-customize.test.ts',
      'test/unit/declare-other-names-customize.test.ts',
      'test/unit/declare-own-company-bills-customize.test.ts',
      'test/unit/declare-partner-codes-customize.test.ts',
      'test/unit/declare-permission-by-name-customize.test.ts',
      'test/unit/declare-place-plan-customize.test.ts',
      'test/unit/declare-prepared-bills-customize.test.ts',
      'test/unit/declare-ready-before-customize.test.ts',
      'test/unit/declare-ready-set-customize.test.ts',
      'test/unit/declare-record-codes-customize.test.ts',
      'test/unit/declare-record-copy-customize.test.ts',
      'test/unit/declare-record-tree-customize.test.ts',
      'test/unit/declare-result-mark-customize.test.ts',
      'test/unit/declare-row-rule-customize.test.ts',
      'test/unit/declare-stock-costs-customize.test.ts',
      'test/unit/declare-taken-limit-customize.test.ts',
      'test/unit/delivered-unit-customize.test.ts',
      'test/unit/delivered-unit-words.test.ts',
      'test/unit/derived-chains.test.ts',
      'test/unit/derived-value-member.test.ts',
      'test/unit/design-words.test.ts',
      'test/unit/design-writes.test.ts',
      'test/unit/dev-environment.test.ts',
      'test/unit/direct-delivery.test.ts',
      'test/unit/discovery-step.test.ts',
      'test/unit/dispatch-exact-set.test.ts',
      'test/unit/dispatch-timeline.test.ts',
      'test/unit/divide-amount.test.ts',
      'test/unit/docgen-bill-customize.test.ts',
      'test/unit/docgen-customize.test.ts',
      'test/unit/document-from-source.test.ts',
      'test/unit/document-match-customize.test.ts',
      'test/unit/document-part-return.test.ts',
      'test/unit/document-send.test.ts',
      'test/unit/document-tax-customize.test.ts',
      'test/unit/document-template-draft.test.ts',
      'test/unit/document-tolerance.test.ts',
      'test/unit/draft-head-start.test.ts',
      'test/unit/drawing-block.test.ts',
      'test/unit/drawing-frame.test.ts',
      'test/unit/drawing-upgrade.test.ts',
      'test/unit/due-again-customize.test.ts',
      'test/unit/early-out-cap.test.ts',
      'test/unit/early-out-earlier.test.ts',
      'test/unit/early-out-moved.test.ts',
      'test/unit/early-out-sums.test.ts',
      'test/unit/early-out.test.ts',
      'test/unit/engine-buttons-stored.test.ts',
      'test/unit/engine-one-list-away.test.ts',
      'test/unit/engine-sources.test.ts',
      'test/unit/engine-written.test.ts',
      'test/unit/enough-customize.test.ts',
      'test/unit/enough.test.ts',
      'test/unit/entered-units.test.ts',
      'test/unit/entry-take-back-reasons.test.ts',
      'test/unit/erasing-customize.test.ts',
      'test/unit/excel-file.test.ts',
      'test/unit/exchange-asks-customize.test.ts',
      'test/unit/exchange-asks-words.test.ts',
      'test/unit/expected-need.test.ts',
      'test/unit/expected-plan.test.ts',
      'test/unit/ext-fields.test.ts',
      'test/unit/fab-gaps-2.test.ts',
      'test/unit/fab-gaps-3-s1.test.ts',
      'test/unit/facts-of-dates-count.test.ts',
      'test/unit/facts-of-dates-design.test.ts',
      'test/unit/fee-with-time.test.ts',
      'test/unit/field-validation.test.ts',
      'test/unit/fields-naming-records.test.ts',
      'test/unit/file-check.test.ts',
      'test/unit/file-import-design.test.ts',
      'test/unit/file-import-plan.test.ts',
      'test/unit/file-layout.test.ts',
      'test/unit/file-rows.test.ts',
      'test/unit/file-taken-in.test.ts',
      'test/unit/file-text-missed.test.ts',
      'test/unit/file-text.test.ts',
      'test/unit/file-words.test.ts',
      'test/unit/files-fields.test.ts',
      'test/unit/filtered-aggregates-member.test.ts',
      'test/unit/filtered-aggregates.test.ts',
      'test/unit/find-and-notice.test.ts',
      'test/unit/find-parts.test.ts',
      'test/unit/finish-cost-live-bodies.test.ts',
      'test/unit/finished-goods.test.ts',
      'test/unit/first-guess.test.ts',
      'test/unit/first-page-customize.test.ts',
      'test/unit/first-stock-live-bodies.test.ts',
      'test/unit/fixed-asset-depreciation.test.ts',
      'test/unit/fixed-asset-review.test.ts',
      'test/unit/fixed-once-examples.test.ts',
      'test/unit/fixture-process.test.ts',
      'test/unit/form-fill-customize.test.ts',
      'test/unit/form-fill-proof.test.ts',
      'test/unit/form-fill-sheet.test.ts',
      'test/unit/form-fill.test.ts',
      'test/unit/form-musts.test.ts',
      'test/unit/formula-before-after.test.ts',
      'test/unit/formula-functions.test.ts',
      'test/unit/formula-rule.test.ts',
      'test/unit/formula-validation.test.ts',
      'test/unit/from-blank-debts.test.ts',
      'test/unit/g16-linked-reads-s2.test.ts',
      'test/unit/g16-linked-reads.test.ts',
      'test/unit/gathered-cost.test.ts',
      'test/unit/given-text.test.ts',
      'test/unit/goods-between.test.ts',
      'test/unit/goods-marks-customize.test.ts',
      'test/unit/guard-move-customize.test.ts',
      'test/unit/hand-screens-parts.test.ts',
      'test/unit/hire-correct-customize.test.ts',
      'test/unit/hire-correct-one-sum.test.ts',
      'test/unit/hire-correct-put-right.test.ts',
      'test/unit/hire-correct-stock.test.ts',
      'test/unit/hire-right.test.ts',
      'test/unit/hold-edit.test.ts',
      'test/unit/hold-writers.test.ts',
      'test/unit/import-profile.test.ts',
      'test/unit/intercompany-review.test.ts',
      'test/unit/inventory-costing-property.test.ts',
      'test/unit/inventory-costing.test.ts',
      'test/unit/inventory-definition.test.ts',
      'test/unit/inventory-valuation.test.ts',
      'test/unit/invoice-words.test.ts',
      'test/unit/item-costs.test.ts',
      'test/unit/item-flow-customize.test.ts',
      'test/unit/item-followed.test.ts',
      'test/unit/job-gaps-276.test.ts',
      'test/unit/kept-records.test.ts',
      'test/unit/kind-count.test.ts',
      'test/unit/label-key.test.ts',
      'test/unit/label-paper.test.ts',
      'test/unit/labour-cost-routes.test.ts',
      'test/unit/language-conformance-ledger.test.ts',
      'test/unit/language-coverage-credit.test.ts',
      'test/unit/layout-show-when.test.ts',
      'test/unit/learn-guide.test.ts',
      'test/unit/learn-tour.test.ts',
      'test/unit/ledger-dimensions.test.ts',
      'test/unit/ledger-groups.test.ts',
      'test/unit/ledger-posting-coverage.test.ts',
      'test/unit/ledger-report.test.ts',
      'test/unit/ledger-result-read.test.ts',
      'test/unit/line-account.test.ts',
      'test/unit/line-count.test.ts',
      'test/unit/line-fill-append.test.ts',
      'test/unit/line-fill-member.test.ts',
      'test/unit/line-fill.test.ts',
      'test/unit/line-host.test.ts',
      'test/unit/line-hours-words.test.ts',
      'test/unit/line-logical-field.test.ts',
      'test/unit/line-move.test.ts',
      'test/unit/line-prices.test.ts',
      'test/unit/line-pricing.test.ts',
      'test/unit/line-rows.test.ts',
      'test/unit/line-stock-customize.test.ts',
      'test/unit/line-stock-hold.test.ts',
      'test/unit/line-stock-part-returns.test.ts',
      'test/unit/line-stock-sets.test.ts',
      'test/unit/line-totals.test.ts',
      'test/unit/linear-text.test.ts',
      'test/unit/lines-follow.test.ts',
      'test/unit/link-later-counted.test.ts',
      'test/unit/link-later.test.ts',
      'test/unit/link-set-dependents.test.ts',
      'test/unit/link-set-later.test.ts',
      'test/unit/link-start.test.ts',
      'test/unit/linked-document-options.test.ts',
      'test/unit/linked-has.test.ts',
      'test/unit/linked-move-approval.test.ts',
      'test/unit/linked-paper.test.ts',
      'test/unit/linked-step-move.test.ts',
      'test/unit/linked-step-return.test.ts',
      'test/unit/linked-step-witness.test.ts',
      'test/unit/linked-step.test.ts',
      'test/unit/linked-view-filter.test.ts',
      'test/unit/list-display-state.test.ts',
      'test/unit/list-file.test.ts',
      'test/unit/list-look.test.ts',
      'test/unit/lists-meet-holds.test.ts',
      'test/unit/live-chance-1.test.ts',
      'test/unit/live-chance-2.test.ts',
      'test/unit/live-chance-3.test.ts',
      'test/unit/live-chance-4.test.ts',
      'test/unit/live-chance-5.test.ts',
      'test/unit/live-chance-6.test.ts',
      'test/unit/live-change.test.ts',
      'test/unit/live-joined.test.ts',
      'test/unit/live-parts.test.ts',
      'test/unit/live-read-s1.test.ts',
      'test/unit/live-with.test.ts',
      'test/unit/location-definition.test.ts',
      'test/unit/lock-order.test.ts',
      'test/unit/locked-stages.test.ts',
      'test/unit/logic-block-review-fixes.test.ts',
      'test/unit/logic-block-use.test.ts',
      'test/unit/logic-block.test.ts',
      'test/unit/logical-field.test.ts',
      'test/unit/long-list-words.test.ts',
      'test/unit/lost-right-refused.test.ts',
      'test/unit/lost-unit-design.test.ts',
      'test/unit/lot-expiry.test.ts',
      'test/unit/made-plan.test.ts',
      'test/unit/made-totals.test.ts',
      'test/unit/made-unit.test.ts',
      'test/unit/mail-outlook.test.ts',
      'test/unit/mail-parts.test.ts',
      'test/unit/mail-server-reading.test.ts',
      'test/unit/mail-server-transport.test.ts',
      'test/unit/many-makers.test.ts',
      'test/unit/map-imagery.test.ts',
      'test/unit/mark-up.test.ts',
      'test/unit/match-clearing.test.ts',
      'test/unit/match-rule.test.ts',
      'test/unit/match-variance.test.ts',
      'test/unit/menu-count-memory.test.ts',
      'test/unit/menu-suggestion.test.ts',
      'test/unit/merge-costs.test.ts',
      'test/unit/merge-live-bodies.test.ts',
      'test/unit/merge-owed.test.ts',
      'test/unit/merge-points-at.test.ts',
      'test/unit/merge-queue.test.ts',
      'test/unit/mirror-refusal.test.ts',
      'test/unit/module-provider-error-mappings.test.ts',
      'test/unit/money-asks.test.ts',
      'test/unit/money-text.test.ts',
      'test/unit/monthly-books.test.ts',
      'test/unit/move-approval-form.test.ts',
      'test/unit/move-kind.test.ts',
      'test/unit/named-approver.test.ts',
      'test/unit/named-records.test.ts',
      'test/unit/new-change-kind.test.ts',
      'test/unit/new-record-proposal.test.ts',
      'test/unit/next-step.test.ts',
      'test/unit/no-bill-yet-work.test.ts',
      'test/unit/numbers-many.test.ts',
      'test/unit/observability.test.ts',
      'test/unit/old-books-turn.test.ts',
      'test/unit/older-links.test.ts',
      'test/unit/older-may-lack.test.ts',
      'test/unit/one-at-a-time.test.ts',
      'test/unit/one-of-several-fields.test.ts',
      'test/unit/open-beside.test.ts',
      'test/unit/open-item-carry-in.test.ts',
      'test/unit/open-item-customize.test.ts',
      'test/unit/open-item-detail.test.ts',
      'test/unit/open-item-history.test.ts',
      'test/unit/open-item-issue-apply.test.ts',
      'test/unit/open-item-line-cost-object.test.ts',
      'test/unit/open-item-posting-customize.test.ts',
      'test/unit/openai-model.test.ts',
      'test/unit/opened-fills.test.ts',
      'test/unit/opened-stages.test.ts',
      'test/unit/opening-bills-customize.test.ts',
      'test/unit/outside-door.test.ts',
      'test/unit/outside-form.test.ts',
      'test/unit/outside-page-stored.test.ts',
      'test/unit/outside-page.test.ts',
      'test/unit/outside-view-customize.test.ts',
      'test/unit/own-company-bills.test.ts',
      'test/unit/own-credit-read.test.ts',
      'test/unit/own-page-drawn.test.ts',
      'test/unit/own-page.test.ts',
      'test/unit/own-result-customize.test.ts',
      'test/unit/pack-postgres-shards.test.ts',
      'test/unit/page-look.test.ts',
      'test/unit/paid-amount.test.ts',
      'test/unit/pairs-fix.test.ts',
      'test/unit/paper-bill-lines-behavior.test.ts',
      'test/unit/paper-choice-guards.test.ts',
      'test/unit/paper-gaps.test.ts',
      'test/unit/paper-gather-behavior.test.ts',
      'test/unit/paper-lines.test.ts',
      'test/unit/paper-money-behavior.test.ts',
      'test/unit/paper-names.test.ts',
      'test/unit/paper-undo-behavior.test.ts',
      'test/unit/part-for-record.test.ts',
      'test/unit/part-pairs-1.test.ts',
      'test/unit/part-pairs-10.test.ts',
      'test/unit/part-pairs-2.test.ts',
      'test/unit/part-pairs-3.test.ts',
      'test/unit/part-pairs-4.test.ts',
      'test/unit/part-pairs-5.test.ts',
      'test/unit/part-pairs-6.test.ts',
      'test/unit/part-pairs-7.test.ts',
      'test/unit/part-pairs-8.test.ts',
      'test/unit/part-pairs-9.test.ts',
      'test/unit/part-pairs.test.ts',
      'test/unit/part-put-away.test.ts',
      'test/unit/part-reads.test.ts',
      'test/unit/parts-away-places.test.ts',
      'test/unit/parts-away-read.test.ts',
      'test/unit/parts-away-wall.test.ts',
      'test/unit/parts-away.test.ts',
      'test/unit/parts-by-section.test.ts',
      'test/unit/party-definition.test.ts',
      'test/unit/passing-cause.test.ts',
      'test/unit/pasted-rows.test.ts',
      'test/unit/pause-rent-amounts.test.ts',
      'test/unit/pause-rent-customize.test.ts',
      'test/unit/pay-file-customize.test.ts',
      'test/unit/payment-door.test.ts',
      'test/unit/payment-service.test.ts',
      'test/unit/pick-sheet.test.ts',
      'test/unit/picture.test.ts',
      'test/unit/place-plan-day.test.ts',
      'test/unit/place-plan-route.test.ts',
      'test/unit/placed-things.test.ts',
      'test/unit/plan-dates.test.ts',
      'test/unit/posted-freeze.test.ts',
      'test/unit/postgres-failure-log.test.ts',
      'test/unit/posting-rule.test.ts',
      'test/unit/prepaid-costs.test.ts',
      'test/unit/prepared-closed-box.test.ts',
      'test/unit/prepared-credit-words.test.ts',
      'test/unit/prepared-template.test.ts',
      'test/unit/press-undo.test.ts',
      'test/unit/pressed-words.test.ts',
      'test/unit/price-days.test.ts',
      'test/unit/price-kind-forms.test.ts',
      'test/unit/price-kind.test.ts',
      'test/unit/priced-supply.test.ts',
      'test/unit/prices-home.test.ts',
      'test/unit/pricing-opening.test.ts',
      'test/unit/production-start.test.ts',
      'test/unit/program-door.test.ts',
      'test/unit/program-fields-closed.test.ts',
      'test/unit/program-process.test.ts',
      'test/unit/progress-binder.test.ts',
      'test/unit/progress-chain.test.ts',
      'test/unit/proof-refusals.test.ts',
      'test/unit/proof2-refusals.test.ts',
      'test/unit/proof3-refusals.test.ts',
      'test/unit/publish-set-review.test.ts',
      'test/unit/publish-set.test.ts',
      'test/unit/publish-speed-memos.test.ts',
      'test/unit/published-posting-requirements.test.ts',
      'test/unit/published-stock-access-read.test.ts',
      'test/unit/published-stock-access.test.ts',
      'test/unit/published-stock-books-facts.test.ts',
      'test/unit/published-stock-books-selection.test.ts',
      'test/unit/query-catalog-memo.test.ts',
      'test/unit/rate-asks.test.ts',
      'test/unit/rate-card.test.ts',
      'test/unit/rate-other-form.test.ts',
      'test/unit/rate-prices.test.ts',
      'test/unit/rate-start-lengths.test.ts',
      'test/unit/rate-start-search.test.ts',
      'test/unit/rate-start.test.ts',
      'test/unit/rated-sources.test.ts',
      'test/unit/reached-percentages.test.ts',
      'test/unit/reader-rung-registry.test.ts',
      'test/unit/ready-made-set-sources.test.ts',
      'test/unit/ready-role.test.ts',
      'test/unit/ready-to-bill.test.ts',
      'test/unit/ready-to-check.test.ts',
      'test/unit/receipt-issue-reversal.test.ts',
      'test/unit/receipt-issue-stage.test.ts',
      'test/unit/receipt-reversal-history.test.ts',
      'test/unit/receipt-reversal-stage.test.ts',
      'test/unit/recognition.test.ts',
      'test/unit/record-additions.test.ts',
      'test/unit/record-changes.test.ts',
      'test/unit/record-fact-values.test.ts',
      'test/unit/record-facts.test.ts',
      'test/unit/record-finish-lists.test.ts',
      'test/unit/record-finish.test.ts',
      'test/unit/record-follows-press.test.ts',
      'test/unit/record-hold-model.test.ts',
      'test/unit/record-id.test.ts',
      'test/unit/record-import-csv.test.ts',
      'test/unit/record-import-task.test.ts',
      'test/unit/record-invoiced-words.test.ts',
      'test/unit/record-line-move-behavior.test.ts',
      'test/unit/record-make-behavior.test.ts',
      'test/unit/record-make-undo-behavior.test.ts',
      'test/unit/record-move-after.test.ts',
      'test/unit/record-pairs-customize.test.ts',
      'test/unit/record-parts.test.ts',
      'test/unit/record-profitability-web.test.ts',
      'test/unit/record-read-query.test.ts',
      'test/unit/record-stays.test.ts',
      'test/unit/record-tree-page.test.ts',
      'test/unit/record-tree-stays.test.ts',
      'test/unit/record-type-reuse.test.ts',
      'test/unit/record-under.test.ts',
      'test/unit/record-wait-ring.test.ts',
      'test/unit/record-wait-truth.test.ts',
      'test/unit/record-writer-request-key.test.ts',
      'test/unit/refusal-words.test.ts',
      'test/unit/refused-goods.test.ts',
      'test/unit/regen-shared.test.ts',
      'test/unit/remerge-packet.test.ts',
      'test/unit/reminder-deadline.test.ts',
      'test/unit/rent-stops-customize.test.ts',
      'test/unit/report-authorization.test.ts',
      'test/unit/report-chart.test.ts',
      'test/unit/report-field-bindings.test.ts',
      'test/unit/report-offers-saved.test.ts',
      'test/unit/report-period.test.ts',
      'test/unit/report-pivot.test.ts',
      'test/unit/report-two.test.ts',
      'test/unit/request-work-meter.test.ts',
      'test/unit/reservation-capacity.test.ts',
      'test/unit/reservation-line-figures.test.ts',
      'test/unit/reservation-line-read.test.ts',
      'test/unit/reservation-order-line.test.ts',
      'test/unit/reservation-place-figures.test.ts',
      'test/unit/reservation-source.test.ts',
      'test/unit/resolved-values.test.ts',
      'test/unit/retired-plan-cache.test.ts',
      'test/unit/return-credit.test.ts',
      'test/unit/returned-unit.test.ts',
      'test/unit/reverse-on-surface.test.ts',
      'test/unit/reviewed-text.test.ts',
      'test/unit/reworded-kinds-1.test.ts',
      'test/unit/reworded-kinds-2.test.ts',
      'test/unit/reworded-kinds-3.test.ts',
      'test/unit/reworded-kinds-4.test.ts',
      'test/unit/role-choices.test.ts',
      'test/unit/role-line.test.ts',
      'test/unit/role-papers.test.ts',
      'test/unit/role-reads.test.ts',
      'test/unit/role-sends.test.ts',
      'test/unit/role-shared-tables.test.ts',
      'test/unit/role-shared.test.ts',
      'test/unit/role-tree-customize.test.ts',
      'test/unit/rollups-nested.test.ts',
      'test/unit/route-check.test.ts',
      'test/unit/route-search.test.ts',
      'test/unit/route-standing.test.ts',
      'test/unit/route-turns.test.ts',
      'test/unit/route-wishes.test.ts',
      'test/unit/row-paper-layout.test.ts',
      'test/unit/row-paper-share.test.ts',
      'test/unit/row-papers.test.ts',
      'test/unit/row-rule-learn.test.ts',
      'test/unit/row-rule-waits.test.ts',
      'test/unit/row-rules-shut.test.ts',
      'test/unit/row-rules.test.ts',
      'test/unit/rows-pages-replay.test.ts',
      'test/unit/said-account.test.ts',
      'test/unit/said-entry.test.ts',
      'test/unit/sales-tax-form.test.ts',
      'test/unit/sales-tax-page.test.ts',
      'test/unit/same-name-customize.test.ts',
      'test/unit/same-record.test.ts',
      'test/unit/scanner-limits.test.ts',
      'test/unit/schedule-spread.test.ts',
      'test/unit/schedule-work.test.ts',
      'test/unit/search-key.test.ts',
      'test/unit/sell-home.test.ts',
      'test/unit/send-step.test.ts',
      'test/unit/settled-plan.test.ts',
      'test/unit/setup-check.test.ts',
      'test/unit/setup-findings.test.ts',
      'test/unit/several-units-forms.test.ts',
      'test/unit/several-units-twice.test.ts',
      'test/unit/several-units.test.ts',
      'test/unit/shared-names.test.ts',
      'test/unit/shop-several.test.ts',
      'test/unit/shop-stock.test.ts',
      'test/unit/side-page.test.ts',
      'test/unit/signature-receipt.test.ts',
      'test/unit/signature-slot-admission.test.ts',
      'test/unit/signature-slot-consent-plan.test.ts',
      'test/unit/signature-slot-customize.test.ts',
      'test/unit/signature-slot-form.test.ts',
      'test/unit/signed-move.test.ts',
      'test/unit/site-guest.test.ts',
      'test/unit/site-limits.test.ts',
      'test/unit/site.test.ts',
      'test/unit/small-cures.test.ts',
      'test/unit/small-gaps-275.test.ts',
      'test/unit/small-picture.test.ts',
      'test/unit/sole-owner-sentences.test.ts',
      'test/unit/source-ask.test.ts',
      'test/unit/source-explain.test.ts',
      'test/unit/source-lists.test.ts',
      'test/unit/source-report-choice.test.ts',
      'test/unit/source-report-form.test.ts',
      'test/unit/source-report-lists.test.ts',
      'test/unit/source-report-replay.test.ts',
      'test/unit/source-report-rights.test.ts',
      'test/unit/source-report-walks.test.ts',
      'test/unit/source-report.test.ts',
      'test/unit/staff-activation-failure-text.test.ts',
      'test/unit/staff-customize.test.ts',
      'test/unit/staff-draft-steps.test.ts',
      'test/unit/staff-drafting-setting.test.ts',
      'test/unit/staff-housekeeping.test.ts',
      'test/unit/staff-names.test.ts',
      'test/unit/staff-people-check.test.ts',
      'test/unit/staff-programs.test.ts',
      'test/unit/staff-provider-key.test.ts',
      'test/unit/staff-review-kinds.test.ts',
      'test/unit/staff-role-selection.test.ts',
      'test/unit/staff-role-terms.test.ts',
      'test/unit/staff-services.test.ts',
      'test/unit/stage-and-button.test.ts',
      'test/unit/standing-acts.test.ts',
      'test/unit/standing-wish.test.ts',
      'test/unit/standing-yes-reads.test.ts',
      'test/unit/starter-bill-first.test.ts',
      'test/unit/starter-complete-orders.test.ts',
      'test/unit/starter-complete-own.test.ts',
      'test/unit/starter-complete.test.ts',
      'test/unit/starter-install.test.ts',
      'test/unit/starting-values.test.ts',
      'test/unit/statement-file.test.ts',
      'test/unit/step-actions.test.ts',
      'test/unit/step-buttons.test.ts',
      'test/unit/step-catalog.test.ts',
      'test/unit/step-deadline.test.ts',
      'test/unit/step-edges.test.ts',
      'test/unit/step-field.test.ts',
      'test/unit/step-list.test.ts',
      'test/unit/step-needs.test.ts',
      'test/unit/step-posting-words.test.ts',
      'test/unit/step-posting.test.ts',
      'test/unit/steps-beside-others.test.ts',
      'test/unit/steps-that-stay.test.ts',
      'test/unit/still-to-come.test.ts',
      'test/unit/stock-action-meaning.test.ts',
      'test/unit/stock-difference-live-bodies.test.ts',
      'test/unit/stock-difference.test.ts',
      'test/unit/stock-dimensions.test.ts',
      'test/unit/stock-hold-binding.test.ts',
      'test/unit/stock-hold-customize.test.ts',
      'test/unit/stock-issue-cost-object.test.ts',
      'test/unit/stock-lists-without-orders.test.ts',
      'test/unit/stock-source-own-documents.test.ts',
      'test/unit/stock-tracking-binding.test.ts',
      'test/unit/stock-tracking-screen.test.ts',
      'test/unit/stored-parents.test.ts',
      'test/unit/stored-release-proof.test.ts',
      'test/unit/stored-release-reads-shipped.test.ts',
      'test/unit/stored-release-reads.test.ts',
      'test/unit/stored-set-replay.test.ts',
      'test/unit/stored-start-chains.test.ts',
      'test/unit/stored-start-combined.test.ts',
      'test/unit/stored-start-kinds.test.ts',
      'test/unit/stored-start-removals.test.ts',
      'test/unit/structure.test.ts',
      'test/unit/supplier-credit.test.ts',
      'test/unit/supplier-money.test.ts',
      'test/unit/supplier-tax-design.test.ts',
      'test/unit/surface-assets.test.ts',
      'test/unit/surface-presentation.test.ts',
      'test/unit/take-quantity.test.ts',
      'test/unit/taken-billing.test.ts',
      'test/unit/taken-off-options.test.ts',
      'test/unit/taken-titles.test.ts',
      'test/unit/task-dismiss-edit.test.ts',
      'test/unit/task-journal-refused-missing.test.ts',
      'test/unit/task-refusal-certainty.test.ts',
      'test/unit/task-sections.test.ts',
      'test/unit/tax-boxes.test.ts',
      'test/unit/tax-catalog-bindings.test.ts',
      'test/unit/tax-in-cost.test.ts',
      'test/unit/tax-proofs.test.ts',
      'test/unit/tax-report-page.test.ts',
      'test/unit/tax-rules-form.test.ts',
      'test/unit/three-in-one-setup.test.ts',
      'test/unit/ticked-button-customize.test.ts',
      'test/unit/time-billing.test.ts',
      'test/unit/time-clock-customize.test.ts',
      'test/unit/time-clock-web.test.ts',
      'test/unit/time-correction-words.test.ts',
      'test/unit/time-corrections.test.ts',
      'test/unit/time-price.test.ts',
      'test/unit/time-totals.test.ts',
      'test/unit/timeline-chart.test.ts',
      'test/unit/together-sources.test.ts',
      'test/unit/totals-kept.test.ts',
      'test/unit/totals-line.test.ts',
      'test/unit/totals-shown.test.ts',
      'test/unit/trail-black-out.test.ts',
      'test/unit/try-it-price.test.ts',
      'test/unit/try-it.test.ts',
      'test/unit/ui-gaps-1.test.ts',
      'test/unit/unique-scope.test.ts',
      'test/unit/unit-down.test.ts',
      'test/unit/unit-exchange-customize.test.ts',
      'test/unit/unit-exchange-page.test.ts',
      'test/unit/unit-parts.test.ts',
      'test/unit/unit-stock-compile.test.ts',
      'test/unit/unit-stock-customize.test.ts',
      'test/unit/universal-calculations-2.test.ts',
      'test/unit/universal-calculations.test.ts',
      'test/unit/upgrade-answer-holds.test.ts',
      'test/unit/upgrade-answers-again.test.ts',
      'test/unit/upgrade-answers-page.test.ts',
      'test/unit/upgrade-left-out-stays.test.ts',
      'test/unit/upgrade-staging-retry.test.ts',
      'test/unit/upgrade-stands.test.ts',
      'test/unit/ux-empty-wording.test.ts',
      'test/unit/verification-cleanup-order.test.ts',
      'test/unit/verification-leftovers.test.ts',
      'test/unit/verification-sentence-ports.test.ts',
      'test/unit/view-conditions.test.ts',
      'test/unit/viewer-filters.test.ts',
      'test/unit/visible-text.test.ts',
      'test/unit/waiting-stock.test.ts',
      'test/unit/web-surface-generic-styling-ratchet.test.ts',
      'test/unit/web-surface-hex-literal-ratchet.test.ts',
      'test/unit/when-then-design.test.ts',
      'test/unit/whole-shops-amounts.test.ts',
      'test/unit/withheld-list-names.test.ts',
      'test/unit/words-agreed.test.ts',
      'test/unit/words-at-end.test.ts',
      'test/unit/work-log-customize.test.ts',
      'test/unit/work-log-web.test.ts',
      'test/unit/work-plan-made-up-shops.test.ts',
      'test/unit/work-plan-read.test.ts',
      'test/unit/work-plan-times.test.ts',
      'test/unit/work-plan-waits.test.ts',
      'test/unit/work-plan.test.ts',
      'test/unit/worked-lines.test.ts',
      'test/unit/workflow-clock.test.ts',
      'test/unit/workflow-condition-replay.test.ts',
      'test/unit/workflow-conditions.test.ts',
      'test/unit/workflow-engine-readers.test.ts',
      'test/unit/workflow-happened.test.ts',
      'test/unit/workflow-papers.test.ts',
      'test/unit/workflow-picture.test.ts',
      'test/unit/workflow-triggers.test.ts',
      'test/unit/workspace-contract.test.ts',
      'test/unit/write-off.test.ts',
      'test/unit/x3-guarded-moves.test.ts',
      'test/unit/x30-approval-block.test.ts',
      'test/unit/x30-capability-moves.test.ts',
      'test/unit/xlsx-writer.test.ts',
      'test/unit/zone-data-entries.test.ts',
      'test/unit/zone-data-guard.test.ts',
    ],
    // CI-SPEED-4: one ci.yml `unit` matrix job runs each part; every file
    // runs in exactly one, and test:unit:core runs them all in order.
    parts: [
      'test:unit:core:1',
      'test:unit:core:2',
      'test:unit:core:3',
      'test:unit:core:4',
      'test:unit:core:5',
      'test:unit:core:6',
      'test:unit:core:7',
      'test:unit:core:8',
      'test:unit:core:9',
      'test:unit:core:10',
      'test:unit:core:11',
      'test:unit:core:12',
      'test:unit:core:13',
    ],
    script: 'test:unit:core',
  },
  {
    discoveryPattern:
      'test/unit/{{fab-project,rental-customize,dist,handyman,logistics}-discovery,combined-business-compose,resource-allocation,language-coverage-recursion}.test.ts',
    expectedFiles: [
      'test/unit/combined-business-compose.test.ts',
      'test/unit/dist-discovery.test.ts',
      'test/unit/fab-project-discovery.test.ts',
      'test/unit/handyman-discovery.test.ts',
      'test/unit/language-coverage-recursion.test.ts',
      'test/unit/logistics-discovery.test.ts',
      'test/unit/rental-customize-discovery.test.ts',
      'test/unit/resource-allocation.test.ts',
    ],
    script: 'test:unit:walkthroughs',
  },
  {
    discoveryPattern: 'test/unit/customization-upgrade.test.ts',
    expectedFiles: ['test/unit/customization-upgrade.test.ts'],
    script: 'test:unit:upgrade',
  },
  {
    discoveryPattern: 'test/unit/compile-perf-combined.test.ts',
    expectedFiles: ['test/unit/compile-perf-combined.test.ts'],
    script: 'test:unit:compile-perf',
  },
  {
    discoveryPattern: 'test/compiler/**/*.test.ts',
    excludedFiles: ['test/compiler/performance-budget.test.ts'],
    expectedFiles: [
      'test/compiler/adopted-language-shape.test.ts',
      'test/compiler/app-size-limits.test.ts',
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
      'test/compiler/report-analysis.test.ts',
      'test/compiler/report-company-access.test.ts',
      'test/compiler/reversibility-census.test.ts',
      'test/compiler/shipped-design-censuses.test.ts',
    ],
    script: 'test:compiler',
  },
  {
    discoveryPattern: 'test/compiler/performance-budget.test.ts',
    expectedFiles: ['test/compiler/performance-budget.test.ts'],
    script: 'test:performance',
  },
  {
    discoveryPattern: 'test/integration/**/*.test.ts',
    expectedFiles: [
      'test/integration/billing-booking-possession.test.ts',
      'test/integration/billing-drafts.test.ts',
      'test/integration/billing-quote.test.ts',
      'test/integration/billing-release.test.ts',
      'test/integration/billing-rules.test.ts',
      'test/integration/catalog-runtime.test.ts',
      'test/integration/code-room-away.test.ts',
      'test/integration/code-room.test.ts',
      'test/integration/disclosure-tier-round-trip.test.ts',
      'test/integration/document-http.test.ts',
      'test/integration/document-pdf.test.ts',
      'test/integration/engine-role-binding.test.ts',
      'test/integration/field-kind-round-trip.test.ts',
      'test/integration/file-pictures.test.ts',
      'test/integration/location-runtime.test.ts',
      'test/integration/module-runtime.test.ts',
      'test/integration/module-storage-transition.test.ts',
      'test/integration/module-write-invariants.test.ts',
      'test/integration/observability-ci-contract.test.ts',
      'test/integration/party-runtime.test.ts',
      'test/integration/pinned-catalog-memo.test.ts',
      'test/integration/reference-picker-start-browser.test.ts',
      'test/integration/review-request-list-browser.test.ts',
      'test/integration/security-scan-contract.test.ts',
      'test/integration/semantic-gateways.test.ts',
      'test/integration/semantic-query-legal-entity-scope.test.ts',
      'test/integration/surface-data-binding.test.ts',
      'test/integration/table-behavior.test.ts',
      'test/integration/toolchain-contract.test.ts',
      'test/integration/trust-substrate.test.ts',
      'test/integration/workflow-admission.test.ts',
      'test/integration/workflow-flow.test.ts',
      'test/integration/workflow-host.test.ts',
    ],
    script: 'test:integration',
  },
  {
    discoveryPattern: 'test/architecture/**/*.test.ts',
    excludedFiles: [
      'test/architecture/preflight.test.ts',
      'test/architecture/record-claim-fidelity.test.ts',
      'test/architecture/test-lock-observability.test.ts',
    ],
    expectedFiles: [
      'test/architecture/act-savepoints.test.ts',
      'test/architecture/block-pairs.test.ts',
      'test/architecture/books-readers.test.ts',
      'test/architecture/broken-build-stop.test.ts',
      'test/architecture/build-mode.test.ts',
      'test/architecture/built-in-orders-exit.test.ts',
      'test/architecture/business-calendar.test.ts',
      'test/architecture/canonical-contracts-purity.test.ts',
      'test/architecture/ci-checkout.test.ts',
      'test/architecture/ci-main-push.test.ts',
      'test/architecture/ci-tiers.test.ts',
      'test/architecture/code-room-boundary.test.ts',
      'test/architecture/company-set-up.test.ts',
      'test/architecture/compiler-hermeticity.test.ts',
      'test/architecture/config-statements.test.ts',
      'test/architecture/connector-egress-sites.test.ts',
      'test/architecture/customization-sandbox-boundary.test.ts',
      'test/architecture/dependency-boundaries.test.ts',
      'test/architecture/drawings-not-shipped.test.ts',
      'test/architecture/evidence-on-demand.test.ts',
      'test/architecture/expected-red-live-target.test.ts',
      'test/architecture/file-read-core.test.ts',
      'test/architecture/first-guess.test.ts',
      'test/architecture/general-blocks.test.ts',
      'test/architecture/install-chromium.test.ts',
      'test/architecture/item-followed-readers.test.ts',
      'test/architecture/ledger-journal-core.test.ts',
      'test/architecture/link-set-dependents.test.ts',
      'test/architecture/live-parts.test.ts',
      'test/architecture/logic-block-authority.test.ts',
      'test/architecture/main-push.test.ts',
      'test/architecture/merged-steps.test.ts',
      'test/architecture/module-conformance-runtime.test.ts',
      'test/architecture/module-press-law.test.ts',
      'test/architecture/must-readers.test.ts',
      'test/architecture/one-copy.test.ts',
      'test/architecture/part-doors.test.ts',
      'test/architecture/pilot-identity-boundary.test.ts',
      'test/architecture/pr-narrow-reuse.test.ts',
      'test/architecture/pr-records-reuse.test.ts',
      'test/architecture/press-undo-tables.test.ts',
      'test/architecture/proven-reuse.test.ts',
      'test/architecture/ready-before-doors.test.ts',
      'test/architecture/record-creation-writers.test.ts',
      'test/architecture/record-names.test.ts',
      'test/architecture/record-state-writers.test.ts',
      'test/architecture/record-table-writes.test.ts',
      'test/architecture/refusal-words.test.ts',
      'test/architecture/release-activation-boundary.test.ts',
      'test/architecture/release-persistence-boundary.test.ts',
      'test/architecture/release-size.test.ts',
      'test/architecture/renumber.test.ts',
      'test/architecture/repository-hygiene.test.ts',
      'test/architecture/request-runtime-view-boundary.test.ts',
      'test/architecture/reviewed-text.test.ts',
      'test/architecture/run-commit-check.test.ts',
      'test/architecture/storage-grant-lock-order.test.ts',
      'test/architecture/surface-data-binding.test.ts',
      'test/architecture/surface-grammar-conformance.test.ts',
      'test/architecture/surface-runtime-seam.test.ts',
      'test/architecture/tenant-completeness.test.ts',
      'test/architecture/test-reachability.test.ts',
      'test/architecture/type-check-parts.test.ts',
      'test/architecture/ux-grammar-skill.test.ts',
      'test/architecture/who-acts.test.ts',
      'test/architecture/write-fence-placement.test.ts',
      'test/architecture/x30-line-writer-header-lock.test.ts',
    ],
    script: 'test:architecture',
  },
  {
    discoveryPattern:
      'test/architecture/{preflight,record-claim-fidelity,test-lock-observability}.test.ts',
    expectedFiles: [
      'test/architecture/preflight.test.ts',
      'test/architecture/record-claim-fidelity.test.ts',
      'test/architecture/test-lock-observability.test.ts',
    ],
    script: 'test:architecture:long',
  },
  {
    discoveryPattern: 'test/agent/**/*.test.ts',
    expectedFiles: [
      'test/agent/assistant-endpoint.test.ts',
      'test/agent/booking-slot-assistant.test.ts',
      'test/agent/business-map.test.ts',
      'test/agent/capability-coverage.test.ts',
      'test/agent/catalog-discovery.test.ts',
      'test/agent/location-discovery.test.ts',
      'test/agent/operations-agent.test.ts',
      'test/agent/party-discovery.test.ts',
    ],
    script: 'test:agent',
  },
  // HOT-FILES-1: the PostgreSQL suites are not listed here. Each test file
  // names its suite in its own `// postgres-suite:` tag; the test below checks
  // every package script runs exactly the files its tag names.
] as const;

interface ShellToken {
  readonly quoted: boolean;
  readonly value: string;
}

function gitFiles(arguments_: readonly string[]): string[] {
  return execFileSync('git', [...arguments_], {
    encoding: 'utf8',
  })
    .split('\0')
    .filter(Boolean)
    .sort();
}

test('tracked files exclude local, generated, and alternate-toolchain artifacts', () => {
  const trackedFiles = gitFiles(['ls-files', '-z']);
  const forbiddenDirectories = new Set([
    'build',
    'coverage',
    'dist',
    'node_modules',
    'playwright-report',
    'test-results',
    'tmp',
  ]);
  const alternateLockfiles = new Set([
    'bun.lock',
    'bun.lockb',
    'npm-shrinkwrap.json',
    'package-lock.json',
    'yarn.lock',
  ]);

  const forbidden = trackedFiles.filter((path) => {
    const segments = path.split('/');
    const basename = segments.at(-1) ?? '';
    if (segments.some((segment) => forbiddenDirectories.has(segment))) {
      return true;
    }
    if (alternateLockfiles.has(basename)) return true;
    if (/^\.env(?:\.|$)/u.test(basename)) {
      return !/^\.env\.(?:example|template)$/u.test(basename);
    }
    return (
      basename === '.DS_Store' ||
      basename.endsWith('.local') ||
      basename.endsWith('.log') ||
      basename.endsWith('.db') ||
      basename.endsWith('.db-shm') ||
      basename.endsWith('.db-wal') ||
      basename.endsWith('.tsbuildinfo')
    );
  });

  assert.deepEqual(forbidden, []);
});

test('no ignored artifact is force-added to the repository', () => {
  const ignoredTrackedFiles = gitFiles([
    'ls-files',
    '--cached',
    '--ignored',
    '--exclude-standard',
    '-z',
  ]);

  assert.deepEqual(ignoredTrackedFiles, []);
});

test('suite commands exactly cover all independently discovered test files', () => {
  const packageJson = JSON.parse(readFileSync(packagePath, 'utf8')) as {
    scripts?: Record<string, string>;
  };
  const scripts = packageJson.scripts ?? {};

  for (const suite of suiteDefinitions) {
    const scriptNames: readonly string[] =
      'parts' in suite ? suite.parts : [suite.script];
    if ('parts' in suite) {
      // The aggregate runs each part once, in order, and nothing else.
      assert.equal(
        scripts[suite.script],
        `node scripts/run-with-test-lock.mjs shared -- bash -c '${suite.parts
          .map((part) => `corepack pnpm ${part}`)
          .join(' && ')}'`,
        `${suite.script} does not run exactly its parts`,
      );
    }
    const command = scriptNames
      .map((script) => {
        assert.ok(scripts[script], `package.json is missing ${script}`);
        return scripts[script];
      })
      .join(' ');

    const excludedFiles = new Set<string>(
      'excludedFiles' in suite ? suite.excludedFiles : [],
    );
    const discoveredFiles = globSync(suite.discoveryPattern)
      .filter((path) => !excludedFiles.has(path))
      .sort();
    assert.ok(
      discoveredFiles.length > 0,
      `${suite.discoveryPattern} discovered no tests`,
    );
    assert.deepEqual(
      discoveredFiles,
      [...suite.expectedFiles],
      `${suite.discoveryPattern} diverges from its reviewed inventory`,
    );

    if ('parts' in suite) {
      // CI-SPEED-4: every discovered file runs in exactly one part.
      const partFiles = suite.parts.map((part) =>
        shellTokens(scripts[part]!)
          .map((token) => token.value)
          .filter((value) => value.endsWith('.test.ts')),
      );
      assert.deepEqual(partProblems(partFiles, discoveredFiles), []);
    }
    const commandFiles = shellTokens(command)
      .filter((token) => /\.(?:spec|test)\.ts$/u.test(token.value))
      .flatMap((token) =>
        containsGlob(token.value) ? globSync(token.value) : [token.value],
      )
      .sort();
    assert.ok(
      commandFiles.length > 0,
      `${scriptNames.join(', ')} reaches no tests`,
    );
    assert.deepEqual(
      commandFiles,
      discoveredFiles,
      `${scriptNames.join(', ')} diverges from ${suite.discoveryPattern}`,
    );
  }
});

test('every architecture test file runs in exactly one of its two suites', () => {
  const listed = suiteDefinitions
    .filter(({ script }) => script.startsWith('test:architecture'))
    .flatMap(({ expectedFiles }) => [...expectedFiles]);
  assert.deepEqual(
    listed.toSorted(),
    globSync('test/architecture/**/*.test.ts').sort(),
  );
});

test('every PostgreSQL test file runs in exactly one suite script, the one its tag names', () => {
  const { scripts } = JSON.parse(readFileSync(packagePath, 'utf8')) as {
    scripts: Record<string, string>;
  };
  const discovered = globSync('test/postgres/**/*.test.ts').sort();
  assert.ok(
    discovered.length > 100,
    'test/postgres discovery returned too few files',
  );
  const members = readPostgresSuiteMembers();
  // Every discovered file is tagged (the reader refuses an untagged one).
  assert.deepEqual(
    members
      .map(({ file }) => file)
      .filter((file) => file.startsWith('test/postgres/'))
      .sort(),
    discovered,
  );
  const runnerScripts = Object.entries(scripts).filter(([, command]) =>
    command.includes(POSTGRES_SUITE_RUNNER),
  );
  const ran = new Map<string, string[]>();
  for (const [script, command] of runnerScripts) {
    const id = /run-postgres-suite\.ts (\S+)$/u.exec(command)?.[1];
    assert.ok(id, `${script} does not name its suite`);
    for (const file of postgresSuiteFiles(id)) {
      ran.set(file, [...(ran.get(file) ?? []), script]);
    }
  }
  for (const { file, suite } of members) {
    assert.deepEqual(
      ran.get(file),
      [runnerScripts.find(([, command]) => command.endsWith(` ${suite}`))?.[0]],
      `${file} (tag ${suite}) runs in ${String(ran.get(file)?.length ?? 0)} suite script(s)`,
    );
  }
  // The general shards and the aggregates still cover every shard script
  // (CI-SPEED-1: every shard a tag names, not a hand-kept sample).
  const shards = postgresGeneralShardNumbers();
  assert.ok(
    shards.length > 100,
    `only ${String(shards.length)} general shards`,
  );
  assert.deepEqual(
    Object.keys(scripts)
      .filter((script) => /^test:postgres:\d+$/u.test(script))
      .map((script) => Number(script.slice('test:postgres:'.length))),
    shards,
    'package.json runs a different set of general shards than the tags name',
  );
  for (const shard of shards) {
    assert.ok(
      scripts[`test:postgres:${String(shard)}`]?.includes(
        POSTGRES_SUITE_RUNNER,
      ),
    );
    assert.match(
      scripts['test:postgres'] ?? '',
      new RegExp(`pnpm test:postgres:${String(shard)}(?: |'|$)`, 'u'),
    );
  }
});

test('every script-backed node producer names exactly the test arguments of its package script, in order', () => {
  const { scripts } = JSON.parse(readFileSync(packagePath, 'utf8')) as {
    scripts: Record<string, string>;
  };
  let checked = 0;
  for (const producer of reachabilityProducers) {
    if (
      producer.runner !== 'node:test' ||
      producer.implementation.kind !== 'script' ||
      producer.implementation.manifestPath !== 'package.json'
    )
      continue;
    const script = producer.implementation.script;
    if (scripts[script]!.includes(POSTGRES_SUITE_RUNNER)) {
      assert.ok(
        scripts[script]!.endsWith(
          `-- node --import tsx ${POSTGRES_SUITE_RUNNER} ${producer.id}`,
        ),
        `${script} runs the PostgreSQL suite runner for another producer`,
      );
      assert.deepEqual(producer.argv, postgresSuiteFiles(producer.id));
      checked += 1;
      continue;
    }
    const files = shellTokens(scripts[script]!)
      .map((token) => token.value)
      .filter((argument) => argument.endsWith('.test.ts'));
    assert.deepEqual(
      producer.argv,
      files,
      `${producer.id} and package script ${script} name different files`,
    );
    checked += 1;
  }
  assert.ok(checked >= 20, `only ${String(checked)} producers were compared`);
});

test('every test-script glob is quoted before the shell can expand it', () => {
  const packageJson = JSON.parse(readFileSync(packagePath, 'utf8')) as {
    scripts?: Record<string, string>;
  };

  // globSync sees the intended pattern, but an unquoted shell glob is mangled
  // before Node starts. The raw script string is the only place to catch it.
  for (const [script, command] of Object.entries(packageJson.scripts ?? {})) {
    if (!script.startsWith('test:')) continue;
    for (const token of shellTokens(command).filter((candidate) =>
      containsGlob(candidate.value),
    )) {
      assert.equal(
        token.quoted,
        true,
        `${script} has an unquoted glob: ${token.value}`,
      );
    }
  }
});

test('test entry points participate in the shared/exclusive gate lock', () => {
  const packageJson = JSON.parse(readFileSync(packagePath, 'utf8')) as {
    scripts?: Record<string, string>;
  };
  const webPackageJson = JSON.parse(
    readFileSync('apps/web/package.json', 'utf8'),
  ) as { scripts?: Record<string, string> };
  const rootScripts = packageJson.scripts ?? {};
  // Which mode each entry point is entitled to is derived from whether it
  // stands up containers, in test-lock-observability.test.ts. This asserts the
  // WHOLE entry point is inside the lease. The previous regex accepted a
  // wrapper anywhere, which admitted exactly the prefixes and suffixes that
  // were running unleased: evidence preparation, which deletes the files, and
  // playwright normalization, which rewrites them.
  for (const [script, command] of Object.entries(rootScripts)) {
    if (!script.startsWith('test:')) continue;
    assert.match(
      command,
      new RegExp(
        `^node ${testLockRunnerPath.replaceAll('.', '\\.')}` +
          ` (?:shared|exclusive) -- `,
        'u',
      ),
      `${script} runs work before it acquires the test lock`,
    );
    if (command.includes('scripts/run-suite.sh')) {
      assert.match(
        command,
        /-- bash scripts\/run-suite\.sh \S+(?: --normalize-playwright)? -- \S/u,
        `${script} does not run its whole suite through the leased runner`,
      );
    }
  }
  // Anchored for the same reason as the root scripts: an unanchored match
  // accepted a wrapper anywhere in the string, and this entry point ran its
  // evidence preparation — which deletes the files — before it.
  assert.match(
    webPackageJson.scripts?.['test:contracts'] ?? '',
    /^node \.\.\/\.\.\/scripts\/run-with-test-lock\.mjs shared -- /u,
    'the workspace-local contracts entry point runs work before it locks',
  );

  const matrixRunner = readFileSync('scripts/run-matrix.sh', 'utf8');
  // The lease a child inherits is a minted claim, not a bare mode word: the
  // child validates it against the registry before honouring it.
  assert.match(
    matrixRunner,
    /mint_claim exclusive\nexport NORTH_STAR_TEST_LOCK_HELD="\$MATRIX_CLAIM"/u,
  );
  assert.match(
    matrixRunner,
    /bash scripts\/downgrade-test-lock\.sh "\$LOCK" "\$LOCK_TIMEOUT_SECONDS" 9/u,
  );
  assert.match(
    matrixRunner,
    /mint_claim shared\nexport NORTH_STAR_TEST_LOCK_HELD="\$MATRIX_CLAIM"/u,
  );
  assert.ok(
    matrixRunner.indexOf('corepack pnpm test:performance') <
      matrixRunner.indexOf('# The main matrix deliberately excludes'),
    'the exclusive performance gate must run before the main matrix',
  );
  assert.equal(
    matrixRunner.match(/corepack pnpm test:performance/gu)?.length,
    1,
    'the matrix runner must invoke the separated performance gate exactly once',
  );
  assert.doesNotMatch(
    matrixRunner,
    /^\s*corepack pnpm test\s*(?:&&|$)/mu,
    'the main matrix must not re-enter the aggregate that includes performance',
  );
});

test('shared gate holders coexist and exclude an exclusive gate', async () => {
  const lockPath = `/tmp/north-star-test-lock-control-${process.pid}`;
  const baseEnvironment = { ...process.env };
  delete baseEnvironment.NORTH_STAR_TEST_LOCK_HELD;
  const environment = {
    ...baseEnvironment,
    NORTH_STAR_TEST_LOCK_PATH: lockPath,
    NORTH_STAR_TEST_LOCK_TIMEOUT_SECONDS: '0',
  };
  const holder = spawn(
    process.execPath,
    [
      testLockRunnerPath,
      'shared',
      '--',
      process.execPath,
      '-e',
      "process.stdout.write('LOCK_READY\\n'); process.stdin.resume()",
    ],
    { env: environment, stdio: ['pipe', 'pipe', 'pipe'] },
  );
  let holderError = '';
  holder.stderr.setEncoding('utf8');
  holder.stderr.on('data', (chunk: string) => {
    holderError += chunk;
  });
  try {
    // Inside the try so a holder that was slow to start (or never did) is
    // still released by the finally below instead of hanging the runner.
    await waitForOutput(holder.stdout, 'LOCK_READY');
    const sharedOutput = execFileSync(
      process.execPath,
      [
        testLockRunnerPath,
        'shared',
        '--',
        process.execPath,
        '-e',
        "process.stdout.write('SHARED_ADMITTED')",
      ],
      { encoding: 'utf8', env: environment },
    );
    assert.equal(sharedOutput, 'SHARED_ADMITTED');
    assert.throws(
      () =>
        execFileSync(
          process.execPath,
          [
            testLockRunnerPath,
            'exclusive',
            '--',
            process.execPath,
            '-e',
            "process.stdout.write('EXCLUSIVE_WRONGLY_ADMITTED')",
          ],
          { encoding: 'utf8', env: environment },
        ),
      (error: unknown) =>
        error instanceof Error &&
        'stderr' in error &&
        String(error.stderr).includes('TEST_GATE_LOCK_BUSY'),
    );
  } finally {
    const exitCode = await releaseHolder(holder);
    assert.equal(exitCode, 0, holderError);
  }

  const exclusiveOutput = execFileSync(
    process.execPath,
    [
      testLockRunnerPath,
      'exclusive',
      '--',
      process.execPath,
      '-e',
      "process.stdout.write('EXCLUSIVE_ADMITTED')",
    ],
    { encoding: 'utf8', env: environment },
  );
  assert.equal(exclusiveOutput, 'EXCLUSIVE_ADMITTED');
});

test('matrix lock and legacy-process waits fail busy at their bounded deadline', () => {
  const lockPath = `/tmp/north-star-matrix-lock-control-${process.pid}`;
  const baseEnvironment = { ...process.env };
  delete baseEnvironment.NORTH_STAR_TEST_LOCK_HELD;
  const environment = {
    ...baseEnvironment,
    NORTH_STAR_TEST_LOCK_PATH: lockPath,
    NORTH_STAR_TEST_LOCK_TIMEOUT_SECONDS: '0',
  };
  const holder = spawn(
    process.execPath,
    [
      testLockRunnerPath,
      'shared',
      '--',
      process.execPath,
      '-e',
      "process.stdout.write('LOCK_READY\\n'); process.stdin.resume()",
    ],
    { env: environment, stdio: ['pipe', 'pipe', 'pipe'] },
  );

  return waitForOutput(holder.stdout, 'LOCK_READY')
    .then(() => {
      assert.throws(
        () =>
          execFileSync(
            'bash',
            ['scripts/run-matrix.sh', 'LOCK-CONTROL', process.cwd()],
            { encoding: 'utf8', env: environment },
          ),
        (error: unknown) =>
          commandFailedWith(error, 'TEST_GATE_LOCK_BUSY: exclusive access'),
      );
    })
    .finally(async () => {
      const exitCode = await releaseHolder(holder);
      assert.equal(exitCode, 0);
      rmSync(lockPath, { force: true });
    })
    .then(() => {
      const fakeBin = mkdtempSync(join(tmpdir(), 'north-star-fake-ps-'));
      try {
        const fakePs = join(fakeBin, 'ps');
        writeFileSync(
          fakePs,
          "#!/usr/bin/env bash\nprintf '9999999 9999999 corepack pnpm test:compiler\\n'\n",
        );
        chmodSync(fakePs, 0o755);
        assert.throws(
          () =>
            execFileSync(
              'bash',
              ['scripts/run-matrix.sh', 'FOREIGN-CONTROL', process.cwd()],
              {
                encoding: 'utf8',
                env: { ...environment, PATH: `${fakeBin}:${process.env.PATH}` },
              },
            ),
          (error: unknown) =>
            commandFailedWith(
              error,
              'TEST_GATE_LOCK_BUSY: a lock-unaware test process remained active',
            ),
        );
      } finally {
        rmSync(fakeBin, { force: true, recursive: true });
        rmSync(lockPath, { force: true });
      }
    });
});

test('matrix lock conversion fails busy at its bounded deadline', async () => {
  const lockPath = `/tmp/north-star-matrix-conversion-control-${process.pid}`;
  const owner = spawn(
    'bash',
    [
      '-c',
      [
        'exec 9>"$1"',
        'flock --exclusive 9',
        "printf 'CONVERSION_OWNER_READY\\n'",
        'IFS= read -r _',
        'flock --unlock 9',
        "printf 'CONVERSION_WINDOW_OPEN\\n'",
        'IFS= read -r _',
        'exec bash "$2" "$1" 0 9',
      ].join('; '),
      'matrix-conversion-owner',
      lockPath,
      testLockDowngradePath,
    ],
    { stdio: ['pipe', 'pipe', 'pipe'] },
  );
  let ownerError = '';
  owner.stderr.setEncoding('utf8');
  owner.stderr.on('data', (chunk: string) => {
    ownerError += chunk;
  });
  let contender: typeof owner | undefined;

  try {
    await waitForOutput(owner.stdout, 'CONVERSION_OWNER_READY');
    contender = spawn(
      'flock',
      [
        '--no-fork',
        '--exclusive',
        lockPath,
        process.execPath,
        '-e',
        "process.stdout.write('CONTENDER_ACQUIRED\\n'); process.stdin.resume()",
      ],
      { stdio: ['pipe', 'pipe', 'pipe'] },
    );
    assert.ok(contender.pid !== undefined);
    await waitForKernelLockWait(contender.pid);

    const conversionWindow = waitForOutput(
      owner.stdout,
      'CONVERSION_WINDOW_OPEN',
    );
    const contenderAcquired = waitForOutput(
      contender.stdout,
      'CONTENDER_ACQUIRED',
    );
    owner.stdin.write('RELEASE\n');
    await Promise.all([conversionWindow, contenderAcquired]);

    const ownerClosed = waitForProcessClose(owner, 1_000);
    owner.stdin.end('CONVERT\n');
    const [exitCode, signal] = await ownerClosed;
    assert.equal(signal, null);
    assert.equal(exitCode, 75);
    assert.match(
      ownerError,
      /TEST_GATE_LOCK_BUSY: shared conversion .* was unavailable for 0s/u,
    );
  } finally {
    owner.stdin.destroy();
    if (owner.exitCode === null && owner.signalCode === null) {
      owner.kill('SIGTERM');
    }
    if (contender !== undefined) {
      const contenderClosed = waitForProcessClose(contender, 1_000);
      contender.stdin.end();
      const [exitCode] = await contenderClosed;
      assert.equal(exitCode, 0);
    }
    rmSync(lockPath, { force: true });
  }
});

test('lock-holder readiness has a bounded failure instead of hanging', async () => {
  const silentStream = new PassThrough();
  await assert.rejects(
    waitForOutput(silentStream, 'NEVER_EMITTED', 0),
    /stream did not emit NEVER_EMITTED within 0ms/u,
  );
  silentStream.destroy();
});

test('CI runs every scaffold gate from a frozen install', () => {
  // CI-SPEED-1: the generic shard step stands for each matrix shard.
  const workflow = expandUnitPartStep(
    expandPostgresShardStep(readFileSync(workflowPath, 'utf8')),
  );
  const requiredCommands = [
    'bash scripts/ci-install.sh',
    'corepack pnpm format',
    'node scripts/regen-shared.mjs --check',
    'corepack pnpm lint',
    'corepack pnpm typecheck',
    'corepack pnpm build',
    'corepack pnpm test:unit:core:1',
    'corepack pnpm test:unit:core:2',
    'corepack pnpm test:unit:core:3',
    'corepack pnpm test:unit:core:4',
    'corepack pnpm test:unit:core:5',
    'corepack pnpm test:unit:core:6',
    'corepack pnpm test:unit:core:7',
    'corepack pnpm test:unit:core:8',
    'corepack pnpm test:unit:core:9',
    'corepack pnpm test:unit:core:10',
    'corepack pnpm test:unit:core:11',
    'corepack pnpm test:unit:core:12',
    'corepack pnpm test:unit:core:13',
    'corepack pnpm test:unit:compile-perf',
    'corepack pnpm test:unit:walkthroughs',
    'corepack pnpm test:unit:upgrade',
    'corepack pnpm test:compiler',
    'corepack pnpm test:performance',
    'corepack pnpm test:integration',
    'corepack pnpm test:agent',
    'corepack pnpm test:architecture',
    'corepack pnpm test:architecture:long',
    'corepack pnpm check:demo-release',
    'corepack pnpm test:contracts',
    'corepack pnpm check:schema',
    'corepack pnpm test:postgres:1',
    'corepack pnpm test:postgres:2',
    'corepack pnpm test:postgres:3',
    'corepack pnpm test:postgres:4',
    'corepack pnpm test:postgres:5',
    'corepack pnpm test:postgres:6',
    'corepack pnpm test:postgres:7',
    'corepack pnpm test:postgres:8',
    'corepack pnpm test:postgres:9',
    'corepack pnpm test:postgres:10',
    'corepack pnpm test:postgres:11',
    'corepack pnpm test:postgres:12',
    'corepack pnpm test:postgres:13',
    'corepack pnpm test:postgres:14',
    'corepack pnpm test:postgres:15',
    'corepack pnpm test:postgres:16',
    'corepack pnpm test:postgres:17',
    'corepack pnpm test:postgres:18',
    'corepack pnpm test:postgres:19',
    'corepack pnpm test:postgres:20',
    'corepack pnpm test:postgres:21',
    'corepack pnpm test:postgres:22',
    'corepack pnpm test:postgres:23',
    'corepack pnpm test:postgres:24',
    'corepack pnpm test:postgres:25',
    'corepack pnpm test:postgres:26',
    'corepack pnpm test:postgres:27',
    'corepack pnpm test:postgres:28',
    'corepack pnpm test:postgres:29',
    'corepack pnpm test:postgres:30',
    'corepack pnpm test:postgres:31',
    'corepack pnpm test:postgres:32',
    'corepack pnpm test:postgres:33',
    'corepack pnpm test:postgres:34',
    'corepack pnpm test:postgres:35',
    'corepack pnpm test:postgres:36',
    'corepack pnpm test:postgres:37',
    'corepack pnpm test:postgres:38',
    'corepack pnpm test:postgres:39',
    'corepack pnpm test:postgres:40',
    'corepack pnpm test:postgres:41',
    'corepack pnpm test:postgres:42',
    'corepack pnpm test:postgres:43',
    'corepack pnpm test:postgres:44',
    'corepack pnpm test:postgres:45',
    'corepack pnpm test:postgres:46',
    'corepack pnpm test:postgres:47',
    'corepack pnpm test:postgres:48',
    'corepack pnpm test:postgres:49',
    'corepack pnpm test:postgres:50',
    'corepack pnpm test:postgres:51',
    'corepack pnpm test:postgres:52',
    'corepack pnpm test:postgres:53',
    'corepack pnpm test:postgres:54',
    'corepack pnpm test:postgres:56',
    'corepack pnpm test:postgres:57',
    'corepack pnpm test:postgres:58',
    'corepack pnpm test:postgres:59',
    'corepack pnpm test:postgres:60',
    'corepack pnpm test:postgres:61',
    'corepack pnpm test:postgres:62',
    'corepack pnpm test:postgres:63',
    'corepack pnpm test:postgres:64',
    'corepack pnpm test:postgres:65',
    'corepack pnpm test:postgres:66',
    'corepack pnpm test:postgres:68',
    'corepack pnpm test:postgres:69',
    'corepack pnpm test:postgres:70',
    'corepack pnpm test:postgres:71',
    'corepack pnpm test:postgres:72',
    'corepack pnpm test:postgres:73',
    'corepack pnpm test:postgres:74',
    'corepack pnpm test:postgres:75',
    'corepack pnpm test:postgres:76',
    'corepack pnpm test:postgres:78',
    'corepack pnpm test:postgres:79',
    'corepack pnpm test:postgres:80',
    'corepack pnpm test:postgres:81',
    'corepack pnpm test:postgres:83',
    'corepack pnpm test:postgres:84',
    'corepack pnpm test:postgres:85',
    'corepack pnpm test:postgres:composed',
    'corepack pnpm test:postgres:composed-relation-install',
    'corepack pnpm test:postgres:composed-advancement',
    'corepack pnpm test:postgres:commercial',
    'corepack pnpm test:postgres:commercial-2',
    'corepack pnpm test:postgres:sales',
    'corepack pnpm test:postgres:sales-tasks',
    'corepack pnpm test:postgres:inventory:balances',
    'corepack pnpm test:postgres:inventory:counts',
    'corepack pnpm test:postgres:inventory:posting',
    'corepack pnpm test:locale',
    'corepack pnpm test:browser',
    'corepack pnpm test:browser:operations',
    'corepack pnpm test:browser:purchasing',
    'corepack pnpm test:browser:inventory',
    'corepack pnpm test:browser:stock',
    'corepack pnpm test:browser:surfaces',
    'corepack pnpm test:browser:composed',
    'corepack pnpm test:browser:customization',
    'corepack pnpm test:browser:customization-fields',
    'corepack pnpm test:browser:customization-orders',
    'corepack pnpm test:browser:rules',
    'corepack pnpm check:reachability',
  ];

  for (const command of requiredCommands) {
    assert.ok(workflow.includes(command), `CI is missing: ${command}`);
  }
  assert.match(workflow, /^permissions:\n {2}contents: read$/mu);
  assert.match(workflow, /^ {2}quality:$/mu);
  assert.match(workflow, /^ {2}unit:$/mu);
  assert.match(workflow, /^ {2}unit-walkthroughs:$/mu);
  assert.match(workflow, /^ {2}unit-upgrade:$/mu);
  assert.match(workflow, /^ {2}node-suites:$/mu);
  assert.match(workflow, /^ {2}language-coverage:$/mu);
  assert.match(workflow, /^ {2}architecture:$/mu);
  assert.match(workflow, /^ {2}architecture-long:$/mu);
  assert.match(workflow, /^ {2}performance:$/mu);
  assert.match(workflow, /^ {2}postgres:$/mu);
  assert.match(workflow, /^ {2}postgres-b:$/mu);
  assert.match(workflow, /^ {2}postgres-c:$/mu);
  assert.match(workflow, /^ {2}postgres-d:$/mu);
  assert.match(workflow, /^ {2}postgres-composed:$/mu);
  assert.match(workflow, /^ {2}postgres-composed-relation-install:$/mu);
  assert.match(workflow, /^ {2}postgres-composed-advancement:$/mu);
  assert.match(workflow, /^ {2}postgres-commercial:$/mu);
  assert.match(workflow, /^ {2}postgres-commercial-2:$/mu);
  assert.match(workflow, /^ {2}postgres-sales:$/mu);
  assert.match(workflow, /^ {2}postgres-sales-tasks:$/mu);
  assert.match(workflow, /^ {2}postgres-inventory:$/mu);
  assert.match(workflow, /^ {2}postgres-inventory-counts:$/mu);
  assert.match(workflow, /^ {2}browser:$/mu);
  assert.match(workflow, /^ {2}browser-operations:$/mu);
  assert.match(workflow, /^ {2}browser-purchasing:$/mu);
  assert.match(workflow, /^ {2}browser-inventory:$/mu);
  assert.match(workflow, /^ {2}browser-stock:$/mu);
  assert.match(workflow, /^ {2}browser-surfaces:$/mu);
  assert.match(workflow, /^ {2}browser-composed:$/mu);
  assert.match(workflow, /^ {2}browser-customization:$/mu);
  assert.match(workflow, /uses: actions\/upload-artifact@/u);
  assert.match(workflow, /retention-days: 7/u);
});

function shellTokens(command: string): readonly ShellToken[] {
  return [...command.matchAll(/"([^"]+)"|'([^']+)'|([^\s"';&|]+)/gu)].map(
    (match) => ({
      quoted: match[1] !== undefined || match[2] !== undefined,
      value: match[1] ?? match[2] ?? match[3] ?? '',
    }),
  );
}

function containsGlob(value: string): boolean {
  return value.includes('*') || value.includes('?') || value.includes('[');
}

function waitForOutput(
  stream: NodeJS.ReadableStream,
  expected: string,
  // Only a backstop against a holder that never starts: the wait resolves on
  // the event itself, so an idle machine pays nothing for the generous bound
  // and a loaded one (a child node process can take over 5 s to start at a
  // load average near 20) is not mistaken for a broken lock.
  timeoutMilliseconds = 60_000,
): Promise<void> {
  return new Promise((resolve, reject) => {
    let output = '';
    stream.setEncoding('utf8');
    const deadline = setTimeout(() => {
      cleanup();
      reject(
        new Error(
          `stream did not emit ${expected} within ${timeoutMilliseconds}ms`,
        ),
      );
    }, timeoutMilliseconds);
    const onError = (error: Error) => {
      cleanup();
      reject(error);
    };
    const onEnd = () => {
      cleanup();
      reject(new Error(`stream ended before emitting ${expected}`));
    };
    const onData = (chunk: string) => {
      output += chunk;
      if (output.includes(expected)) {
        cleanup();
        resolve();
      }
    };
    const cleanup = () => {
      clearTimeout(deadline);
      stream.off('data', onData);
      stream.off('error', onError);
      stream.off('end', onEnd);
    };
    stream.on('data', onData);
    stream.once('error', onError);
    stream.once('end', onEnd);
  });
}

function waitForKernelLockWait(
  processId: number,
  timeoutMilliseconds = 5_000,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const deadline = setTimeout(() => {
      clearInterval(poll);
      reject(
        new Error(
          `process ${processId} did not enter the kernel lock wait within ${timeoutMilliseconds}ms`,
        ),
      );
    }, timeoutMilliseconds);
    const poll = setInterval(() => {
      let waitChannel = '';
      try {
        waitChannel = readFileSync(`/proc/${processId}/wchan`, 'utf8').trim();
      } catch {
        // The deadline reports a process that exits before reaching the wait.
      }
      if (waitChannel === 'locks_lock_inode_wait') {
        clearTimeout(deadline);
        clearInterval(poll);
        resolve();
      }
    }, 10);
  });
}

/**
 * Ends a lock holder's stdin and waits for it to exit. A holder that already
 * exited is not waited for again, and one still alive after a bounded wait is
 * sent SIGTERM (its exit code is then not 0, so the caller's assertion names
 * it) instead of hanging the runner.
 */
async function releaseHolder(
  holder: ReturnType<typeof spawn>,
): Promise<number | null> {
  if (holder.exitCode !== null || holder.signalCode !== null) {
    return holder.exitCode;
  }
  const exited = once(holder, 'exit');
  holder.stdin?.end();
  const bound = setTimeout(() => {
    if (holder.exitCode === null && holder.signalCode === null) {
      holder.kill('SIGTERM');
    }
  }, 10_000);
  try {
    const [exitCode] = (await exited) as [number | null];
    return exitCode;
  } finally {
    clearTimeout(bound);
  }
}

function waitForProcessClose(
  child: ReturnType<typeof spawn>,
  timeoutMilliseconds: number,
): Promise<readonly [number | null, NodeJS.Signals | null]> {
  return new Promise((resolve, reject) => {
    const deadline = setTimeout(() => {
      cleanup();
      reject(
        new Error(
          `process ${child.pid ?? 'unknown'} did not close within ${timeoutMilliseconds}ms`,
        ),
      );
    }, timeoutMilliseconds);
    const onClose = (code: number | null, signal: NodeJS.Signals | null) => {
      cleanup();
      resolve([code, signal] as const);
    };
    const onError = (error: Error) => {
      cleanup();
      reject(error);
    };
    const cleanup = () => {
      clearTimeout(deadline);
      child.off('close', onClose);
      child.off('error', onError);
    };
    child.once('close', onClose);
    child.once('error', onError);
  });
}

function commandFailedWith(error: unknown, expected: string): boolean {
  return (
    error instanceof Error &&
    'status' in error &&
    error.status === 75 &&
    'stderr' in error &&
    String(error.stderr).includes(expected)
  );
}

test('CI third-party actions use immutable commit refs', () => {
  const workflow = readFileSync(workflowPath, 'utf8');
  const actionUses = [
    ...workflow.matchAll(/^\s*uses:\s*([^@\s]+)@([^\s#]+)/gmu),
  ];

  assert.ok(actionUses.length > 0, 'CI declares no third-party actions');
  for (const use of actionUses) {
    const action = use[1] ?? 'unknown action';
    const ref = use[2] ?? '';
    assert.match(ref, /^[0-9a-f]{40}$/u, `${action} must use a commit SHA`);
  }
});

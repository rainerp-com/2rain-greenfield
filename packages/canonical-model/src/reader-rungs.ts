import { CUSTODY_OPERATION_READER } from './custody.js';
/**
 * HOT-FILES-1: the one registry of reader rungs (rule 13), by family.
 *
 * Each rung is still declared once, where its feature lives, as
 * `export const NAME_READER = <integer>;` (the line BUILD-MODE-2's
 * scripts/renumber-rungs.mjs parses and renumbers at merge). This file only
 * says which family each rung belongs to, one sorted line per rung, and the
 * runtime's maximum supported version per family is the highest rung listed
 * here (request-runtime-view.ts). So taking a rung is the constant in the
 * feature's module plus one line here, and no packet edits a shared maximum,
 * ladder or list. Registering a rung is what makes the runtime admit it.
 *
 * test/unit/reader-rung-registry.test.ts refuses a numeric reader constant in
 * packages/canonical-model/src that is not listed here, a rung listed in two
 * families, two constants sharing a rung within a family, and a family here
 * that disagrees with the one scripts/renumber-rungs.mjs derives from the
 * name (so the merge-time renumber and the runtime never disagree).
 *
 * A rung number with no constant here either predates constants (recorded
 * where it was introduced) or was never taken.
 */
import {
  COST_OBJECT_OPERATION_READER,
  COST_OBJECT_QUERY_READER,
} from './ledger-cost-object.js';
import { STOCK_ACCOUNTING_OPERATION_READER } from './stock-accounting.js';
import {
  ADDRESS_FIELD_SURFACE_READER,
  ADDRESS_MAP_SURFACE_READER,
} from './address.js';
import {
  BILLING_ADVANCE_TIME_READER,
  BILLING_ALLOCATION_READER,
  BILLING_ARREARS_READER,
  BILLING_DRAFT_LINES_READER,
  BILLING_DRAFT_READER,
  BILLING_INTERVAL_READER,
  BILLING_METER_READINGS_READER,
  BILLING_PRICING_READER,
  BILLING_SURFACE_READER,
  BILLING_ROLE_SOURCE_READER,
  BILLING_RULES_READER,
  BILLING_TIMING_READER,
} from './billing.js';
import {
  BOOKING_TIMELINE_READER,
  RESOURCE_TIMELINE_READER,
} from './resource-timeline.js';
import { BOARD_READER } from './board.js';
import {
  BOOKING_AVAILABILITY_QUERY_READER,
  BOOKING_ELIGIBILITY_QUERY_READER,
  BOOKING_RESOURCE_BLOCK_QUERY_READER,
  BOOKING_CLASS_OPERATION_READER,
  BOOKING_ELIGIBILITY_OPERATION_READER,
  BOOKING_RESOURCE_BLOCK_OPERATION_READER,
  BOOKING_FULFILMENT_READER,
  BOOKING_OPERATION_READER,
  BOOKING_USAGE_QUERY_READER,
  BOOKING_WINDOW_QUERY_READER,
} from './booking.js';
import { CALCULATED_DISPLAY_QUERY_READER } from './calculated-display-projection.js';
import {
  COMPANY_ACCESS_INDEX_READER,
  REPORT_SOURCE_READER,
} from './constants.js';
import { DATE_MATHS_OPERATION_READER } from './date-maths.js';
import {
  FILTERED_AGGREGATE_OPERATION_READER,
  FILTERED_AGGREGATE_QUERY_READER,
} from './filtered-aggregates.js';
import {
  DATE_TIME_FIELD_READER,
  LINE_DATE_TIME_FIELD_READER,
} from './date-time-field.js';
import {
  REPORT_ANALYSIS_READER,
  REPORT_LINK_GROUP_SURFACE_READER,
  REPORT_MEASURE_READER,
} from './declared-report-v2.js';
import { DECLARED_REPORT_READER } from './declared-report.js';
import { DOCUMENT_POSTING_OPERATION_READER } from './document-posting.js';
import { DOCUMENT_TAX_OPERATION_READER } from './document-tax.js';
import {
  DOCUMENT_FILES_SURFACE_FLOOR,
  DOCUMENT_TEMPLATES_SURFACE_FLOOR,
} from './documents.js';
import {
  CROSS_FIELD_VALIDATION_OPERATION_READER,
  LITERAL_VALIDATION_OPERATION_READER,
} from './formula-validation-reader.js';
import {
  STOCK_ISSUE_OPERATION_READER,
  STOCK_RETURN_OPERATION_READER,
  STOCK_VALUED_OPERATION_READER,
} from './inventory-document-posting.js';
import { TRANSITION_GUARD_OPERATION_READER } from './formula-validation-bindings.js';
import { LAYOUT_SURFACE_READER, REPLAYED_LAYOUT_READER } from './layout.js';
import {
  LINE_RELATION_READER,
  LINE_TRANSITION_OPERATION_READER,
  LONG_LIFECYCLE_READER,
} from './line-rows.js';
import {
  DATED_RESOLUTION_OPERATION_READER,
  RESOLVED_VALUE_OPERATION_READER,
  DERIVED_CHAIN_OPERATION_READER,
  DERIVED_TOTAL_QUERY_READER,
  LINE_TOTALS_OPERATION_READER,
  ROLLUP_QUERY_READER,
} from './line-totals.js';
import {
  LINE_LOGICAL_FIELD_READER,
  LOGICAL_FIELD_READER,
} from './logical-field.js';
import { LINE_FILL_OPERATION_READER } from './line-fill.js';
import { LINK_GROUP_SURFACE_READER, MAP_VIEW_READER } from './map-view.js';
import {
  MAPPED_POSTING_OPERATION_READER,
  OPEN_ITEM_OPERATION_READER,
  OPEN_ITEM_POSTING_READER,
  PAYABLE_POSTING_OPERATION_READER,
} from './open-item.js';
import { PROGRESS_QUERY_READER } from './progress-reader.js';
import { PROGRESS_OPERATION_READER } from './progress.js';
import { POPUP_READER } from './popup-actions.js';
import {
  RECORD_INQUIRY_QUERY_READER,
  OPTIONAL_DEPENDENCY_QUERY_READER,
} from './read-model-dependencies.js';
import {
  RECORD_TEMPLATE_OPERATION_READER,
  RECORD_TEMPLATE_READER,
} from './record-template.js';
import {
  RECORD_IMPORT_SURFACE_READER,
  RECORD_IMPORT_OPERATION_READER,
  RECORD_IMPORT_QUERY_READER,
} from './record-import.js';
import { REVERSIBILITY_AGENT_READER } from './reversibility.js';
import { PRESENTATION_READER } from './surface-presentation-schema.js';
import { LINE_CREATE_VALUES_SURFACE_FLOOR } from './surface-workspace.js';
import { STATED_TOTAL_OPERATION_READER } from './stated-total.js';
import { CALENDAR_READER } from './calendar-view.js';
import { UNIQUE_SCOPE_SURFACE_READER } from './unique-scope.js';
import {
  CONDITION_TRIGGER_READER,
  ENGINE_FACT_TRIGGER_READER,
  ENGINE_TRANSITION_TRIGGER_READER,
  RECORD_CREATED_TRIGGER_READER,
  RECORD_TRANSITIONED_TRIGGER_READER,
  SCHEDULED_FIELD_TRIGGER_READER,
  WORKFLOW_SURFACE_FLOOR,
} from './workflows.js';

function rungTable<Name extends string>(
  table: Record<Name, number>,
): Readonly<Record<Name, number>> {
  return Object.freeze(table);
}

/** surface-manifest reader rungs. */
export const SURFACE_READER_RUNGS = rungTable({
  ADDRESS_FIELD_SURFACE_READER,
  ADDRESS_MAP_SURFACE_READER,
  BILLING_ADVANCE_TIME_READER,
  BILLING_ALLOCATION_READER,
  BILLING_ARREARS_READER,
  BILLING_DRAFT_LINES_READER,
  BILLING_DRAFT_READER,
  BILLING_INTERVAL_READER,
  BILLING_METER_READINGS_READER,
  BILLING_PRICING_READER,
  BILLING_SURFACE_READER,
  BILLING_ROLE_SOURCE_READER,
  BILLING_RULES_READER,
  BILLING_TIMING_READER,
  BOARD_READER,
  BOOKING_TIMELINE_READER,
  RESOURCE_TIMELINE_READER,
  CALENDAR_READER,
  COMPANY_ACCESS_INDEX_READER,
  CONDITION_TRIGGER_READER,
  DATE_TIME_FIELD_READER,
  DECLARED_REPORT_READER,
  DOCUMENT_FILES_SURFACE_FLOOR,
  DOCUMENT_TEMPLATES_SURFACE_FLOOR,
  ENGINE_FACT_TRIGGER_READER,
  ENGINE_TRANSITION_TRIGGER_READER,
  LAYOUT_SURFACE_READER,
  LINE_CREATE_VALUES_SURFACE_FLOOR,
  LINE_DATE_TIME_FIELD_READER,
  LINE_LOGICAL_FIELD_READER,
  LINE_RELATION_READER,
  LINK_GROUP_SURFACE_READER,
  LOGICAL_FIELD_READER,
  LONG_LIFECYCLE_READER,
  MAP_VIEW_READER,
  POPUP_READER,
  PRESENTATION_READER,
  RECORD_CREATED_TRIGGER_READER,
  RECORD_IMPORT_SURFACE_READER,
  RECORD_TEMPLATE_READER,
  RECORD_TRANSITIONED_TRIGGER_READER,
  REPLAYED_LAYOUT_READER,
  REPORT_ANALYSIS_READER,
  REPORT_LINK_GROUP_SURFACE_READER,
  REPORT_MEASURE_READER,
  REPORT_SOURCE_READER,
  SCHEDULED_FIELD_TRIGGER_READER,
  UNIQUE_SCOPE_SURFACE_READER,
  WORKFLOW_SURFACE_FLOOR,
});

/** operation-catalog reader rungs. */
import { QUANTITY_ENTRY_OPERATION_READER } from './quantity-entry-schema.js';
export const OPERATION_READER_RUNGS = rungTable({
  QUANTITY_ENTRY_OPERATION_READER,
  COST_OBJECT_OPERATION_READER,
  BOOKING_CLASS_OPERATION_READER,
  BOOKING_ELIGIBILITY_OPERATION_READER,
  BOOKING_RESOURCE_BLOCK_OPERATION_READER,
  BOOKING_FULFILMENT_READER,
  BOOKING_OPERATION_READER,
  CROSS_FIELD_VALIDATION_OPERATION_READER,
  CUSTODY_OPERATION_READER,
  DATED_RESOLUTION_OPERATION_READER,
  RESOLVED_VALUE_OPERATION_READER,
  DATE_MATHS_OPERATION_READER,
  DERIVED_CHAIN_OPERATION_READER,
  DOCUMENT_POSTING_OPERATION_READER,
  DOCUMENT_TAX_OPERATION_READER,
  FILTERED_AGGREGATE_OPERATION_READER,
  LINE_FILL_OPERATION_READER,
  LINE_TOTALS_OPERATION_READER,
  LINE_TRANSITION_OPERATION_READER,
  LITERAL_VALIDATION_OPERATION_READER,
  MAPPED_POSTING_OPERATION_READER,
  OPEN_ITEM_OPERATION_READER,
  OPEN_ITEM_POSTING_READER,
  PAYABLE_POSTING_OPERATION_READER,
  PROGRESS_OPERATION_READER,
  RECORD_IMPORT_OPERATION_READER,
  RECORD_TEMPLATE_OPERATION_READER,
  STATED_TOTAL_OPERATION_READER,
  STOCK_ACCOUNTING_OPERATION_READER,
  STOCK_ISSUE_OPERATION_READER,
  STOCK_RETURN_OPERATION_READER,
  STOCK_VALUED_OPERATION_READER,
  TRANSITION_GUARD_OPERATION_READER,
});

/** query-catalog reader rungs. */
export const QUERY_READER_RUNGS = rungTable({
  RECORD_IMPORT_QUERY_READER,
  RECORD_INQUIRY_QUERY_READER,
  COST_OBJECT_QUERY_READER,
  BOOKING_AVAILABILITY_QUERY_READER,
  BOOKING_ELIGIBILITY_QUERY_READER,
  BOOKING_RESOURCE_BLOCK_QUERY_READER,
  BOOKING_USAGE_QUERY_READER,
  BOOKING_WINDOW_QUERY_READER,
  CALCULATED_DISPLAY_QUERY_READER,
  DERIVED_TOTAL_QUERY_READER,
  FILTERED_AGGREGATE_QUERY_READER,
  OPTIONAL_DEPENDENCY_QUERY_READER,
  PROGRESS_QUERY_READER,
  ROLLUP_QUERY_READER,
});

/** agent-discovery reader rungs. */
export const AGENT_READER_RUNGS = rungTable({
  REVERSIBILITY_AGENT_READER,
});

function highest(rungs: Readonly<Record<string, number>>): number {
  return Math.max(...Object.values(rungs));
}

/** The highest surface-manifest rung this runtime reads. */
export const SURFACE_READER_MAXIMUM: number = highest(SURFACE_READER_RUNGS);
/** The highest operation-catalog rung this runtime reads. */
export const OPERATION_READER_MAXIMUM: number = highest(OPERATION_READER_RUNGS);
/** The highest query-catalog rung this runtime reads. */
export const QUERY_READER_MAXIMUM: number = highest(QUERY_READER_RUNGS);
/** The highest agent-discovery rung this runtime reads. */
export const AGENT_READER_MAXIMUM: number = highest(AGENT_READER_RUNGS);

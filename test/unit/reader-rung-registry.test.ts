import assert from 'node:assert/strict';
import test from 'node:test';

import * as address from '../../packages/canonical-model/src/address.js';
import * as billing from '../../packages/canonical-model/src/billing.js';
import * as board from '../../packages/canonical-model/src/board.js';
import * as booking from '../../packages/canonical-model/src/booking.js';
import * as calculatedDisplay from '../../packages/canonical-model/src/calculated-display-projection.js';
import * as constants from '../../packages/canonical-model/src/constants.js';
import * as dateTime from '../../packages/canonical-model/src/date-time-field.js';
import * as reportV2 from '../../packages/canonical-model/src/declared-report-v2.js';
import * as report from '../../packages/canonical-model/src/declared-report.js';
import * as documentPosting from '../../packages/canonical-model/src/document-posting.js';
import * as documents from '../../packages/canonical-model/src/documents.js';
import * as formulaValidation from '../../packages/canonical-model/src/formula-validation-reader.js';
import * as layout from '../../packages/canonical-model/src/layout.js';
import * as lineTotals from '../../packages/canonical-model/src/line-totals.js';
import * as logicalField from '../../packages/canonical-model/src/logical-field.js';
import * as mapView from '../../packages/canonical-model/src/map-view.js';
import * as openItem from '../../packages/canonical-model/src/open-item.js';
import * as popup from '../../packages/canonical-model/src/popup-actions.js';
import * as readModel from '../../packages/canonical-model/src/read-model-dependencies.js';
import * as recordTemplate from '../../packages/canonical-model/src/record-template.js';
import * as reversibility from '../../packages/canonical-model/src/reversibility.js';
import * as presentation from '../../packages/canonical-model/src/surface-presentation-schema.js';
import * as workspace from '../../packages/canonical-model/src/surface-workspace.js';
import * as workflows from '../../packages/canonical-model/src/workflows.js';
import {
  AGENT_READER_MAXIMUM,
  AGENT_READER_RUNGS,
  CHARGE_READER_RUNGS,
  OPERATION_READER_MAXIMUM,
  OPERATION_READER_RUNGS,
  QUERY_READER_MAXIMUM,
  QUERY_READER_RUNGS,
  SURFACE_READER_MAXIMUM,
  SURFACE_READER_RUNGS,
} from '../../packages/canonical-model/src/reader-rungs.js';
import {
  SUPPORTED_RUNTIME_CAPABILITIES,
  REQUEST_RUNTIME_PROJECTION_FAMILIES,
} from '../../packages/runtime/src/request-runtime-view.js';

/**
 * HOT-FILES-1. Every value below is copied from origin/main d53d55e, BEFORE
 * the registry existed: each constant's literal, the request-runtime-view
 * maxima (agent REVERSIBILITY_AGENT_READER, operation
 * DOCUMENT_POSTING_OPERATION_READER, query ROLLUP_QUERY_READER, surface the
 * literal 60), billingReleaseMismatch's hand list and the surface-floor
 * ladder in test/postgres/request-runtime-view.test.ts. The registry must
 * reproduce them exactly; a new rung changes this test on purpose.
 */
const TODAY = {
  ADDRESS_FIELD_READER: [address.ADDRESS_FIELD_READER, 31],
  ADDRESS_MAP_READER: [address.ADDRESS_MAP_READER, 32],
  BILLING_READER: [billing.BILLING_READER, 30],
  BILLING_INTERVAL_READER: [billing.BILLING_INTERVAL_READER, 36],
  BILLING_ALLOCATION_READER: [billing.BILLING_ALLOCATION_READER, 41],
  BILLING_ARREARS_READER: [billing.BILLING_ARREARS_READER, 45],
  BILLING_RULES_READER: [billing.BILLING_RULES_READER, 54],
  BILLING_TIMING_READER: [billing.BILLING_TIMING_READER, 56],
  BILLING_PRICING_READER: [billing.BILLING_PRICING_READER, 57],
  BILLING_ADVANCE_TIME_READER: [billing.BILLING_ADVANCE_TIME_READER, 59],
  BILLING_ROLE_SOURCE_READER: [billing.BILLING_ROLE_SOURCE_READER, 60],
  BOARD_READER: [board.BOARD_READER, 37],
  BOOKING_USAGE_QUERY_READER: [booking.BOOKING_USAGE_QUERY_READER, 5],
  BOOKING_OPERATION_READER: [booking.BOOKING_OPERATION_READER, 5],
  BOOKING_FULFILMENT_READER: [booking.BOOKING_FULFILMENT_READER, 6],
  CALCULATED_DISPLAY_QUERY_READER: [
    calculatedDisplay.CALCULATED_DISPLAY_QUERY_READER,
    4,
  ],
  COMPANY_ACCESS_INDEX_READER: [constants.COMPANY_ACCESS_INDEX_READER, 42],
  REPORT_SOURCE_READER: [constants.REPORT_SOURCE_READER, 43],
  DATE_TIME_FIELD_READER: [dateTime.DATE_TIME_FIELD_READER, 39],
  REPORT_ANALYSIS_READER: [reportV2.REPORT_ANALYSIS_READER, 51],
  REPORT_MEASURE_READER: [reportV2.REPORT_MEASURE_READER, 52],
  DECLARED_REPORT_READER: [report.DECLARED_REPORT_READER, 44],
  DOCUMENT_POSTING_OPERATION_READER: [
    documentPosting.DOCUMENT_POSTING_OPERATION_READER,
    11,
  ],
  DOCUMENT_FILES_SURFACE_FLOOR: [documents.DOCUMENT_FILES_SURFACE_FLOOR, 27],
  DOCUMENT_TEMPLATES_SURFACE_FLOOR: [
    documents.DOCUMENT_TEMPLATES_SURFACE_FLOOR,
    38,
  ],
  LITERAL_VALIDATION_OPERATION_READER: [
    formulaValidation.LITERAL_VALIDATION_OPERATION_READER,
    3,
  ],
  CROSS_FIELD_VALIDATION_OPERATION_READER: [
    formulaValidation.CROSS_FIELD_VALIDATION_OPERATION_READER,
    4,
  ],
  LAYOUT_READER: [layout.LAYOUT_READER, 28],
  REPLAYED_LAYOUT_READER: [layout.REPLAYED_LAYOUT_READER, 34],
  LINE_TOTALS_OPERATION_READER: [lineTotals.LINE_TOTALS_OPERATION_READER, 8],
  ROLLUP_QUERY_READER: [lineTotals.ROLLUP_QUERY_READER, 7],
  LOGICAL_FIELD_READER: [logicalField.LOGICAL_FIELD_READER, 49],
  LINE_LOGICAL_FIELD_READER: [logicalField.LINE_LOGICAL_FIELD_READER, 53],
  MAP_VIEW_READER: [mapView.MAP_VIEW_READER, 46],
  OPEN_ITEM_OPERATION_READER: [openItem.OPEN_ITEM_OPERATION_READER, 10],
  POPUP_READER: [popup.POPUP_READER, 40],
  OPTIONAL_DEPENDENCY_QUERY_READER: [
    readModel.OPTIONAL_DEPENDENCY_QUERY_READER,
    6,
  ],
  RECORD_TEMPLATE_READER: [recordTemplate.RECORD_TEMPLATE_READER, 48],
  RECORD_TEMPLATE_OPERATION_READER: [
    recordTemplate.RECORD_TEMPLATE_OPERATION_READER,
    7,
  ],
  REVERSIBILITY_AGENT_READER: [reversibility.REVERSIBILITY_AGENT_READER, 5],
  PRESENTATION_READER: [presentation.PRESENTATION_READER, 47],
  LINE_CREATE_VALUES_SURFACE_FLOOR: [
    workspace.LINE_CREATE_VALUES_SURFACE_FLOOR,
    35,
  ],
  WORKFLOW_SURFACE_FLOOR: [workflows.WORKFLOW_SURFACE_FLOOR, 29],
  RECORD_CREATED_TRIGGER_READER: [workflows.RECORD_CREATED_TRIGGER_READER, 50],
  RECORD_TRANSITIONED_TRIGGER_READER: [
    workflows.RECORD_TRANSITIONED_TRIGGER_READER,
    55,
  ],
  ENGINE_FACT_TRIGGER_READER: [workflows.ENGINE_FACT_TRIGGER_READER, 58],
} as const;

const sorted = (values: Iterable<number>) =>
  [...values].sort((left, right) => left - right);

test('every reader constant keeps the value it had before the registry', () => {
  for (const [name, [actual, expected]] of Object.entries(TODAY)) {
    assert.equal(actual, expected, name);
  }
});

test('the registry declares exactly the rungs the constants had, once each per family', () => {
  assert.deepEqual(sorted(Object.values(SURFACE_READER_RUNGS)), [
    27,
    28,
    29,
    30,
    31,
    32,
    ...Array.from({ length: 27 }, (_, i) => 34 + i),
  ]);
  assert.deepEqual(
    sorted(Object.values(OPERATION_READER_RUNGS)),
    [3, 4, 5, 6, 7, 8, 10, 11],
  );
  assert.deepEqual(sorted(Object.values(QUERY_READER_RUNGS)), [4, 5, 6, 7]);
  assert.deepEqual(Object.values(AGENT_READER_RUNGS), [5]);
  // Two packets that both take the next free rung merge cleanly in the
  // registry and are refused here: a rung has one owner per family.
  for (const [family, rungs] of Object.entries({
    agent: AGENT_READER_RUNGS,
    operation: OPERATION_READER_RUNGS,
    query: QUERY_READER_RUNGS,
    surface: SURFACE_READER_RUNGS,
  })) {
    const values = Object.values(rungs);
    assert.equal(
      new Set(values).size,
      values.length,
      `${family} shares a rung`,
    );
    const keys = Object.keys(rungs);
    assert.ok(
      values.every((value) => Number.isInteger(value) && value > 0),
      `${family} has a non-positive rung`,
    );
    assert.equal(keys.length, values.length);
  }
});

test('the runtime maxima equal the literals and constants request-runtime-view used', () => {
  assert.equal(SURFACE_READER_MAXIMUM, 60);
  assert.equal(OPERATION_READER_MAXIMUM, 11);
  assert.equal(QUERY_READER_MAXIMUM, 7);
  assert.equal(AGENT_READER_MAXIMUM, 5);
  const supported = (family: string) =>
    SUPPORTED_RUNTIME_CAPABILITIES[family]?.maximumSupportedVersion;
  assert.equal(supported(REQUEST_RUNTIME_PROJECTION_FAMILIES.surface), 60);
  assert.equal(supported(REQUEST_RUNTIME_PROJECTION_FAMILIES.operation), 11);
  assert.equal(supported(REQUEST_RUNTIME_PROJECTION_FAMILIES.query), 7);
  assert.equal(supported(REQUEST_RUNTIME_PROJECTION_FAMILIES.agent), 5);
});

test("billingReleaseMismatch's admitted billing rungs equal its former hand list", () => {
  assert.deepEqual(
    sorted(Object.values(CHARGE_READER_RUNGS)),
    [30, 36, 41, 45, 54, 56, 57, 59, 60],
  );
  // Behaviour, not only the table: a release without plans that claims any
  // former list member is refused, and one claiming a neighbour is not.
  for (const floor of [30, 36, 41, 45, 54, 56, 57, 59, 60]) {
    assert.equal(billing.billingReleaseMismatch(undefined, {}, floor), true);
  }
  for (const floor of [29, 31, 35, 44, 55, 58, 61]) {
    assert.equal(billing.billingReleaseMismatch(undefined, {}, floor), false);
  }
});

test('the generated surface-floor ladder equals the former hand ladder 22..60', () => {
  const ladder = [
    ...new Set([
      ...Array.from({ length: 13 }, (_, index) => 22 + index),
      ...Object.values(SURFACE_READER_RUNGS),
    ]),
  ].sort((left, right) => left - right);
  assert.deepEqual(
    ladder,
    Array.from({ length: 39 }, (_, index) => 22 + index),
  );
});

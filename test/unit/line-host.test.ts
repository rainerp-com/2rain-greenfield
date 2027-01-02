/**
 * LINE-HOST-1: a line of a record is a host for the clock and the work log as
 * its record is; the record can add the hours of its lines, and nothing else
 * over them; what a line cannot do yet is refused in words, whichever block
 * came first.
 */
import { AMOUNT_WORDS_SURFACE_READER } from '../../packages/canonical-model/src/amount-words.js';
import { FIELD_CHANGED_OPERATION_READER } from '../../packages/canonical-model/src/field-changed.js';
import { FILE_LAYOUT_SURFACE_READER } from '../../packages/canonical-model/src/file-layout.js';
import { TRY_IT_SURFACE_READER } from '../../packages/canonical-model/src/own-page.js';
import { ASKED_SHORT_OPERATION_READER } from '../../packages/canonical-model/src/asked-short.js';
import { NO_BILL_YET_OPERATION_READER } from '../../packages/canonical-model/src/no-bill-yet.js';
import { LIST_FILE_SURFACE_READER } from '../../packages/canonical-model/src/list-file.js';
import { APPROVED_ISSUE_OPERATION_READER } from '../../packages/canonical-model/src/move-approval.js';
import { VIEW_CONDITION_SURFACE_READER } from '../../packages/canonical-model/src/list-conditions.js';
import { NOTICE_SURFACE_READER } from '../../packages/canonical-model/src/notice-source.js';
import { ENOUGH_SURFACE_READER } from '../../packages/canonical-model/src/enough.js';
import {
  EXPECTED_PLAN_SURFACE_READER,
  EXPECTED_SURFACE_READER,
} from '../../packages/canonical-model/src/expected-design.js';
import {
  SOURCE_DAYS_SURFACE_READER,
  SOURCE_LIST_SURFACE_READER,
} from '../../packages/canonical-model/src/source-list.js';
import {
  ENGINE_ACTION_SURFACE_READER,
  FULL_PAGE_SURFACE_READER,
  PICKED_ASK_SURFACE_READER,
  OWN_RIGHT_ACTION_SURFACE_READER,
} from '../../packages/canonical-model/src/popup-actions.js';
import { SOURCE_REPORT_SURFACE_READER } from '../../packages/canonical-model/src/source-report-body.js';
import { TICK_ACTIONS_OPERATION_READER } from '../../packages/canonical-model/src/tick-actions.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { PARTS_AWAY_OPERATION_READER } from '../../packages/canonical-model/src/parts-away.js';
import { SET_STOCK_PLACE_OPERATION_READER } from '../../packages/canonical-model/src/link-set.js';
import { LINK_LATER_OPERATION_READER } from '../../packages/canonical-model/src/link-later.js';
import {
  FINISHED_PIECE_OPERATION_READER,
  OPENING_CONFIRM_OPERATION_READER,
} from '../../packages/canonical-model/src/opened-record-schema.js';
import { START_PLACES_OPERATION_READER } from '../../packages/canonical-model/src/starting-value-schema.js';
import {
  CUSTOMER_LINK_DAYS_SURFACE_READER,
  CUSTOMER_LINK_READ_SURFACE_READER,
} from '../../packages/canonical-model/src/documents.js';
import {
  MOVE_NUMBERING_OPERATION_READER,
  OWN_NUMBERING_OPERATION_READER,
} from '../../packages/canonical-model/src/field-numbering.js';
import { CLOCK_ASKS_OPERATION_READER } from '../../packages/canonical-model/src/clock-asks.js';
import { GATHERED_COST_OPERATION_READER } from '../../packages/canonical-model/src/gathered-cost.js';
import {
  RATE_ANY_FIELD_OPERATION_READER,
  RATE_ASKS_OPERATION_READER,
} from '../../packages/canonical-model/src/rate-asks.js';
import { CLOCK_START_OPERATION_READER } from '../../packages/canonical-model/src/clock-starts.js';
import { CLOCK_BREAK_SURFACE_READER } from '../../packages/canonical-model/src/time-clock.js';
import {
  CLOCK_OPEN_WORK_OPERATION_READER,
  CLOCK_STAGE_OPERATION_READER,
  CORRECTED_TIME_SURFACE_READER,
} from '../../packages/canonical-model/src/clock-stages.js';
import {
  LINES_FOLLOW_OPERATION_READER,
  LINE_COST_OPERATION_READER,
  LINE_STOCK_SETS_OPERATION_READER,
} from '../../packages/canonical-model/src/line-stock.js';
import {
  TIMELINE_DETAIL_SURFACE_READER,
  WORK_PLAN_TOGETHER_READER,
} from '../../packages/canonical-model/src/resource-timeline.js';
import { NEW_BESIDE_SURFACE_READER } from '../../packages/canonical-model/src/new-beside.js';
import { COMPANY_LOOK_SURFACE_READER } from '../../packages/canonical-model/src/company-look.js';
import {
  OWN_PAGE_SURFACE_READER,
  SIDE_PAGE_SURFACE_READER,
} from '../../packages/canonical-model/src/own-page.js';
import {
  FORM_PART_SURFACE_READER,
  TREE_PART_SURFACE_READER,
} from '../../packages/canonical-model/src/record-parts.js';
import { RECORD_TREE_OPERATION_READER } from '../../packages/canonical-model/src/record-tree.js';
import { MENU_COUNT_SURFACE_READER } from '../../packages/canonical-model/src/menu-count.js';
import { OWN_MENU_SURFACE_READER } from '../../packages/canonical-model/src/own-menu.js';
import { LAYOUT_SHOW_WHEN_SURFACE_READER } from '../../packages/canonical-model/src/layout.js';
import {
  PRESENTATION_BAR_SURFACE_READER,
  PRESENTATION_NEXT_SURFACE_READER,
  PRESENTATION_PAGE_SURFACE_READER,
} from '../../packages/canonical-model/src/surface-presentation-schema.js';
import { ORDERED_PARTS_SURFACE_READER } from '../../packages/canonical-model/src/ordered-cost.js';
import { LINKED_PAPER_SURFACE_READER } from '../../packages/canonical-model/src/linked-paper.js';
import { LINKED_NAME_SURFACE_READER } from '../../packages/canonical-model/src/linked-names.js';
import { OUTSIDE_FORM_SURFACE_READER } from '../../packages/canonical-model/src/outside-form.js';
import { OUTSIDE_VIEW_SURFACE_READER } from '../../packages/canonical-model/src/outside-view.js';
import { ERASING_SURFACE_READER } from '../../packages/canonical-model/src/erasing.js';
import { ROLE_ERASING_OPERATION_READER } from '../../packages/canonical-model/src/role-choices.js';
import { LINE_MOVE_SURFACE_READER } from '../../packages/canonical-model/src/line-move.js';
import { TAKE_BACK_SURFACE_READER } from '../../packages/canonical-model/src/press-undo.js';
import {
  HELD_PRICE_OPERATION_READER,
  LINE_ACCOUNT_OPERATION_READER,
  RESULT_MARK_OPERATION_READER,
} from '../../packages/canonical-model/src/open-item.js';
import { BILL_PRICE_OPERATION_READER } from '../../packages/canonical-model/src/stock-cost.js';
import {
  RECORD_FOLLOWER_OPERATION_READER,
  RECORDS_APART_OPERATION_READER,
} from '../../packages/canonical-model/src/record-follower.js';
import {
  BILLING_BLOCK_SURFACE_READER,
  BILLING_RHYTHM_SURFACE_READER,
} from '../../packages/canonical-model/src/billing.js';
import { LINKED_HAS_OPERATION_READER } from '../../packages/canonical-model/src/linked-has-schema.js';
import { ASKED_WHEN_OPERATION_READER } from '../../packages/canonical-model/src/asked-when-schema.js';
import { PAID_AMOUNT_OPERATION_READER } from '../../packages/canonical-model/src/paid-amount-schema.js';
import {
  PLACE_PLAN_DAY_SURFACE_READER,
  PLACE_PLAN_SURFACE_READER,
} from '../../packages/canonical-model/src/place-plan-schema.js';
import { BILLS_PAID_OPERATION_READER } from '../../packages/canonical-model/src/move-condition.js';
import {
  BOOKING_LATE_END_OPERATION_READER,
  BOOKING_MAKES_OPERATION_READER,
  BOOKING_SET_TIMES_OPERATION_READER,
} from '../../packages/canonical-model/src/booking.js';
import { AMOUNT_MATCHING_OPERATION_READER } from '../../packages/canonical-model/src/amount-matching.js';
import { CONDITION_WORDS_OPERATION_READER } from '../../packages/canonical-model/src/condition.js';
import { ROW_RULE_OPERATION_READER } from '../../packages/canonical-model/src/row-rule.js';
import {
  ASKED_VALUE_OPERATION_READER,
  BANK_MATCHED_OPERATION_READER,
} from '../../packages/canonical-model/src/move-condition.js';
import {
  FAR_DATES_OPERATION_READER,
  STOCK_BACK_OPERATION_READER,
} from '../../packages/canonical-model/src/far-dates.js';
import { EXCHANGE_ASKS_OPERATION_READER } from '../../packages/canonical-model/src/exchange-asks-schema.js';
import {
  CLOCK_TRIGGER_SURFACE_READER,
  FILE_TRIGGER_SURFACE_READER,
  MAIL_TRIGGER_SURFACE_READER,
  WORKFLOW_PAPERS_SURFACE_READER,
  WORKFLOW_PROPOSES_SURFACE_READER,
  WORKFLOW_STATES_SURFACE_READER,
} from '../../packages/canonical-model/src/workflows.js';
import {
  LAYOUT_PARTS_SURFACE_READER,
  LAYOUT_SAME_NAME_SURFACE_READER,
  LAYOUT_TOTALS_SURFACE_READER,
} from '../../packages/canonical-model/src/layout.js';
import { DUE_TERMS_OPERATION_READER } from '../../packages/canonical-model/src/due-terms.js';
import {
  GOODS_MARK_OPERATION_READER,
  OWN_RESULT_OPERATION_READER,
} from '../../packages/canonical-model/src/ledger-dimension.js';
import {
  ROLE_LOOKS_OPERATION_READER,
  ROLE_PAPERS_OPERATION_READER,
  ROLE_SENDS_OPERATION_READER,
  ROLE_APPS_OPERATION_READER,
  ROLE_GOODS_ODD_OPERATION_READER,
} from '../../packages/canonical-model/src/role-choices.js';
import { CODE_RING_OPERATION_READER } from '../../packages/canonical-model/src/code-ring.js';
import { PART_STATEMENT_OPERATION_READER } from '../../packages/canonical-model/src/parts-away.js';
import { COMPANY_RULE_OPERATION_READER } from '../../packages/canonical-model/src/company-rule.js';
import {
  BILLING_REACHED_PERCENTAGE_SURFACE_READER,
  BILLING_STARTED_DAYS_SURFACE_READER,
  BILLING_WITH_TIME_SURFACE_READER,
  BILLING_UNUSED_TIME_SURFACE_READER,
} from '../../packages/canonical-model/src/billing.js';
import {
  BOOKING_KIND_OPERATION_READER,
  BOOKING_LATER_OPERATION_READER,
  BOOKING_LOSS_OPERATION_READER,
  BOOKING_MOMENTS_OPERATION_READER,
  BOOKING_PAUSE_OPERATION_READER,
} from '../../packages/canonical-model/src/booking.js';
import { CHANGE_HISTORY_OPERATION_READER } from '../../packages/canonical-model/src/change-history.js';
import {
  FILE_IMPORT_DESIGN_OPERATION_READER,
  FILE_IMPORT_ENTRIES_OPERATION_READER,
  FILE_IMPORT_MOVING_OPERATION_READER,
  FILE_IMPORT_LINES_OPERATION_READER,
  FILE_IMPORT_OPERATION_READER,
} from '../../packages/canonical-model/src/file-import.js';
import {
  PRESS_TICKS_OPERATION_READER,
  ROLE_HOLDS_OPERATION_READER,
  ROLE_PARTIES_OPERATION_READER,
} from '../../packages/canonical-model/src/role-choices.js';
import { BESIDE_SURFACE_READER } from '../../packages/canonical-model/src/source-beside.js';
import { FILE_KINDS_SURFACE_READER } from '../../packages/canonical-model/src/documents.js';
import { EXPLAIN_SURFACE_READER } from '../../packages/canonical-model/src/source-explain-schema.js';
import { PAPER_CODE_SURFACE_READER } from '../../packages/canonical-model/src/label-paper.js';
import { ROW_PAPER_SURFACE_READER } from '../../packages/canonical-model/src/row-papers.js';
import { SOURCE_CHOICE_SURFACE_READER } from '../../packages/canonical-model/src/source-report-body.js';
import { TAKEN_LIMIT_OPERATION_READER } from '../../packages/canonical-model/src/formula-validation-bindings.js';
import { PAPER_GAPS_SURFACE_READER } from '../../packages/canonical-model/src/document-template-schema.js';
import { OTHER_NAMES_OPERATION_READER } from '../../packages/canonical-model/src/other-names.js';
import { OLDER_MAY_LACK_OPERATION_READER } from '../../packages/canonical-model/src/older-may-lack.js';
import { PARTNER_CODE_OPERATION_READER } from '../../packages/canonical-model/src/partner-codes.js';
import { RECORD_CODE_OPERATION_READER } from '../../packages/canonical-model/src/record-codes.js';
import { ODD_RULE_OPERATION_READER } from '../../packages/canonical-model/src/odd-rules.js';
import { RECORD_COPY_OPERATION_READER } from '../../packages/canonical-model/src/record-copy.js';
import { READY_BEFORE_OPERATION_READER } from '../../packages/canonical-model/src/ready-before.js';
import {
  REPORT_CHART_GRID_SURFACE_READER,
  REPORT_CHART_SURFACE_READER,
} from '../../packages/canonical-model/src/report-chart.js';
import { REPORT_PAPERS_SURFACE_READER } from '../../packages/canonical-model/src/report-papers.js';
import { COMPANY_BUDGET_OPERATION_READER } from '../../packages/canonical-model/src/company-budget.js';
import { MONTHLY_BOOKS_OPERATION_READER } from '../../packages/canonical-model/src/monthly-books.js';
import { OWN_COMPANY_BILLS_OPERATION_READER } from '../../packages/canonical-model/src/own-company-bills.js';
import {
  CREDIT_LIMIT_OPERATION_READER,
  GIVEN_TEXT_OPERATION_READER,
  HAS_LINE_OPERATION_READER,
  NO_OTHER_OPERATION_READER,
  PLAN_HOLDS_OPERATION_READER,
  WORDS_AGREED_OPERATION_READER,
  NOBODY_HAS_OPERATION_READER,
} from '../../packages/canonical-model/src/move-condition.js';
import { LINE_FILL_AMOUNT_OPERATION_READER } from '../../packages/canonical-model/src/line-fill.js';
import {
  blockHost,
  lineParent,
  LINE_TIME_TOTAL_NOTE,
  WORK_PLAN_PLACES_READER,
  WORK_PLAN_READER,
  WORK_PLAN_WAITS_SURFACE_READER,
  LINE_TIME_TOTAL_QUERY_READER,
  BOOKED_TIME_QUERY_READER,
  MADE_TOTAL_QUERY_READER,
  normalizeApplicationPackage,
  timeClockEngineFacts,
} from '../../packages/canonical-model/src/index.js';
import {
  FORMULA_FUNCTION_OPERATION_READER,
  FORMULA_FUNCTION_QUERY_READER,
} from '../../packages/canonical-model/src/formula-functions.js';
import { LINK_CONDITION_OPERATION_READER } from '../../packages/canonical-model/src/formula-validation-bindings.js';
import { CALENDAR_COUNT_OPERATION_READER } from '../../packages/canonical-model/src/derived-calculation.js';
import {
  bindLineTotals,
  parseCompiledRollups,
} from '../../packages/canonical-model/src/line-totals.js';
import { DOCGEN_FILES_SURFACE_READER } from '../../packages/canonical-model/src/created-files.js';
import { LINKED_RECORD_OPERATION_READER } from '../../packages/canonical-model/src/linked-record-facts.js';
import {
  DOCGEN_LISTS_SURFACE_READER,
  DOCGEN_LINE_CUSTOMER_SURFACE_READER,
  DOCGEN_READY_SURFACE_READER,
  DOCGEN_BOUGHT_SURFACE_READER,
  DOCGEN_WORKED_SURFACE_READER,
  DOCGEN_DATED_SURFACE_READER,
  DOCGEN_RULES_SURFACE_READER,
  DOCGEN_SHARE_SURFACE_READER,
  documentGenerationProblem,
} from '../../packages/canonical-model/src/document-generation.js';
import {
  LINKED_STEP_PRESS_OPERATION_READER,
  LINKED_STEP_BILL_OPERATION_READER,
  LINKED_STEP_GOODS_OPERATION_READER,
  LINKED_STEP_STOCK_OPERATION_READER,
} from '../../packages/canonical-model/src/linked-step.js';
import {
  ROLE_READS_QUERY_READER,
  ROLE_TREE_OPERATION_READER,
} from '../../packages/canonical-model/src/role-reads-schema.js';
import {
  CHOICE_MEMORY_OPERATION_READER,
  FIRST_GUESS_OPERATION_READER,
  MARKED_UP_OPERATION_READER,
  PRICED_START_OPERATION_READER,
  STARTING_VALUE_OPERATION_READER,
} from '../../packages/canonical-model/src/starting-value-schema.js';
import { STAYS_FINISHED_OPERATION_READER } from '../../packages/canonical-model/src/record-stays.js';
import {
  OPERATION_READER_RUNGS,
  QUERY_READER_MAXIMUM,
  QUERY_READER_RUNGS,
  SURFACE_READER_RUNGS,
} from '../../packages/canonical-model/src/reader-rungs.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/protocol.js';
import {
  applyCustomizationPatches,
  clockedLines,
  customizationTargets,
  draftingSystemPrompt,
  draftLineHours,
  draftTimeEntries,
  draftWorkLog,
  LINE_HOURS_SENTENCES,
  renderReleaseDiff,
  timeEntriesTargets,
  workLogTargets,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { unsupportedRuntimeCapability } from '../../packages/runtime/src/request-runtime-view.js';
import {
  renderCustomizeScreen,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
import { clockedTotalCells } from '../../apps/web/src/surface-composition.js';
import {
  applied,
  JOB_ID,
  JOB_LINES,
  lineHostRelease,
  lineTotals,
  lineTypes,
  patch,
  TASK_HOURS,
  TASK_ID,
  TASK_PARENT,
  withClocks,
} from '../helpers/line-host-fixture.js';
import { readApp } from '../helpers/time-totals-fixture.js';

type Row = Record<string, unknown>;
const base = readApp();
const plain = applied(base, lineTypes);
const clocks = (...on: string[]) => withClocks(base, lineTypes, on);
const refusedBy = (definition: Row, change: unknown) => {
  const result = applyCustomizationPatches(definition, [
    change as CustomizationPatch,
  ]);
  assert.equal(result.status, 'refused', JSON.stringify(result));
  return (result as { message: string }).message;
};
const bound = (definition: Row) =>
  bindLineTotals(
    normalizeApplicationPackage(structuredClone(definition) as never),
  );

test('a line is a host with its record as parent, read from the stored relation and never from a name', () => {
  assert.equal(blockHost(plain as never, JOB_ID)?.parent, null);
  assert.deepEqual(blockHost(plain as never, TASK_ID)?.parent, {
    entityId: JOB_ID,
    label: 'Job',
    relationId: TASK_PARENT,
  });
  // The same relation under another ID still names the parent; without a
  // stored relation the name of the type says nothing.
  const renamed = structuredClone(plain) as { relations: Row[] };
  const relation = renamed.relations.find((r) => r.relationId === TASK_PARENT)!;
  relation.relationId = 'northstar.app:relation.custom_other';
  assert.equal(
    lineParent(renamed as never, TASK_ID)?.relationId,
    'northstar.app:relation.custom_other',
  );
  renamed.relations = renamed.relations.filter((r) => r !== relation);
  assert.equal(lineParent(renamed as never, TASK_ID), null);
});

test('Time entries and Work log are offered for a line, with its record named, and applied in either order', () => {
  const offer = (targets: readonly { entityId: string; lineOf?: string }[]) =>
    targets.find((t) => t.entityId === TASK_ID)?.lineOf;
  assert.equal(offer(timeEntriesTargets(plain as never)), 'Job');
  assert.equal(offer(workLogTargets(plain as never)), 'Job');
  for (const order of [
    [JOB_ID, TASK_ID],
    [TASK_ID, JOB_ID],
  ]) {
    const chain = clocks(...order);
    const authored = applied(base, chain);
    draftWorkLog(
      authored as never,
      { entityId: TASK_ID, categories: null, writers: 'permitted' },
      chain,
    );
    assert.throws(
      () => draftTimeEntries(authored as never, { entityId: TASK_ID }, chain),
      /Tasks already records time\./u,
    );
  }
});

test('only clocked time is added over the lines of a record', () => {
  const authored = applied(base, [...clocks(TASK_ID, JOB_ID), ...lineTotals]);
  const result = bound(authored);
  assert.ok(result.status === 'bound', JSON.stringify(result));
  const hours = result.binding.rollups
    .get(JOB_ID)!
    .find((entry) => entry.fieldId === JOB_LINES)!;
  assert.equal(hours.source, undefined);
  assert.equal(hours.aggregandTotal?.fieldId, TASK_HOURS);
  assert.equal(result.binding.lineTimeAggregates, true);
  const pinned = JSON.parse(JSON.stringify(hours)) as Row;
  assert.deepEqual(parseCompiledRollups([pinned]), [hours]);
  // Any other inner total over lines is no pinned shape.
  const inner = { ...(pinned.aggregandTotal as Row) };
  delete inner.source;
  delete inner.timePermissionId;
  inner.aggregandFieldId = TASK_HOURS;
  assert.equal(
    parseCompiledRollups([{ ...pinned, aggregandTotal: inner }]),
    null,
  );
  // Largest and smallest would compare rounded hours.
  const largest = structuredClone(authored) as { rollups: Row[] };
  largest.rollups.find((r) => r.fieldId === JOB_LINES)!.operator = 'max';
  const refused = bound(largest as never);
  assert.equal(
    refused.status === 'refused' && refused.message,
    'A total of clocked-time totals adds them up: it cannot take the smallest or largest.',
  );
});

test('an older runtime refuses a release that adds the hours of lines, by its number', () => {
  const family = PROJECTION_FAMILY_IDS.queryCatalog;
  const requirement = parseCompiledApplication(
    lineHostRelease(),
  ).application.compiled.bundle.releaseManifest.projections.find(
    (entry) => entry.familyId === family,
  )!.requiredRuntimeCapability;
  assert.equal(
    requirement.minimumVersion,
    LINE_TIME_TOTAL_QUERY_READER,
    'the hours of lines did not raise the query floor',
  );
  assert.equal(unsupportedRuntimeCapability(family, requirement), null);
  assert.match(
    unsupportedRuntimeCapability(family, requirement, {
      [family]: {
        capabilityId: requirement.capabilityId,
        maximumSupportedVersion: LINE_TIME_TOTAL_QUERY_READER - 1,
      },
    }) ?? '',
    new RegExp(`requires version ${String(LINE_TIME_TOTAL_QUERY_READER)}`, 'u'),
  );
  // Above every family's number of its day, so no older runtime knows it; what
  // joined later (STEPS-2, PAUSE-RENT-1, FEE-28-1, DELIVER-UNIT-1,
  // EVERY-LINKED-1, MANY-MAKERS-1, CREDIT-AHEAD-1, FORM-GAPS-1, MAKE-STOCK-1,
  // SEND-MAIL-1, SHOP-PLAN-1, COMPANY-RULES-1, REPEAT-BILL-1, PRICE-KIND-1,
  // HIRE-RIGHT-1, JOB-RIGHT-1, LOOKUP-KEEP-1, NUMBER-OWN-1, HIRE-CORRECT-1 with
  // one number for the page and the operation it presses, CREDIT-LIMIT-2,
  // READ-SCOPE-1, MADE-PLAN-1, MOVE-IN-BOOKS-1, FACTS-OF-DATES-1) stands above it, and no two of a
  // family share one.
  assert.equal(QUERY_READER_MAXIMUM, FORMULA_FUNCTION_QUERY_READER);
  const joined = [
    191,
    LINE_TIME_TOTAL_QUERY_READER,
    193,
    BOOKING_PAUSE_OPERATION_READER,
    BILLING_REACHED_PERCENTAGE_SURFACE_READER,
    LINKED_STEP_STOCK_OPERATION_READER,
    // EVERY-LINKED-1: one number in two families.
    DOCGEN_SHARE_SURFACE_READER,
    STAYS_FINISHED_OPERATION_READER,
    199,
    BILLING_UNUSED_TIME_SURFACE_READER,
    201,
    // MAKE-STOCK-1 and FORM-GAPS-1: one number in two families.
    202,
    GIVEN_TEXT_OPERATION_READER,
    203,
    204,
    205,
    205,
    206,
    WORK_PLAN_READER,
    COMPANY_RULE_OPERATION_READER,
    // CLOCK-FIX-1: one number in two families.
    CLOCK_STAGE_OPERATION_READER,
    CORRECTED_TIME_SURFACE_READER,
    OWN_NUMBERING_OPERATION_READER,
    STARTING_VALUE_OPERATION_READER,
    BOOKING_LATER_OPERATION_READER,
    217,
    218,
    219,
    CUSTOMER_LINK_DAYS_SURFACE_READER,
    CREDIT_LIMIT_OPERATION_READER,
    // BUY-FROM-LIST-1.
    222,
    ROLE_READS_QUERY_READER,
    // SALES-TAX-T3A.
    224,
    CHANGE_HISTORY_OPERATION_READER,
    // ROLE-CHOICES-1.
    226,
    COMPANY_BUDGET_OPERATION_READER,
    // SEVERAL-UNITS-1, in the family of pages.
    227,
    REPORT_CHART_SURFACE_READER,
    MONTHLY_BOOKS_OPERATION_READER,
    // MADE-PLAN-1: one number in three families.
    MADE_TOTAL_QUERY_READER,
    // DROP-SHIP-1.
    229,
    // SMALL-GAPS-271; WAITING-STOCK-1 has 230 in another family.
    230,
    230,
    231,
    // MADE-PLAN-1: what was planned, and the plan beside the buying list.
    231,
    232,
    // SALES-TAX-T7A, in the family of operations.
    232,
    // FIRST-PAGE-1: the page of a role, and when a stage is late (234).
    233,
    // SALES-TAX-T4A, in the family of operations.
    233,
    234,
    // MONEY-ASKS-1, in the family of operations.
    HELD_PRICE_OPERATION_READER,
    LINKED_PAPER_SURFACE_READER,
    // PLAN-DATES-1.
    WORK_PLAN_TOGETHER_READER,
    DUE_TERMS_OPERATION_READER,
    RECORD_FOLLOWER_OPERATION_READER,
    RESULT_MARK_OPERATION_READER,
    RECORDS_APART_OPERATION_READER,
    // RHYTHM-CUSTOMER-1.
    BILLING_RHYTHM_SURFACE_READER,
    // SHOP-RESULT-2, in the family of operations.
    GOODS_MARK_OPERATION_READER,
    // PRICE-DAYS-1, in the family of pages.
    BILLING_STARTED_DAYS_SURFACE_READER,
    // MARKUP-1, in the family of operations.
    MARKED_UP_OPERATION_READER,
    // SMALL-GAPS-275: one in the family of pages, two of operations.
    DOCGEN_READY_SURFACE_READER,
    LINKED_RECORD_OPERATION_READER,
    MOVE_NUMBERING_OPERATION_READER,
    // PARTS-BY-SECTION-1.
    LINE_COST_OPERATION_READER,
    // ORDERED-PARTS-1, in the family of pages; the next two of operations.
    ORDERED_PARTS_SURFACE_READER,
    HAS_LINE_OPERATION_READER,
    LINE_FILL_AMOUNT_OPERATION_READER,
    // START-UNDO-1, in the family of pages.
    TAKE_BACK_SURFACE_READER,
    FINISHED_PIECE_OPERATION_READER,
    // SHOP-PLAN-2: one number in two families.
    WORK_PLAN_PLACES_READER,
    // OPENED-FILLS-1.
    OPENING_CONFIRM_OPERATION_READER,
    CLOCK_OPEN_WORK_OPERATION_READER,
    // SELL-HOME-1.
    NOBODY_HAS_OPERATION_READER,
    EXCHANGE_ASKS_OPERATION_READER,
    SET_STOCK_PLACE_OPERATION_READER,
    // LOST-UNIT-1B, both in the family of operations.
    BOOKING_LOSS_OPERATION_READER,
    LINKED_STEP_PRESS_OPERATION_READER,
    // BILL-PRICE-1, in the family of operations.
    BILL_PRICE_OPERATION_READER,
    // FACTS-OF-DATES-1, in the family of queries.
    BOOKED_TIME_QUERY_READER,
    // PAPER-NAMES-1.
    LINKED_NAME_SURFACE_READER,
    // PRICE-LIST-ANY-1, in the family of operations; SCREENS-UPGRADE-1, in the
    // family of pages, shares four numbers with these and has two of its own.
    PRICED_START_OPERATION_READER,
    // LINES-MOVE-1, in the family of pages.
    LINE_MOVE_SURFACE_READER,
    START_PLACES_OPERATION_READER,
    // STAGE-BILLS-1, in the family of pages.
    DOCGEN_RULES_SURFACE_READER,
    BOOKING_KIND_OPERATION_READER,
    // READ-LINK-90-1, in the family of pages.
    CUSTOMER_LINK_READ_SURFACE_READER,
    // LINK-SET-LATER S3, in the family of operations.
    LINK_LATER_OPERATION_READER,
    // BOOKS-PARTS-1, in the family of pages.
    FULL_PAGE_SURFACE_READER,
    // BOOKS-EASE-1, in the family of pages.
    PICKED_ASK_SURFACE_READER,
    // REPORT-OPENS-1, in the family of pages.
    REPORT_PAPERS_SURFACE_READER,
    BOOKING_MOMENTS_OPERATION_READER,
    // FEE-AT-28-1, in the family of pages.
    BILLING_WITH_TIME_SURFACE_READER,
    // FACTS-OF-DATES-1, in the family of operations.
    CALENDAR_COUNT_OPERATION_READER,
    // SMART-LIST-1, both in the family of pages.
    VIEW_CONDITION_SURFACE_READER,
    LINK_CONDITION_OPERATION_READER,
    SOURCE_LIST_SURFACE_READER,
    // FIND-AND-NOTICE-1, in the family of pages.
    NOTICE_SURFACE_READER,
    SOURCE_DAYS_SURFACE_READER,
    // CLOCKS-1.
    CLOCK_START_OPERATION_READER,
    // TIME-RULES-1: what a clock asks, and whether somebody is on a break.
    CLOCK_ASKS_OPERATION_READER,
    CLOCK_BREAK_SURFACE_READER,
    // MADE-COST-1, in the family of operations.
    RATE_ASKS_OPERATION_READER,
    // COST-RATE-1, in the family of operations.
    RATE_ANY_FIELD_OPERATION_READER,
    GATHERED_COST_OPERATION_READER,
    // RECORD-PARTS-1, in the family of pages.
    LAYOUT_PARTS_SURFACE_READER,
    // LINES-FOLLOW-1.
    LINES_FOLLOW_OPERATION_READER,
    // STAGE-BILLS-1, in the family of operations.
    LINKED_STEP_BILL_OPERATION_READER,
    FILE_IMPORT_DESIGN_OPERATION_READER,
    FILE_IMPORT_LINES_OPERATION_READER,
    // BOOKS-IN-1.
    FILE_IMPORT_ENTRIES_OPERATION_READER,
    FILE_IMPORT_MOVING_OPERATION_READER,
    // ROLE-PDF-1, in the family of operations.
    ROLE_PAPERS_OPERATION_READER,
    // ONE-SHOP-ROLE-1.
    OWN_RESULT_OPERATION_READER,
    // BILL-ACCOUNT-1, in the family of operations.
    LINE_ACCOUNT_OPERATION_READER,
    // IMPORT-FILE-1.
    FILE_IMPORT_OPERATION_READER,
    // SCAN-1.
    RECORD_CODE_OPERATION_READER,
    // EXPLAIN-1.
    ODD_RULE_OPERATION_READER,
    // COPY-RECORD-1.
    RECORD_COPY_OPERATION_READER,
    // SETS-1, in the family of operations.
    LINE_STOCK_SETS_OPERATION_READER,
    // PARTNER-CODES-1.
    PARTNER_CODE_OPERATION_READER,
    // CHANGE-MUST.
    OLDER_MAY_LACK_OPERATION_READER,
    // OTHER-NAMES-1.
    OTHER_NAMES_OPERATION_READER,
    // CLOSE-LIST-1.
    READY_BEFORE_OPERATION_READER,
    // SCAN-1, a code on a paper and labels, in the family of pages.
    PAPER_CODE_SURFACE_READER,
    // REPORT-TWO-1: a report with a second side.
    BESIDE_SURFACE_READER,
    // OUTSIDE-1-A5, in the family of pages.
    DOCGEN_LISTS_SURFACE_READER,
    // EXPLAIN-1, in the family of pages.
    EXPLAIN_SURFACE_READER,
    // OUTSIDE-1-A6, the same.
    DOCGEN_FILES_SURFACE_READER,
    // FILE-ROOM-1, in the family of pages.
    FILE_KINDS_SURFACE_READER,
    // SHOP-PLAN-3, in the family of pages.
    WORK_PLAN_WAITS_SURFACE_READER,
    // NEW-BESIDE-1, in the family of pages.
    NEW_BESIDE_SURFACE_READER,
    // ROLE-SHARED-1, in the family of operations.
    PRESS_TICKS_OPERATION_READER,
    // LOT-TRACE-1, in the family of operations.
    ROLE_HOLDS_OPERATION_READER,
    // ROLE-SHARED-2, in the family of pages and of operations.
    // BUY-ENOUGH-1.
    ENOUGH_SURFACE_READER,
    // DEMAND-1.
    EXPECTED_SURFACE_READER,
    EXPECTED_PLAN_SURFACE_READER,
    LAYOUT_SAME_NAME_SURFACE_READER,
    // TOTALS-LINE-1, in the family of pages.
    LAYOUT_TOTALS_SURFACE_READER,
    ROLE_PARTIES_OPERATION_READER,
    // BUTTON-ACTS-1, in the family of pages; TICK-ACT-1, of operations.
    ENGINE_ACTION_SURFACE_READER,
    // BUTTON-ACTS-2, in the family of pages.
    OWN_RIGHT_ACTION_SURFACE_READER,
    // ROLE-SEND-1, in the family of operations.
    ROLE_SENDS_OPERATION_READER,
    // OUTSIDE-1, two in the family of pages and one in that of operations.
    OUTSIDE_VIEW_SURFACE_READER,
    OUTSIDE_FORM_SURFACE_READER,
    // DOOR-1, in the family of operations.
    ROLE_APPS_OPERATION_READER,
    ERASING_SURFACE_READER,
    ROLE_ERASING_OPERATION_READER,
    // LOOK-ONLY-1, in the family of operations.
    ROLE_LOOKS_OPERATION_READER,
    // INTERCO-BILL-1, in the family of operations.
    OWN_COMPANY_BILLS_OPERATION_READER,
    TICK_ACTIONS_OPERATION_READER,
    // BOOKS-REPORT-1, in the family of pages.
    SOURCE_REPORT_SURFACE_READER,
    // LAST-RULES-1, in the family of pages.
    DOCGEN_BOUGHT_SURFACE_READER,
    // TIME-PRICE-1, both in the family of pages.
    BILLING_BLOCK_SURFACE_READER,
    DOCGEN_WORKED_SURFACE_READER,
    // BILL-CONTROL-1: one number in two families.
    APPROVED_ISSUE_OPERATION_READER,
    LIST_FILE_SURFACE_READER,
    // GOING-OUT-1, all three in the family of operations.
    BILLS_PAID_OPERATION_READER,
    BOOKING_LATE_END_OPERATION_READER,
    FAR_DATES_OPERATION_READER,
    // CODE-FLOW-1, in the family of pages.
    WORKFLOW_PROPOSES_SURFACE_READER,
    // START-1, in the family of pages.
    CLOCK_TRIGGER_SURFACE_READER,
    // MAIL-2, in the family of pages.
    MAIL_TRIGGER_SURFACE_READER,
    // BILL-IN-1, two in the family of pages.
    WORKFLOW_PAPERS_SURFACE_READER,
    FILE_TRIGGER_SURFACE_READER,
    // SCREENS-UPGRADE-1, six in the family of pages.
    TIMELINE_DETAIL_SURFACE_READER,
    PRESENTATION_BAR_SURFACE_READER,
    REPORT_CHART_GRID_SURFACE_READER,
    COMPANY_LOOK_SURFACE_READER,
    LAYOUT_SHOW_WHEN_SURFACE_READER,
    PRESENTATION_PAGE_SURFACE_READER,
    // CASH-BASIS-1, in the family of pages.
    SOURCE_CHOICE_SURFACE_READER,
    // PAGES-1, in the family of pages.
    OWN_PAGE_SURFACE_READER,
    FORM_PART_SURFACE_READER,
    SIDE_PAGE_SURFACE_READER,
    // RECORD-TREE-1.
    RECORD_TREE_OPERATION_READER,
    // RECORD-TREE-3, in the family of pages.
    TREE_PART_SURFACE_READER,
    // RECORD-TREE-6, in the family of operations.
    ROLE_TREE_OPERATION_READER,
    // PARTS-1: what a company put away is told to every write.
    PARTS_AWAY_OPERATION_READER,
    // MENU-COUNT-1, in the family of pages.
    MENU_COUNT_SURFACE_READER,
    // ARRANGE-MENU-1, in the family of pages.
    OWN_MENU_SURFACE_READER,
    // NEXT-STEP-1, in the family of pages.
    PRESENTATION_NEXT_SURFACE_READER,
    // YEAR-SLIPS-1, in the family of pages.
    ROW_PAPER_SURFACE_READER,
    // ACCRUE-1: what is expected and not here.
    NO_BILL_YET_OPERATION_READER,
    // ASKED-SHORT-1: what was asked for and not to be had.
    ASKED_SHORT_OPERATION_READER,
    // TOGETHER-1, in the family of pages.
    DOCGEN_LINE_CUSTOMER_SURFACE_READER,
    // BILL-FIRST-1.
    STOCK_BACK_OPERATION_READER,
    LINKED_STEP_GOODS_OPERATION_READER,
    NO_OTHER_OPERATION_READER,
    // OUTSIDE-1-A1.
    ASKED_WHEN_OPERATION_READER,
    // OUTSIDE-1-A3.
    LINKED_HAS_OPERATION_READER,
    // OUTSIDE-1-A4.
    WORDS_AGREED_OPERATION_READER,
    // OUTSIDE-1-A7.
    PAID_AMOUNT_OPERATION_READER,
    // ROUTES-3: two in the family of pages, two in that of operations.
    PLACE_PLAN_SURFACE_READER,
    PLACE_PLAN_DAY_SURFACE_READER,
    PLAN_HOLDS_OPERATION_READER,
    BOOKING_SET_TIMES_OPERATION_READER,
    // TOTALS-RULE-1, in the family of operations.
    TAKEN_LIMIT_OPERATION_READER,
    // PAPERS-GAPS-1, in the family of pages.
    PAPER_GAPS_SURFACE_READER,
    // OUTSIDE-1-B1: a page that asks a question.
    TRY_IT_SURFACE_READER,
    // FORMULAS-1: one number in two families.
    FORMULA_FUNCTION_QUERY_READER,
    FORMULA_FUNCTION_OPERATION_READER,
    // BANK-MATCH-1, in the family of operations.
    AMOUNT_MATCHING_OPERATION_READER,
    // BANK-RULES-1, both in the family of operations.
    CONDITION_WORDS_OPERATION_READER,
    ROW_RULE_OPERATION_READER,
    // CHOICE-MEMORY-1, in the family of operations.
    CHOICE_MEMORY_OPERATION_READER,
    BANK_MATCHED_OPERATION_READER,
    // PAY-FILE-1: one in the family of operations, two in that of pages.
    FIELD_CHANGED_OPERATION_READER,
    AMOUNT_WORDS_SURFACE_READER,
    FILE_LAYOUT_SURFACE_READER,
    // FIRST-GUESS-1, in the family of operations.
    FIRST_GUESS_OPERATION_READER,
    // GOODS-ODD-1: two rights beside the stock.
    ROLE_GOODS_ODD_OPERATION_READER,
    // RING-1: one in the family of operations, one in that of pages.
    CODE_RING_OPERATION_READER,
    WORKFLOW_STATES_SURFACE_READER,
    // PARTS-2. The statement names who has the part and what can finish.
    PART_STATEMENT_OPERATION_READER,
    // CHANGE-ACT, in the family of operations.
    ASKED_VALUE_OPERATION_READER,
    // PICK-1: how a booking is made; a bill with the day of its press, in the
    // family of pages.
    BOOKING_MAKES_OPERATION_READER,
    DOCGEN_DATED_SURFACE_READER,
  ].sort((a, b) => a - b);
  const highest = [
    SURFACE_READER_RUNGS,
    OPERATION_READER_RUNGS,
    QUERY_READER_RUNGS,
  ]
    .flatMap((rungs) => Object.values(rungs))
    .filter((rung) => rung >= 191);
  assert.deepEqual(
    highest.sort((a, b) => a - b),
    joined,
  );
});

test('the hours of the lines are offered until the record shows them, and drafted as the two totals an owner can add by hand', () => {
  const authored = applied(base, clocks(TASK_ID));
  const [lines, ...more] = clockedLines(authored as never);
  assert.ok(lines && !more.length);
  assert.deepEqual([lines.shown, lines.hoursFieldId], [false, null]);
  const change = draftLineHours(lines, ' Hours on tasks ', {
    showOn: ['page'],
  });
  assert.equal(draftLineHours(lines, ' '), null);
  const after = applied(authored, [patch(change as Row)]);
  assert.equal(bound(after).status, 'bound');
  const [now] = clockedLines(after as never);
  assert.deepEqual([now!.shown, now!.hoursFieldId], [true, TASK_HOURS]);
  assert.equal(draftLineHours(now!, 'Again'), null);
  // With their own hours there already, only the sum is added; a total of
  // some of the lines is not the hours of all of them.
  const own = applied(authored, [lineTotals[0]!]);
  assert.equal(
    (draftLineHours(clockedLines(own as never)[0]!, 'Hours') as Row).kind,
    'addDerivedValue',
  );
  const some = structuredClone(after) as { rollups: Row[] };
  some.rollups.find((r) => r.entityId === JOB_ID)!.filter = {};
  assert.equal(clockedLines(some as never)[0]!.shown, false);
});

test('Customize offers the total, and the approver reads that the hours are not shown yet', async () => {
  const authored = applied(base, clocks(TASK_ID));
  const drafted: unknown[] = [];
  const service = (definition: Row) =>
    ({
      targets: () => Promise.resolve(customizationTargets(definition as never)),
      draft: (input: unknown) => {
        drafted.push(input);
        return Promise.resolve({
          status: 'refused',
          code: 'STOPPED',
          message: 'stopped here',
        });
      },
      status: () =>
        Promise.resolve({
          activeChain: [],
          patches: [],
          upgrades: [],
          activeReleaseId: 'r',
          activeReleaseRoot: 'a'.repeat(64),
          activeFence: 1,
          rollbackAvailable: false,
          upgradeRefusal: null,
        }),
    }) as unknown as CustomizeScreenService;
  const url = '/?customize';
  const page = await renderCustomizeScreen(service(authored), url, null);
  assert.match(page.html, /Hours of its lines, Job: Tasks/u);
  assert.match(page.html, /value="Hours on Tasks"/u);
  assert.match(page.html, /data-line-time-not-billed/u);
  await renderCustomizeScreen(service(authored), url, {
    action: 'draft',
    kind: 'addLineHours',
    entityId: TASK_ID,
    label: 'Hours on tasks',
    showAsked: '1',
    'show:page': 'on',
  });
  assert.deepEqual(drafted, [
    draftLineHours(clockedLines(authored as never)[0]!, 'Hours on tasks', {
      showOn: ['page'],
    }),
  ]);
  const shown = await renderCustomizeScreen(
    service(applied(authored, [lineTotals[0]!, lineTotals[2]!])),
    url,
    null,
  );
  assert.doesNotMatch(shown.html, /Hours of its lines, Job: Tasks/u);

  const said = JSON.stringify(
    renderReleaseDiff({
      diff: { changes: [] } as never,
      from: plain as never,
      storage: [],
      to: authored as never,
    }),
  );
  assert.ok(said.includes(LINE_HOURS_SENTENCES.notShown('Tasks', 'Job')));
  assert.ok(said.includes(LINE_HOURS_SENTENCES.heard('Tasks', 'Job')));
  assert.deepEqual(
    timeClockEngineFacts(authored).map((fact) => fact.ownerTypeId),
    [TASK_ID],
  );
  assert.ok(said.includes(LINE_HOURS_SENTENCES.asked('Tasks', 'Job')));
  // BATCH-263: the rule sees the clocks of the lines, so nobody reads that it
  // does not.
  assert.doesNotMatch(said, /does not see people clocked in/u);
  assert.ok(said.includes(LINE_HOURS_SENTENCES.notBilled('Tasks', 'Job')));
  // The assistant is told the same link and fields the form uses.
  const prompt = draftingSystemPrompt(customizationTargets(authored as never));
  assert.ok(prompt.includes('Lines people clock on.'));
  assert.ok(prompt.includes(`"relationId":"${TASK_PARENT}"`));
});

test('pay rates and billing of time on a line are refused in words, whichever block came first', () => {
  const words = LINE_HOURS_SENTENCES.notBilled('Tasks', 'Job');
  const clocked = applied(base, clocks(TASK_ID, JOB_ID));
  const rate = {
    kind: 'declareLabourCost',
    entity: TASK_ID,
    worker: 'northstar.app:entity.party',
  };
  assert.equal(refusedBy(clocked, rate), words);
  // Before the clock there is no time on the lines to value.
  assert.match(refusedBy(plain, rate), /^Pay rates need a record type/u);
  assert.equal(
    refusedBy(clocked, { kind: 'declareJournalCostObject', entityId: TASK_ID }),
    'A line belongs to its record, which collects the costs.',
  );
  for (const definition of [plain, clocked])
    assert.match(
      documentGenerationProblem(
        normalizeApplicationPackage(structuredClone(definition) as never),
        {
          sourceEntityId: TASK_ID,
          target: { kind: 'bill', lines: { kind: 'time' } },
        } as never,
      ) ?? '',
      /^Time clocked on Tasks cannot be billed yet: they are lines of Job,/u,
    );
});

test('the page says that removed lines are out of the hours of lines', () => {
  const cells = clockedTotalCells(
    [
      { fieldId: 'lines', aggregandTotal: { source: 'timeEntries' } },
      {
        fieldId: 'linked',
        source: 'link',
        aggregandTotal: { source: 'timeEntries' },
      },
    ],
    [
      { columnId: 'a', field: 'lines' },
      { columnId: 'b', field: 'linked' },
    ],
    { a: '6.50', b: '1.00' },
    [],
  );
  assert.equal(cells.a, `6.50 · ${LINE_TIME_TOTAL_NOTE}`);
  assert.equal(cells.b, '1.00');
  assert.equal(
    clockedTotalCells(
      [{ fieldId: 'lines', aggregandTotal: { source: 'timeEntries' } }],
      [{ columnId: 'a', field: 'lines' }],
      { a: '—' },
      ['lines'],
    ).a,
    'Hidden',
  );
});

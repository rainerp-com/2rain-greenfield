"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * LINE-HOST-1: a line of a record is a host for the clock and the work log as
 * its record is; the record can add the hours of its lines, and nothing else
 * over them; what a line cannot do yet is refused in words, whichever block
 * came first.
 */
const list_file_js_1 = require("../../packages/canonical-model/src/list-file.js");
const move_approval_js_1 = require("../../packages/canonical-model/src/move-approval.js");
const list_conditions_js_1 = require("../../packages/canonical-model/src/list-conditions.js");
const notice_source_js_1 = require("../../packages/canonical-model/src/notice-source.js");
const source_list_js_1 = require("../../packages/canonical-model/src/source-list.js");
const popup_actions_js_1 = require("../../packages/canonical-model/src/popup-actions.js");
const source_report_body_js_1 = require("../../packages/canonical-model/src/source-report-body.js");
const tick_actions_js_1 = require("../../packages/canonical-model/src/tick-actions.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const link_set_js_1 = require("../../packages/canonical-model/src/link-set.js");
const link_later_js_1 = require("../../packages/canonical-model/src/link-later.js");
const opened_record_schema_js_1 = require("../../packages/canonical-model/src/opened-record-schema.js");
const starting_value_schema_js_1 = require("../../packages/canonical-model/src/starting-value-schema.js");
const documents_js_1 = require("../../packages/canonical-model/src/documents.js");
const field_numbering_js_1 = require("../../packages/canonical-model/src/field-numbering.js");
const clock_asks_js_1 = require("../../packages/canonical-model/src/clock-asks.js");
const gathered_cost_js_1 = require("../../packages/canonical-model/src/gathered-cost.js");
const rate_asks_js_1 = require("../../packages/canonical-model/src/rate-asks.js");
const clock_starts_js_1 = require("../../packages/canonical-model/src/clock-starts.js");
const time_clock_js_1 = require("../../packages/canonical-model/src/time-clock.js");
const clock_stages_js_1 = require("../../packages/canonical-model/src/clock-stages.js");
const line_stock_js_1 = require("../../packages/canonical-model/src/line-stock.js");
const resource_timeline_js_1 = require("../../packages/canonical-model/src/resource-timeline.js");
const company_look_js_1 = require("../../packages/canonical-model/src/company-look.js");
const layout_js_1 = require("../../packages/canonical-model/src/layout.js");
const surface_presentation_schema_js_1 = require("../../packages/canonical-model/src/surface-presentation-schema.js");
const ordered_cost_js_1 = require("../../packages/canonical-model/src/ordered-cost.js");
const linked_paper_js_1 = require("../../packages/canonical-model/src/linked-paper.js");
const linked_names_js_1 = require("../../packages/canonical-model/src/linked-names.js");
const line_move_js_1 = require("../../packages/canonical-model/src/line-move.js");
const press_undo_js_1 = require("../../packages/canonical-model/src/press-undo.js");
const open_item_js_1 = require("../../packages/canonical-model/src/open-item.js");
const stock_cost_js_1 = require("../../packages/canonical-model/src/stock-cost.js");
const record_follower_js_1 = require("../../packages/canonical-model/src/record-follower.js");
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const move_condition_js_1 = require("../../packages/canonical-model/src/move-condition.js");
const booking_js_1 = require("../../packages/canonical-model/src/booking.js");
const far_dates_js_1 = require("../../packages/canonical-model/src/far-dates.js");
const exchange_asks_schema_js_1 = require("../../packages/canonical-model/src/exchange-asks-schema.js");
const workflows_js_1 = require("../../packages/canonical-model/src/workflows.js");
const layout_js_2 = require("../../packages/canonical-model/src/layout.js");
const due_terms_js_1 = require("../../packages/canonical-model/src/due-terms.js");
const ledger_dimension_js_1 = require("../../packages/canonical-model/src/ledger-dimension.js");
const role_choices_js_1 = require("../../packages/canonical-model/src/role-choices.js");
const company_rule_js_1 = require("../../packages/canonical-model/src/company-rule.js");
const billing_js_2 = require("../../packages/canonical-model/src/billing.js");
const booking_js_2 = require("../../packages/canonical-model/src/booking.js");
const change_history_js_1 = require("../../packages/canonical-model/src/change-history.js");
const file_import_js_1 = require("../../packages/canonical-model/src/file-import.js");
const role_choices_js_2 = require("../../packages/canonical-model/src/role-choices.js");
const label_paper_js_1 = require("../../packages/canonical-model/src/label-paper.js");
const source_report_body_js_2 = require("../../packages/canonical-model/src/source-report-body.js");
const record_codes_js_1 = require("../../packages/canonical-model/src/record-codes.js");
const report_chart_js_1 = require("../../packages/canonical-model/src/report-chart.js");
const report_papers_js_1 = require("../../packages/canonical-model/src/report-papers.js");
const company_budget_js_1 = require("../../packages/canonical-model/src/company-budget.js");
const monthly_books_js_1 = require("../../packages/canonical-model/src/monthly-books.js");
const own_company_bills_js_1 = require("../../packages/canonical-model/src/own-company-bills.js");
const move_condition_js_2 = require("../../packages/canonical-model/src/move-condition.js");
const line_fill_js_1 = require("../../packages/canonical-model/src/line-fill.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const formula_validation_bindings_js_1 = require("../../packages/canonical-model/src/formula-validation-bindings.js");
const derived_calculation_js_1 = require("../../packages/canonical-model/src/derived-calculation.js");
const line_totals_js_1 = require("../../packages/canonical-model/src/line-totals.js");
const linked_record_facts_js_1 = require("../../packages/canonical-model/src/linked-record-facts.js");
const document_generation_js_1 = require("../../packages/canonical-model/src/document-generation.js");
const linked_step_js_1 = require("../../packages/canonical-model/src/linked-step.js");
const role_reads_schema_js_1 = require("../../packages/canonical-model/src/role-reads-schema.js");
const starting_value_schema_js_2 = require("../../packages/canonical-model/src/starting-value-schema.js");
const record_stays_js_1 = require("../../packages/canonical-model/src/record-stays.js");
const reader_rungs_js_1 = require("../../packages/canonical-model/src/reader-rungs.js");
const protocol_js_1 = require("../../packages/compiler/src/protocol.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const line_host_fixture_js_1 = require("../helpers/line-host-fixture.js");
const time_totals_fixture_js_1 = require("../helpers/time-totals-fixture.js");
const base = (0, time_totals_fixture_js_1.readApp)();
const plain = (0, line_host_fixture_js_1.applied)(base, line_host_fixture_js_1.lineTypes);
const clocks = (...on) => (0, line_host_fixture_js_1.withClocks)(base, line_host_fixture_js_1.lineTypes, on);
const refusedBy = (definition, change) => {
    const result = (0, index_js_2.applyCustomizationPatches)(definition, [
        change,
    ]);
    strict_1.default.equal(result.status, 'refused', JSON.stringify(result));
    return result.message;
};
const bound = (definition) => (0, line_totals_js_1.bindLineTotals)((0, index_js_1.normalizeApplicationPackage)(structuredClone(definition)));
(0, node_test_1.default)('a line is a host with its record as parent, read from the stored relation and never from a name', () => {
    strict_1.default.equal((0, index_js_1.blockHost)(plain, line_host_fixture_js_1.JOB_ID)?.parent, null);
    strict_1.default.deepEqual((0, index_js_1.blockHost)(plain, line_host_fixture_js_1.TASK_ID)?.parent, {
        entityId: line_host_fixture_js_1.JOB_ID,
        label: 'Job',
        relationId: line_host_fixture_js_1.TASK_PARENT,
    });
    // The same relation under another ID still names the parent; without a
    // stored relation the name of the type says nothing.
    const renamed = structuredClone(plain);
    const relation = renamed.relations.find((r) => r.relationId === line_host_fixture_js_1.TASK_PARENT);
    relation.relationId = 'northstar.app:relation.custom_other';
    strict_1.default.equal((0, index_js_1.lineParent)(renamed, line_host_fixture_js_1.TASK_ID)?.relationId, 'northstar.app:relation.custom_other');
    renamed.relations = renamed.relations.filter((r) => r !== relation);
    strict_1.default.equal((0, index_js_1.lineParent)(renamed, line_host_fixture_js_1.TASK_ID), null);
});
(0, node_test_1.default)('Time entries and Work log are offered for a line, with its record named, and applied in either order', () => {
    const offer = (targets) => targets.find((t) => t.entityId === line_host_fixture_js_1.TASK_ID)?.lineOf;
    strict_1.default.equal(offer((0, index_js_2.timeEntriesTargets)(plain)), 'Job');
    strict_1.default.equal(offer((0, index_js_2.workLogTargets)(plain)), 'Job');
    for (const order of [
        [line_host_fixture_js_1.JOB_ID, line_host_fixture_js_1.TASK_ID],
        [line_host_fixture_js_1.TASK_ID, line_host_fixture_js_1.JOB_ID],
    ]) {
        const chain = clocks(...order);
        const authored = (0, line_host_fixture_js_1.applied)(base, chain);
        (0, index_js_2.draftWorkLog)(authored, { entityId: line_host_fixture_js_1.TASK_ID, categories: null, writers: 'permitted' }, chain);
        strict_1.default.throws(() => (0, index_js_2.draftTimeEntries)(authored, { entityId: line_host_fixture_js_1.TASK_ID }, chain), /Tasks already records time\./u);
    }
});
(0, node_test_1.default)('only clocked time is added over the lines of a record', () => {
    const authored = (0, line_host_fixture_js_1.applied)(base, [...clocks(line_host_fixture_js_1.TASK_ID, line_host_fixture_js_1.JOB_ID), ...line_host_fixture_js_1.lineTotals]);
    const result = bound(authored);
    strict_1.default.ok(result.status === 'bound', JSON.stringify(result));
    const hours = result.binding.rollups
        .get(line_host_fixture_js_1.JOB_ID)
        .find((entry) => entry.fieldId === line_host_fixture_js_1.JOB_LINES);
    strict_1.default.equal(hours.source, undefined);
    strict_1.default.equal(hours.aggregandTotal?.fieldId, line_host_fixture_js_1.TASK_HOURS);
    strict_1.default.equal(result.binding.lineTimeAggregates, true);
    const pinned = JSON.parse(JSON.stringify(hours));
    strict_1.default.deepEqual((0, line_totals_js_1.parseCompiledRollups)([pinned]), [hours]);
    // Any other inner total over lines is no pinned shape.
    const inner = { ...pinned.aggregandTotal };
    delete inner.source;
    delete inner.timePermissionId;
    inner.aggregandFieldId = line_host_fixture_js_1.TASK_HOURS;
    strict_1.default.equal((0, line_totals_js_1.parseCompiledRollups)([{ ...pinned, aggregandTotal: inner }]), null);
    // Largest and smallest would compare rounded hours.
    const largest = structuredClone(authored);
    largest.rollups.find((r) => r.fieldId === line_host_fixture_js_1.JOB_LINES).operator = 'max';
    const refused = bound(largest);
    strict_1.default.equal(refused.status === 'refused' && refused.message, 'A total of clocked-time totals adds them up: it cannot take the smallest or largest.');
});
(0, node_test_1.default)('an older runtime refuses a release that adds the hours of lines, by its number', () => {
    const family = protocol_js_1.PROJECTION_FAMILY_IDS.queryCatalog;
    const requirement = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, line_host_fixture_js_1.lineHostRelease)()).application.compiled.bundle.releaseManifest.projections.find((entry) => entry.familyId === family).requiredRuntimeCapability;
    strict_1.default.equal(requirement.minimumVersion, index_js_1.LINE_TIME_TOTAL_QUERY_READER, 'the hours of lines did not raise the query floor');
    strict_1.default.equal((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(family, requirement), null);
    strict_1.default.match((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(family, requirement, {
        [family]: {
            capabilityId: requirement.capabilityId,
            maximumSupportedVersion: index_js_1.LINE_TIME_TOTAL_QUERY_READER - 1,
        },
    }) ?? '', new RegExp(`requires version ${String(index_js_1.LINE_TIME_TOTAL_QUERY_READER)}`, 'u'));
    // Above every family's number of its day, so no older runtime knows it; what
    // joined later (STEPS-2, PAUSE-RENT-1, FEE-28-1, DELIVER-UNIT-1,
    // EVERY-LINKED-1, MANY-MAKERS-1, CREDIT-AHEAD-1, FORM-GAPS-1, MAKE-STOCK-1,
    // SEND-MAIL-1, SHOP-PLAN-1, COMPANY-RULES-1, REPEAT-BILL-1, PRICE-KIND-1,
    // HIRE-RIGHT-1, JOB-RIGHT-1, LOOKUP-KEEP-1, NUMBER-OWN-1, HIRE-CORRECT-1 with
    // one number for the page and the operation it presses, CREDIT-LIMIT-2,
    // READ-SCOPE-1, MADE-PLAN-1, MOVE-IN-BOOKS-1, FACTS-OF-DATES-1) stands above it, and no two of a
    // family share one.
    strict_1.default.equal(reader_rungs_js_1.QUERY_READER_MAXIMUM, index_js_1.BOOKED_TIME_QUERY_READER);
    const joined = [
        191,
        index_js_1.LINE_TIME_TOTAL_QUERY_READER,
        193,
        booking_js_2.BOOKING_PAUSE_OPERATION_READER,
        billing_js_2.BILLING_REACHED_PERCENTAGE_SURFACE_READER,
        linked_step_js_1.LINKED_STEP_STOCK_OPERATION_READER,
        // EVERY-LINKED-1: one number in two families.
        document_generation_js_1.DOCGEN_SHARE_SURFACE_READER,
        record_stays_js_1.STAYS_FINISHED_OPERATION_READER,
        199,
        billing_js_2.BILLING_UNUSED_TIME_SURFACE_READER,
        201,
        // MAKE-STOCK-1 and FORM-GAPS-1: one number in two families.
        202,
        move_condition_js_2.GIVEN_TEXT_OPERATION_READER,
        203,
        204,
        205,
        205,
        206,
        index_js_1.WORK_PLAN_READER,
        company_rule_js_1.COMPANY_RULE_OPERATION_READER,
        // CLOCK-FIX-1: one number in two families.
        clock_stages_js_1.CLOCK_STAGE_OPERATION_READER,
        clock_stages_js_1.CORRECTED_TIME_SURFACE_READER,
        field_numbering_js_1.OWN_NUMBERING_OPERATION_READER,
        starting_value_schema_js_2.STARTING_VALUE_OPERATION_READER,
        booking_js_2.BOOKING_LATER_OPERATION_READER,
        217,
        218,
        219,
        documents_js_1.CUSTOMER_LINK_DAYS_SURFACE_READER,
        move_condition_js_2.CREDIT_LIMIT_OPERATION_READER,
        // BUY-FROM-LIST-1.
        222,
        role_reads_schema_js_1.ROLE_READS_QUERY_READER,
        // SALES-TAX-T3A.
        224,
        change_history_js_1.CHANGE_HISTORY_OPERATION_READER,
        // ROLE-CHOICES-1.
        226,
        company_budget_js_1.COMPANY_BUDGET_OPERATION_READER,
        // SEVERAL-UNITS-1, in the family of pages.
        227,
        report_chart_js_1.REPORT_CHART_SURFACE_READER,
        monthly_books_js_1.MONTHLY_BOOKS_OPERATION_READER,
        // MADE-PLAN-1: one number in three families.
        index_js_1.MADE_TOTAL_QUERY_READER,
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
        open_item_js_1.HELD_PRICE_OPERATION_READER,
        linked_paper_js_1.LINKED_PAPER_SURFACE_READER,
        // PLAN-DATES-1.
        resource_timeline_js_1.WORK_PLAN_TOGETHER_READER,
        due_terms_js_1.DUE_TERMS_OPERATION_READER,
        record_follower_js_1.RECORD_FOLLOWER_OPERATION_READER,
        open_item_js_1.RESULT_MARK_OPERATION_READER,
        record_follower_js_1.RECORDS_APART_OPERATION_READER,
        // RHYTHM-CUSTOMER-1.
        billing_js_1.BILLING_RHYTHM_SURFACE_READER,
        // SHOP-RESULT-2, in the family of operations.
        ledger_dimension_js_1.GOODS_MARK_OPERATION_READER,
        // PRICE-DAYS-1, in the family of pages.
        billing_js_2.BILLING_STARTED_DAYS_SURFACE_READER,
        // MARKUP-1, in the family of operations.
        starting_value_schema_js_2.MARKED_UP_OPERATION_READER,
        // SMALL-GAPS-275: one in the family of pages, two of operations.
        document_generation_js_1.DOCGEN_READY_SURFACE_READER,
        linked_record_facts_js_1.LINKED_RECORD_OPERATION_READER,
        field_numbering_js_1.MOVE_NUMBERING_OPERATION_READER,
        // PARTS-BY-SECTION-1.
        line_stock_js_1.LINE_COST_OPERATION_READER,
        // ORDERED-PARTS-1, in the family of pages; the next two of operations.
        ordered_cost_js_1.ORDERED_PARTS_SURFACE_READER,
        move_condition_js_2.HAS_LINE_OPERATION_READER,
        line_fill_js_1.LINE_FILL_AMOUNT_OPERATION_READER,
        // START-UNDO-1, in the family of pages.
        press_undo_js_1.TAKE_BACK_SURFACE_READER,
        opened_record_schema_js_1.FINISHED_PIECE_OPERATION_READER,
        // SHOP-PLAN-2: one number in two families.
        index_js_1.WORK_PLAN_PLACES_READER,
        // OPENED-FILLS-1.
        opened_record_schema_js_1.OPENING_CONFIRM_OPERATION_READER,
        clock_stages_js_1.CLOCK_OPEN_WORK_OPERATION_READER,
        // SELL-HOME-1.
        move_condition_js_2.NOBODY_HAS_OPERATION_READER,
        exchange_asks_schema_js_1.EXCHANGE_ASKS_OPERATION_READER,
        link_set_js_1.SET_STOCK_PLACE_OPERATION_READER,
        // LOST-UNIT-1B, both in the family of operations.
        booking_js_2.BOOKING_LOSS_OPERATION_READER,
        linked_step_js_1.LINKED_STEP_PRESS_OPERATION_READER,
        // BILL-PRICE-1, in the family of operations.
        stock_cost_js_1.BILL_PRICE_OPERATION_READER,
        // FACTS-OF-DATES-1, in the family of queries.
        index_js_1.BOOKED_TIME_QUERY_READER,
        // PAPER-NAMES-1.
        linked_names_js_1.LINKED_NAME_SURFACE_READER,
        // PRICE-LIST-ANY-1, in the family of operations; SCREENS-UPGRADE-1, in the
        // family of pages, shares four numbers with these and has two of its own.
        starting_value_schema_js_2.PRICED_START_OPERATION_READER,
        // LINES-MOVE-1, in the family of pages.
        line_move_js_1.LINE_MOVE_SURFACE_READER,
        starting_value_schema_js_1.START_PLACES_OPERATION_READER,
        // STAGE-BILLS-1, in the family of pages.
        document_generation_js_1.DOCGEN_RULES_SURFACE_READER,
        booking_js_2.BOOKING_KIND_OPERATION_READER,
        // READ-LINK-90-1, in the family of pages.
        documents_js_1.CUSTOMER_LINK_READ_SURFACE_READER,
        // LINK-SET-LATER S3, in the family of operations.
        link_later_js_1.LINK_LATER_OPERATION_READER,
        // REPORT-OPENS-1, in the family of pages.
        report_papers_js_1.REPORT_PAPERS_SURFACE_READER,
        booking_js_2.BOOKING_MOMENTS_OPERATION_READER,
        // FEE-AT-28-1, in the family of pages.
        billing_js_2.BILLING_WITH_TIME_SURFACE_READER,
        // FACTS-OF-DATES-1, in the family of operations.
        derived_calculation_js_1.CALENDAR_COUNT_OPERATION_READER,
        // SMART-LIST-1, both in the family of pages.
        list_conditions_js_1.VIEW_CONDITION_SURFACE_READER,
        formula_validation_bindings_js_1.LINK_CONDITION_OPERATION_READER,
        source_list_js_1.SOURCE_LIST_SURFACE_READER,
        // FIND-AND-NOTICE-1, in the family of pages.
        notice_source_js_1.NOTICE_SURFACE_READER,
        source_list_js_1.SOURCE_DAYS_SURFACE_READER,
        // CLOCKS-1.
        clock_starts_js_1.CLOCK_START_OPERATION_READER,
        // TIME-RULES-1: what a clock asks, and whether somebody is on a break.
        clock_asks_js_1.CLOCK_ASKS_OPERATION_READER,
        time_clock_js_1.CLOCK_BREAK_SURFACE_READER,
        // MADE-COST-1, in the family of operations.
        rate_asks_js_1.RATE_ASKS_OPERATION_READER,
        gathered_cost_js_1.GATHERED_COST_OPERATION_READER,
        // RECORD-PARTS-1, in the family of pages.
        layout_js_2.LAYOUT_PARTS_SURFACE_READER,
        // LINES-FOLLOW-1.
        line_stock_js_1.LINES_FOLLOW_OPERATION_READER,
        // STAGE-BILLS-1, in the family of operations.
        linked_step_js_1.LINKED_STEP_BILL_OPERATION_READER,
        file_import_js_1.FILE_IMPORT_DESIGN_OPERATION_READER,
        file_import_js_1.FILE_IMPORT_LINES_OPERATION_READER,
        // BOOKS-IN-1.
        file_import_js_1.FILE_IMPORT_ENTRIES_OPERATION_READER,
        file_import_js_1.FILE_IMPORT_MOVING_OPERATION_READER,
        // ROLE-PDF-1, in the family of operations.
        role_choices_js_1.ROLE_PAPERS_OPERATION_READER,
        // ONE-SHOP-ROLE-1.
        ledger_dimension_js_1.OWN_RESULT_OPERATION_READER,
        // BILL-ACCOUNT-1, in the family of operations.
        open_item_js_1.LINE_ACCOUNT_OPERATION_READER,
        // IMPORT-FILE-1.
        file_import_js_1.FILE_IMPORT_OPERATION_READER,
        // SCAN-1.
        record_codes_js_1.RECORD_CODE_OPERATION_READER,
        // SCAN-1, a code on a paper and labels, in the family of pages.
        label_paper_js_1.PAPER_CODE_SURFACE_READER,
        // ROLE-SHARED-1, in the family of operations.
        role_choices_js_2.PRESS_TICKS_OPERATION_READER,
        // ROLE-SHARED-2, in the family of pages and of operations.
        layout_js_2.LAYOUT_SAME_NAME_SURFACE_READER,
        role_choices_js_2.ROLE_PARTIES_OPERATION_READER,
        // BUTTON-ACTS-1, in the family of pages; TICK-ACT-1, of operations.
        popup_actions_js_1.ENGINE_ACTION_SURFACE_READER,
        // BUTTON-ACTS-2, in the family of pages.
        popup_actions_js_1.OWN_RIGHT_ACTION_SURFACE_READER,
        // ROLE-SEND-1, in the family of operations.
        role_choices_js_1.ROLE_SENDS_OPERATION_READER,
        // INTERCO-BILL-1, in the family of operations.
        own_company_bills_js_1.OWN_COMPANY_BILLS_OPERATION_READER,
        tick_actions_js_1.TICK_ACTIONS_OPERATION_READER,
        // BOOKS-REPORT-1, in the family of pages.
        source_report_body_js_1.SOURCE_REPORT_SURFACE_READER,
        // LAST-RULES-1, in the family of pages.
        document_generation_js_1.DOCGEN_BOUGHT_SURFACE_READER,
        // BILL-CONTROL-1: one number in two families.
        move_approval_js_1.APPROVED_ISSUE_OPERATION_READER,
        list_file_js_1.LIST_FILE_SURFACE_READER,
        // GOING-OUT-1, all three in the family of operations.
        move_condition_js_1.BILLS_PAID_OPERATION_READER,
        booking_js_1.BOOKING_LATE_END_OPERATION_READER,
        far_dates_js_1.FAR_DATES_OPERATION_READER,
        // CODE-FLOW-1, in the family of pages.
        workflows_js_1.WORKFLOW_PROPOSES_SURFACE_READER,
        // SCREENS-UPGRADE-1, six in the family of pages.
        resource_timeline_js_1.TIMELINE_DETAIL_SURFACE_READER,
        surface_presentation_schema_js_1.PRESENTATION_BAR_SURFACE_READER,
        report_chart_js_1.REPORT_CHART_GRID_SURFACE_READER,
        company_look_js_1.COMPANY_LOOK_SURFACE_READER,
        layout_js_1.LAYOUT_SHOW_WHEN_SURFACE_READER,
        surface_presentation_schema_js_1.PRESENTATION_PAGE_SURFACE_READER,
        // CASH-BASIS-1, in the family of pages.
        source_report_body_js_2.SOURCE_CHOICE_SURFACE_READER,
        // BILL-FIRST-1.
        far_dates_js_1.STOCK_BACK_OPERATION_READER,
        linked_step_js_1.LINKED_STEP_GOODS_OPERATION_READER,
        move_condition_js_2.NO_OTHER_OPERATION_READER,
    ].sort((a, b) => a - b);
    const highest = [
        reader_rungs_js_1.SURFACE_READER_RUNGS,
        reader_rungs_js_1.OPERATION_READER_RUNGS,
        reader_rungs_js_1.QUERY_READER_RUNGS,
    ]
        .flatMap((rungs) => Object.values(rungs))
        .filter((rung) => rung >= 191);
    strict_1.default.deepEqual(highest.sort((a, b) => a - b), joined);
});
(0, node_test_1.default)('the hours of the lines are offered until the record shows them, and drafted as the two totals an owner can add by hand', () => {
    const authored = (0, line_host_fixture_js_1.applied)(base, clocks(line_host_fixture_js_1.TASK_ID));
    const [lines, ...more] = (0, index_js_2.clockedLines)(authored);
    strict_1.default.ok(lines && !more.length);
    strict_1.default.deepEqual([lines.shown, lines.hoursFieldId], [false, null]);
    const change = (0, index_js_2.draftLineHours)(lines, ' Hours on tasks ', {
        showOn: ['page'],
    });
    strict_1.default.equal((0, index_js_2.draftLineHours)(lines, ' '), null);
    const after = (0, line_host_fixture_js_1.applied)(authored, [(0, line_host_fixture_js_1.patch)(change)]);
    strict_1.default.equal(bound(after).status, 'bound');
    const [now] = (0, index_js_2.clockedLines)(after);
    strict_1.default.deepEqual([now.shown, now.hoursFieldId], [true, line_host_fixture_js_1.TASK_HOURS]);
    strict_1.default.equal((0, index_js_2.draftLineHours)(now, 'Again'), null);
    // With their own hours there already, only the sum is added; a total of
    // some of the lines is not the hours of all of them.
    const own = (0, line_host_fixture_js_1.applied)(authored, [line_host_fixture_js_1.lineTotals[0]]);
    strict_1.default.equal((0, index_js_2.draftLineHours)((0, index_js_2.clockedLines)(own)[0], 'Hours').kind, 'addDerivedValue');
    const some = structuredClone(after);
    some.rollups.find((r) => r.entityId === line_host_fixture_js_1.JOB_ID).filter = {};
    strict_1.default.equal((0, index_js_2.clockedLines)(some)[0].shown, false);
});
(0, node_test_1.default)('Customize offers the total, and the approver reads that the hours are not shown yet', async () => {
    const authored = (0, line_host_fixture_js_1.applied)(base, clocks(line_host_fixture_js_1.TASK_ID));
    const drafted = [];
    const service = (definition) => ({
        targets: () => Promise.resolve((0, index_js_2.customizationTargets)(definition)),
        draft: (input) => {
            drafted.push(input);
            return Promise.resolve({
                status: 'refused',
                code: 'STOPPED',
                message: 'stopped here',
            });
        },
        status: () => Promise.resolve({
            activeChain: [],
            patches: [],
            upgrades: [],
            activeReleaseId: 'r',
            activeReleaseRoot: 'a'.repeat(64),
            activeFence: 1,
            rollbackAvailable: false,
            upgradeRefusal: null,
        }),
    });
    const url = '/?customize';
    const page = await (0, customize_screen_js_1.renderCustomizeScreen)(service(authored), url, null);
    strict_1.default.match(page.html, /Hours of its lines, Job: Tasks/u);
    strict_1.default.match(page.html, /value="Hours on Tasks"/u);
    strict_1.default.match(page.html, /data-line-time-not-billed/u);
    await (0, customize_screen_js_1.renderCustomizeScreen)(service(authored), url, {
        action: 'draft',
        kind: 'addLineHours',
        entityId: line_host_fixture_js_1.TASK_ID,
        label: 'Hours on tasks',
        showAsked: '1',
        'show:page': 'on',
    });
    strict_1.default.deepEqual(drafted, [
        (0, index_js_2.draftLineHours)((0, index_js_2.clockedLines)(authored)[0], 'Hours on tasks', {
            showOn: ['page'],
        }),
    ]);
    const shown = await (0, customize_screen_js_1.renderCustomizeScreen)(service((0, line_host_fixture_js_1.applied)(authored, [line_host_fixture_js_1.lineTotals[0], line_host_fixture_js_1.lineTotals[2]])), url, null);
    strict_1.default.doesNotMatch(shown.html, /Hours of its lines, Job: Tasks/u);
    const said = JSON.stringify((0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: plain,
        storage: [],
        to: authored,
    }));
    strict_1.default.ok(said.includes(index_js_2.LINE_HOURS_SENTENCES.notShown('Tasks', 'Job')));
    strict_1.default.ok(said.includes(index_js_2.LINE_HOURS_SENTENCES.heard('Tasks', 'Job')));
    strict_1.default.deepEqual((0, index_js_1.timeClockEngineFacts)(authored).map((fact) => fact.ownerTypeId), [line_host_fixture_js_1.TASK_ID]);
    strict_1.default.ok(said.includes(index_js_2.LINE_HOURS_SENTENCES.asked('Tasks', 'Job')));
    // BATCH-263: the rule sees the clocks of the lines, so nobody reads that it
    // does not.
    strict_1.default.doesNotMatch(said, /does not see people clocked in/u);
    strict_1.default.ok(said.includes(index_js_2.LINE_HOURS_SENTENCES.notBilled('Tasks', 'Job')));
    // The assistant is told the same link and fields the form uses.
    const prompt = (0, index_js_2.draftingSystemPrompt)((0, index_js_2.customizationTargets)(authored));
    strict_1.default.ok(prompt.includes('Lines people clock on.'));
    strict_1.default.ok(prompt.includes(`"relationId":"${line_host_fixture_js_1.TASK_PARENT}"`));
});
(0, node_test_1.default)('pay rates and billing of time on a line are refused in words, whichever block came first', () => {
    const words = index_js_2.LINE_HOURS_SENTENCES.notBilled('Tasks', 'Job');
    const clocked = (0, line_host_fixture_js_1.applied)(base, clocks(line_host_fixture_js_1.TASK_ID, line_host_fixture_js_1.JOB_ID));
    const rate = {
        kind: 'declareLabourCost',
        entity: line_host_fixture_js_1.TASK_ID,
        worker: 'northstar.app:entity.party',
    };
    strict_1.default.equal(refusedBy(clocked, rate), words);
    // Before the clock there is no time on the lines to value.
    strict_1.default.match(refusedBy(plain, rate), /^Pay rates need a record type/u);
    strict_1.default.equal(refusedBy(clocked, { kind: 'declareJournalCostObject', entityId: line_host_fixture_js_1.TASK_ID }), 'A line belongs to its record, which collects the costs.');
    for (const definition of [plain, clocked])
        strict_1.default.match((0, document_generation_js_1.documentGenerationProblem)((0, index_js_1.normalizeApplicationPackage)(structuredClone(definition)), {
            sourceEntityId: line_host_fixture_js_1.TASK_ID,
            target: { kind: 'bill', lines: { kind: 'time' } },
        }) ?? '', /^Time clocked on Tasks cannot be billed yet: they are lines of Job,/u);
});
(0, node_test_1.default)('the page says that removed lines are out of the hours of lines', () => {
    const cells = (0, surface_composition_js_1.clockedTotalCells)([
        { fieldId: 'lines', aggregandTotal: { source: 'timeEntries' } },
        {
            fieldId: 'linked',
            source: 'link',
            aggregandTotal: { source: 'timeEntries' },
        },
    ], [
        { columnId: 'a', field: 'lines' },
        { columnId: 'b', field: 'linked' },
    ], { a: '6.50', b: '1.00' }, []);
    strict_1.default.equal(cells.a, `6.50 · ${index_js_1.LINE_TIME_TOTAL_NOTE}`);
    strict_1.default.equal(cells.b, '1.00');
    strict_1.default.equal((0, surface_composition_js_1.clockedTotalCells)([{ fieldId: 'lines', aggregandTotal: { source: 'timeEntries' } }], [{ columnId: 'a', field: 'lines' }], { a: '—' }, ['lines']).a, 'Hidden');
});

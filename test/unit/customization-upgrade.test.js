"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.changeKindBase = exports.changeKindCases = void 0;
require("../helpers/use-orders-design.js");
const own_company_bills_design_js_1 = require("../helpers/own-company-bills-design.js");
const buying_orders_js_1 = require("../helpers/buying-orders.js");
const company_budget_fixture_js_1 = require("../helpers/company-budget-fixture.js");
const ordered_cost_designs_js_1 = require("../helpers/ordered-cost-designs.js");
const made_plan_js_1 = require("../helpers/made-plan.js");
const work_plan_shop_js_1 = require("../helpers/work-plan-shop.js");
const due_changes_js_1 = require("../helpers/due-changes.js");
const starting_values_fixture_js_1 = require("../helpers/starting-values-fixture.js");
const kept_records_fixture_js_1 = require("../helpers/kept-records-fixture.js");
const linked_step_fixture_js_1 = require("../helpers/linked-step-fixture.js");
const booking_rule_fixture_js_1 = require("../helpers/booking-rule-fixture.js");
const ai_draft_kinds_js_1 = require("../../packages/customization/src/ai-draft-kinds.js");
const move_approval_js_1 = require("../../packages/canonical-model/src/move-approval.js");
const drafting_kind_choice_js_1 = require("../helpers/drafting-kind-choice.js");
const build_eval_cases_js_1 = require("../agent/build-eval-cases.js");
const record_template_binding_js_1 = require("../../packages/customization/src/record-template-binding.js");
const popup_revision_js_1 = require("../../packages/customization/src/popup-revision.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const company_rule_fixture_js_1 = require("../helpers/company-rule-fixture.js");
const customization_service_js_1 = require("../../packages/postgres-provider/src/customization-service.js");
const upgrade_replay_js_1 = require("../../packages/customization/src/upgrade-replay.js");
const booking_slot_js_1 = require("../../packages/customization/src/booking-slot.js");
const made_cost_designs_js_1 = require("../helpers/made-cost-designs.js");
const money_asks_design_js_1 = require("../helpers/money-asks-design.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const openItemFixture = __importStar(require("../helpers/open-item-fixture.js"));
const postingRuleFixture = __importStar(require("../helpers/posting-rule-fixture.js"));
const matchFixture = __importStar(require("../fixtures/document-match.js"));
const lineStockFixture = __importStar(require("../helpers/line-stock-fixture.js"));
const line_fill_fixture_js_1 = require("../helpers/line-fill-fixture.js");
const bom_fill_fixture_js_1 = require("../helpers/bom-fill-fixture.js");
const structureFixture = __importStar(require("../helpers/structure-fixture.js"));
const item_flow_fixture_js_1 = require("../helpers/item-flow-fixture.js");
const billing_drafts_fixture_js_1 = require("../helpers/billing-drafts-fixture.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const formula_validation_js_1 = require("../../packages/canonical-model/src/formula-validation.js");
const document_posting_js_1 = require("../../packages/canonical-model/src/document-posting.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const docgen_fixture_js_1 = require("../helpers/docgen-fixture.js");
const without_document_posting_js_1 = require("../helpers/without-document-posting.js");
const without_stated_total_js_1 = require("../helpers/without-stated-total.js");
const resource_rows_fixture_js_1 = require("../helpers/resource-rows-fixture.js");
const booking_set_fixture_js_1 = require("../helpers/booking-set-fixture.js");
const document_email_changes_js_1 = require("../helpers/document-email-changes.js");
const booking_states_fixture_js_1 = require("../helpers/booking-states-fixture.js");
const record_follows_fixture_js_1 = require("../helpers/record-follows-fixture.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
/**
 * WRITTEN-AT-APPLY-1: `test/helpers/change-kind-cases.ts` reads `cases` from
 * this file, so a new kind has its case in one place; then no test here runs.
 */
const test = (process.env.CHANGE_KIND_CASES_ONLY ? () => undefined : node_test_1.default);
const file = 'apps/web/release/app.authored.json';
const base = JSON.parse((0, node_fs_1.readFileSync)(file, 'utf8'));
exports.changeKindBase = base;
const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled')).application;
const acknowledgement = (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(file, 'northstar.app:package.application');
const patch = (input) => customization.CustomizationPatchSchema.parse(input);
function applied(source, changes) {
    const result = customization.applyCustomizationPatches(source, changes.map(patch));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result.status === 'applied' ? null : result));
    return result.authored;
}
const id = (s) => 'northstar.app:' + s;
const equipment = id('entity.custom_equipment');
const record = {
    kind: 'addRecordType',
    label: 'Equipment',
    companyOwnership: 'entityOwned',
    fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Status', type: 'choice', options: ['Ready', 'Held'] },
    ],
};
const extended = applied(base, [record]);
const bookingOffers = (source) => customization.customizationTargets((0, index_js_1.normalizeApplicationPackage)(source))
    .bookingClasses;
const bookingDraft = {
    kind: 'declareBookingClass',
    bookingClass: {
        action: 'declare',
        resource: { entityId: equipment },
        member: { entityId: id('entity.item') },
        owner: { entityId: id('entity.party') },
    },
};
const booking = customization.draftBookingClass(bookingOffers(extended), bookingDraft);
const field = {
    kind: 'addField',
    entity: equipment,
    field: { label: 'Bay', type: 'text' },
    screens: 'record',
};
const action = { kind: 'operation', id: id('operation.item_update') };
const limit = { kind: 'narrowPermission', target: action, roleKey: 'viewer' };
const files = {
    kind: 'addDocumentField',
    schemaVersion: 'northstar.document-field/v1',
    entityId: equipment,
    fieldId: id('field.custom_equipment_photos'),
    label: 'Evidence',
    type: 'files',
    maxCount: 1,
    required: false,
    allowedCategoryIds: [],
};
const schemaVersion = formula_validation_js_1.VALIDATION_NODE_VERSION;
const price = id('field.item_price_cad');
const rule = {
    kind: 'addValidation',
    rule: {
        kind: 'validationRule',
        schemaVersion,
        ruleId: id('rule.custom_minimum_item_price'),
        targetId: id('entity.item'),
        boundOperationIds: [
            id('operation.item_create'),
            id('operation.item_update'),
        ],
        trigger: { schemaVersion, kind: 'afterDefaultsOrChangedFields' },
        absence: { schemaVersion, kind: 'validationThreeValued' },
        effect: 'refuse',
        existingRecords: 'grandfather',
        message: 'Enter a price of at least $10.',
        fieldAnchors: [price],
        predicate: {
            schemaVersion,
            kind: 'comparison',
            operator: 'greaterThanOrEqual',
            left: { schemaVersion, kind: 'field', fieldId: price, select: 'value' },
            right: {
                schemaVersion,
                kind: 'literal',
                scalar: {
                    kind: 'decimal',
                    value: '10',
                    precision: 38,
                    scale: 4,
                    currency: null,
                    unit: null,
                },
            },
        },
    },
};
const targets = customization.customizationTargets((0, index_js_1.normalizeApplicationPackage)(base));
const calculated = customization.calculatedDisplayDraft(targets.calculatedDisplayTargets.find((t) => t.recordSurfaceId === id('surface.item_detail')), {
    label: 'Margin CAD',
    operator: 'subtract',
    leftFieldId: price,
    rightFieldId: id('field.item_standard_cost_cad'),
    listSurfaceId: id('surface.item_list'),
});
const template = {
    kind: 'addDocumentTemplateRevision',
    schemaVersion: 'northstar.document-template-revision/v1',
    templateId: id('template.custom_equipment_sheet'),
    revisionId: id('revision.custom_equipment_sheet_1'),
    previousRevisionId: null,
    entityId: equipment,
    label: 'Equipment sheet',
    documentKind: 'workOrder',
    headerQueryId: id('query.custom_equipment_get'),
    identityFieldId: id('field.custom_equipment_name'),
    currencyFieldId: null,
    format: {
        locale: 'en-CA',
        timeZone: 'America/Edmonton',
        currency: 'CAD',
        dateStyle: 'medium',
        numberGrouping: true,
        pageSize: 'LETTER',
    },
    layout: [{ kind: 'heading', text: 'Equipment sheet' }],
    pageNumbers: true,
};
const templated = applied(extended, [template]);
function declaration(def, table, key, subject) {
    const found = def[table].find((row) => row[key] === subject);
    strict_1.default.ok(found, subject);
    return found;
}
const assemblies = (0, ordered_cost_designs_js_1.assemblyChain)().reduce((authored, one) => (0, ordered_cost_designs_js_1.changed)(authored, one), base);
const retiredAssemblies = structuredClone(assemblies);
declaration(retiredAssemblies, 'entities', 'entityId', ordered_cost_designs_js_1.countsForAssemblies.entity).lifecycle = 'retired';
function retirement(table, key, subject, change) {
    const conflict = structuredClone(base);
    declaration(conflict, table, key, subject).lifecycle = 'retired';
    return { conflict, change, subject, code: 'RETIRED_TARGET' };
}
function collision(change, subject, mutate, code = 'ID_COLLISION') {
    const conflict = structuredClone(base);
    mutate(conflict);
    return { conflict, change, subject, code };
}
const changeSet = (...patches) => ({ kind: 'changeSet', patches });
const blueLook = {
    accent: 'blue',
    ground: 'grey',
    corners: 'round',
    rows: 'compact',
    mode: 'dark',
};
const logicBlock = {
    kind: 'saveLogicBlock',
    block: {
        logicBlockId: 'weekend-rate',
        label: 'Weekend rate',
        description: 'Doubles the day rate on a weekend.',
        inputs: [{ key: 'rate', label: 'Day rate', type: 'integer' }],
        outputs: [{ key: 'charge', label: 'Charge', type: 'integer' }],
        body: 'return { charge: input.rate * 2 };',
        examples: [
            { label: 'Saturday', input: { rate: 100 }, output: { charge: 200 } },
        ],
    },
};
/** A design that has this workflow already. */
const afterReceiving = (design) => ({
    ...structuredClone(design),
    workflows: [
        {
            workflowId: 'after-receiving',
            schemaVersion: 'v6',
            trigger: 'goodsReceiptPosted',
            bodyDigest: 'a'.repeat(64),
            grants: { queries: [id('query.item_list')], operations: [] },
        },
    ],
});
const ruleHosts = (0, company_rule_fixture_js_1.hireAuthored)();
const withoutReturned = structuredClone(ruleHosts);
for (const machine of withoutReturned.stateMachines)
    machine.transitions = machine.transitions.filter((transition) => transition.transitionId !== company_rule_fixture_js_1.RETURNED);
const item = id('entity.item');
const itemList = id('surface.item_list');
const itemSku = id('field.item_sku');
const feePlan = {
    kind: 'addRatePlanVersion',
    schemaVersion: 'v6',
    ratePlan: {
        schemaVersion: 'v6',
        id: 'service-fee',
        version: '1',
        currency: 'CAD',
        serviceUnit: 'service',
        schedule: { kind: 'anniversary', months: 1 },
        slots: [{ id: 'fee', kind: 'money', currency: 'CAD', scale: 2 }],
        components: [
            {
                kind: 'fixed',
                id: 'retainer',
                base: 'enrollment',
                stage: 'afterCapBeforeTax',
                amount: 'fee',
                taxClassification: 'untaxed',
                occurrence: {
                    kind: 'recurring',
                    cadence: { kind: 'anniversary', months: 1 },
                },
            },
        ],
    },
};
const itemFiles = {
    ...files,
    entityId: item,
    fieldId: id('field.custom_item_photos'),
};
const itemRetired = (change) => retirement('entities', 'entityId', item, change);
const listRetired = (change) => retirement('surfaces', 'surfaceId', itemList, change);
const retiredAction = (change) => retirement('operations', 'operationId', action.id, change);
const calendar = targets.calendars.find((t) => t.points.some((p) => p.point.fieldId === id('field.location_status_changed_at')));
const calendarStart = id('field.location_status_changed_at');
const board = targets.boards.find((t) => t.frame.listSurfaceId === id('surface.purchase_order_list'));
const form = targets.layouts.find((l) => l.body.surfaceId === id('surface.sales_order_form') &&
    l.body.mode === 'create');
const address = {
    kind: 'addAddressField',
    schemaVersion: 'v6',
    entity: id('entity.item'),
    fieldId: id('field.custom_item_site'),
    label: 'Site',
    required: false,
};
const mapSurface = id('surface.item_detail');
const map = {
    kind: 'addMapPlacement',
    schemaVersion: 'v6',
    fieldId: address.fieldId,
    surfaceId: mapSurface,
    placementId: id('placement.custom_site_map'),
    sectionId: mapSurface + '/detail/northstar.app:slot.item_detail_sections/details',
};
const depotAddress = {
    ...address,
    entity: equipment,
    fieldId: id('field.custom_equipment_depot'),
};
const depotBase = applied(extended, [depotAddress]);
const depotMap = customization
    .customizationTargets((0, index_js_1.normalizeApplicationPackage)(depotBase))
    .maps.find((t) => t.frame.entityId === equipment);
const equipmentPopup = customization
    .customizationTargets((0, index_js_1.normalizeApplicationPackage)(extended))
    .popupActions.find((o) => o.surface === id('surface.custom_equipment_detail') &&
    o.target.kind === 'update');
const appointment = {
    kind: 'addDateTimeField',
    schemaVersion: 'northstar.date-time-field/v1',
    target: { kind: 'tenantRecordType', recordTypeId: equipment },
    fieldId: id('field.custom_equipment_service_at'),
    label: 'Service appointment',
    required: false,
    zoneSource: { kind: 'perRecordIana', version: 'v1' },
};
const equipmentReports = (definition) => customization
    .customizationTargets((0, index_js_1.normalizeApplicationPackage)(definition))
    .reports.find((target) => target.source.entityId === equipment);
const equipmentReport = customization.draftReport(equipmentReports(extended), 'Equipment counts', index_js_1.ReportChoicesSchema.parse({
    dimensions: [
        { kind: 'direct', fieldId: id('field.custom_equipment_status') },
    ],
    measures: [
        {
            kind: 'inline',
            measureId: id('measure.custom_count'),
            label: 'Count',
            operator: { kind: 'count' },
        },
    ],
    filters: [],
    outputs: [{ kind: 'table' }],
}));
const cancel = id('operation.purchase_order_draft_cancel');
const newOption = id('option.custom_equipment_status_loaned');
const terms = id('field.sales_order_payment_terms');
function appendOption(target, optionId, label) {
    const type = declaration(target, 'fields', 'fieldId', terms).fieldType;
    type.options.push({ ...type.options[0], optionId, label, orderKey: 90 });
}
const collectionBase = applied(extended, [
    {
        kind: 'addLineTable',
        entity: equipment,
        label: 'Steps',
        fields: [
            { label: 'Step', type: 'text' },
            { label: 'Copies', type: 'number' },
        ],
    },
]);
const collection = customization
    .customizationTargets((0, index_js_1.normalizeApplicationPackage)(collectionBase))
    .templateBindings.find((o) => o.frame.entityId === equipment);
const copies = collection.columns.find((c) => c.label === 'Copies').fieldId;
const changedCopies = structuredClone(collectionBase);
declaration(changedCopies, 'fields', 'fieldId', copies).fieldType = {
    kind: 'textFieldType',
    schemaVersion: 'v6',
    maximumLength: 240,
};
const reportOperand = id('field.custom_equipment_status');
const missingReportOperand = structuredClone(extended);
missingReportOperand.fields = missingReportOperand.fields.filter((field) => field.fieldId !== reportOperand);
const equipmentList = id('surface.custom_equipment_list');
const equipmentPresentation = customization.presentationMember(customization
    .customizationTargets((0, index_js_1.normalizeApplicationPackage)(extended))
    .presentation.filter((t) => t.surfaceId === equipmentList), {
    kind: 'addPresentationRevision',
    surface: equipmentList,
    tones: [
        {
            target: 'row',
            fieldId: reportOperand,
            operator: 'equal',
            compareTo: { value: 'Held' },
            tone: 'blocked',
            reason: 'On hold',
        },
    ],
});
/** X12: a computed value over an operand the destination retired. */
function derivedValueCase() {
    const meter = {
        ...record,
        label: 'Meter',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Hours', type: 'decimal', scale: 2 },
            { label: 'Billed', type: 'decimal', scale: 2 },
        ],
    };
    const source = applied(base, [meter]);
    const hours = id('field.custom_meter_hours');
    // The destination does not carry the Meter type the source built.
    return {
        source,
        conflict: extended,
        change: {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: id('entity.custom_meter'),
            value: {
                kind: 'derived',
                fieldId: id('field.custom_meter_billed'),
                expression: {
                    kind: 'arithmetic',
                    operator: 'multiply',
                    left: { kind: 'field', fieldId: hours },
                    right: { kind: 'decimalLiteral', value: '2' },
                },
            },
        },
        code: 'RETIRED_TARGET',
        subject: id('entity.custom_meter'),
    };
}
/** A fee note and a receipt, then the receipt's application, declared. */
function openItemCase(table, subject) {
    const built = openItemFixture.patches;
    const conflict = structuredClone(base);
    conflict[table] = [{ schemaVersion: 'v6', entityId: subject }];
    return {
        prefix: [changeSet(...built.slice(0, 5))],
        conflict,
        change: changeSet(...built.slice(5, 11), openItemFixture.rolePatches[0], openItemFixture.rolePatches[1], openItemFixture.rolePatches[3]),
        code: 'ID_COLLISION',
        subject,
    };
}
const taxableFeeNotes = (0, open_item_fixture_js_1.openItemAuthored)().authored;
taxableFeeNotes.openItems.find((entry) => entry.entityId === open_item_fixture_js_1.NOTE).documentDateFieldId = id('field.custom_fee_note_document_date');
// OO-2a: posted fee notes, and the same with the carry-in already declared.
const postedFeeNotes = (0, open_item_fixture_js_1.openItemAuthored)({ posting: true }).authored;
const DUE_DAYS = { companyDays: '30' };
const dueFeeNotes = applied(postedFeeNotes, [
    { kind: 'declareDueTerms', entity: openItemFixture.NOTE, ...DUE_DAYS },
]);
const carriedFeeNotes = (0, open_item_fixture_js_1.openItemAuthored)({ posting: true, carryIn: true })
    .authored;
// POSTING-RULES-1: owner-built deposits, and the same with deposits retired.
const deposits = postingRuleFixture.postingRuleCustomized().authored;
// A destination whose deposits already carry the forfeiture rule.
const postedDeposits = postingRuleFixture.postingRuleCustomized([
    postingRuleFixture.forfeitMember,
]).authored;
const retiredDeposits = structuredClone(deposits);
declaration(retiredDeposits, 'entities', 'entityId', postingRuleFixture.DEPOSIT).lifecycle = 'retired';
const retiredFeeNotes = structuredClone(taxableFeeNotes);
declaration(retiredFeeNotes, 'entities', 'entityId', open_item_fixture_js_1.NOTE).lifecycle =
    'retired';
// P2P-1: a charging document with order lines, and the same retired.
// REPEAT-BILL-1: agreements billed a fixed amount every month on an invoice.
const agreements = applied(base, [
    customization.draftBookedRecord(base, {
        label: 'Agreements',
        customer: { target: id('entity.party'), label: 'Customer' },
        booked: { newLabel: 'Places' },
    }),
]);
const billedAgreements = applied(agreements, [
    customization.draftPriceRule(agreements, {
        record: id('entity.custom_agreements'),
        name: 'Monthly amount',
        unit: 'eachMonth',
        schedule: 'month',
        currency: 'CAD',
        customer: id('relation.custom_agreements_customer'),
        currencyField: id('field.custom_agreements_currency'),
        start: id('field.custom_agreements_starts_at'),
        end: id('field.custom_agreements_ends_at'),
        zone: 'America/Edmonton',
        invoice: { newLabel: 'Agreement invoice', prefix: 'AI' },
    }),
]);
const buyableOrders = (0, buying_orders_js_1.withoutBuying)();
const retiredOrders = structuredClone(buyableOrders);
declaration(retiredOrders, 'entities', 'entityId', buying_orders_js_1.BUYING.entity).lifecycle =
    'retired';
const plannable = (0, made_plan_js_1.withoutPlan)();
const retiredPlannable = structuredClone(plannable);
declaration(retiredPlannable, 'entities', 'entityId', made_plan_js_1.PLANNING_DAYS.entity).lifecycle = 'retired';
const retiredRepeatBilled = structuredClone(billedAgreements);
declaration(retiredRepeatBilled, 'entities', 'entityId', id('entity.custom_agreements')).lifecycle = 'retired';
const matchableCharges = matchFixture.matchCustomized(matchFixture.MILL)
    .authored;
const retiredCharges = structuredClone(matchableCharges);
declaration(retiredCharges, 'entities', 'entityId', matchFixture.ids(matchFixture.MILL).charge).lifecycle = 'retired';
const orderMatch = (() => {
    const d = matchFixture.matchDeclaration(matchableCharges, matchFixture.MILL);
    return {
        kind: 'declareDocumentMatch',
        schemaVersion: 'v6',
        entity: d.entityId,
        line: {
            quantityFieldId: d.line.quantityFieldId,
            unitPriceFieldId: d.line.unitPriceFieldId,
            discountFieldId: d.line.discountFieldId,
        },
        order: Object.fromEntries(Object.entries(d.order).filter(([key]) => key !== 'unitFieldId')),
        priceBasis: 'order',
        deciderPermissionId: d.deciderPermissionId,
    };
})();
const flippedFeeNotes = structuredClone(taxableFeeNotes);
flippedFeeNotes.openItems.find((i) => i.entityId === open_item_fixture_js_1.NOTE).side = 'credit';
// BILLING-BINDINGS 1a: an agreement billed onto the fee note, unbound.
const unboundAgreements = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ unbound: true })
    .authored;
const retiredAgreements = structuredClone(unboundAgreements);
declaration(retiredAgreements, 'entities', 'entityId', id('entity.custom_agreement')).lifecycle = 'retired';
// PARTS-FROM-STOCK slice 1: a repair order with lines, before its lines take
// stock, and the same with the repair order retired.
const repairOrders = applied(base, [lineStockFixture.hostChange()]);
const retiredRepairOrders = structuredClone(repairOrders);
// MADE-COST-1: jobs whose hours have a cost rate, and the same retired.
const clockedBase = (0, made_cost_designs_js_1.clockedJobs)();
const retiredClockedBase = structuredClone(clockedBase);
declaration(retiredClockedBase, 'entities', 'entityId', made_cost_designs_js_1.COST_LINES.entity).lifecycle = 'retired';
// BOOKS-MONTH-1: the journal draft, and the same retired.
const retiredJournal = structuredClone(base);
declaration(retiredJournal, 'entities', 'entityId', id('entity.bookkeeping_draft')).lifecycle = 'retired';
const withoutRepairList = structuredClone(repairOrders);
declaration(withoutRepairList, 'surfaces', 'surfaceId', id('surface.custom_repair_order_list')).lifecycle = 'retired';
// BOM-3a: a parts list whose lines may name another parts list.
const partsLists = applied(base, [structureFixture.listChange()]);
const retiredPartsLists = structuredClone(partsLists);
declaration(retiredPartsLists, 'entities', 'entityId', structureFixture.LIST).lifecycle = 'retired';
declaration(retiredRepairOrders, 'entities', 'entityId', id('entity.custom_repair_order')).lifecycle = 'retired';
// RECORD-FOLLOWS-1: the types and buttons, before one record follows another.
const followHosts = applied(base, [
    ...(0, record_follows_fixture_js_1.followTypes)(),
    ...(0, record_follows_fixture_js_1.followButtons)(),
]);
const retiredFollowHosts = structuredClone(followHosts);
declaration(retiredFollowHosts, 'entities', 'entityId', id('entity.custom_unit')).lifecycle = 'retired';
// BUDGET-CHARTS-1: the owner's own budget rows, before they are named.
const budgetRows = applied(base, [(0, company_budget_fixture_js_1.budgetType)()]);
const retiredBudgetRows = structuredClone(budgetRows);
declaration(retiredBudgetRows, 'entities', 'entityId', company_budget_fixture_js_1.BUDGET).lifecycle =
    'retired';
// INTERCO-BILL-1: invoices, credit notes and office bills before the part.
const ownBillPapers = (0, own_company_bills_design_js_1.ownBillsDesign)(own_company_bills_design_js_1.BEFORE_OWN_BILLS)
    .authored;
const retiredOwnBillPapers = structuredClone(ownBillPapers);
declaration(retiredOwnBillPapers, 'entities', 'entityId', (0, own_company_bills_design_js_1.becomesBill)().invoice).lifecycle = 'retired';
// SEND-MAIL-1: a quote with its customer and PDF, before it is sent by email.
const quotes = applied(base, (0, document_email_changes_js_1.quoteTypes)());
const retiredQuotes = structuredClone(quotes);
declaration(retiredQuotes, 'entities', 'entityId', document_email_changes_js_1.EMAIL.quote).lifecycle =
    'retired';
// SERVICE-DUE-1: the four types before a Job reads a meter, and with both
// readings before a Plan is due again; each with its own type retired.
const dueHosts = applied(base, [
    { kind: 'changeSet', patches: (0, due_changes_js_1.dueTypes)() },
]);
const dueReadings = applied(dueHosts, [(0, due_changes_js_1.jobReading)(), (0, due_changes_js_1.plainReading)()]);
const [retiredDueJob, retiredDuePlan] = [
    [dueHosts, due_changes_js_1.DUE.job],
    [dueReadings, due_changes_js_1.DUE.plan],
].map(([from, entityId]) => {
    const copy = structuredClone(from);
    declaration(copy, 'entities', 'entityId', entityId).lifecycle = 'retired';
    return copy;
});
// LOOKUP-KEEP-1: jobs that start at their customer's hourly price.
const startTypes = applied(base, [
    { kind: 'changeSet', patches: (0, starting_values_fixture_js_1.startingPatches)() },
]);
const retiredStart = structuredClone(startTypes);
declaration(retiredStart, 'entities', 'entityId', starting_values_fixture_js_1.hourlyRule.entity).lifecycle =
    'retired';
// JOB-RIGHT-1: jobs, their sections and the kinds of work a section names.
const keptTypes = applied(base, [
    { kind: 'changeSet', patches: (0, kept_records_fixture_js_1.keptPatches)() },
]);
const [retiredKept, retiredEnding] = [kept_records_fixture_js_1.KEPT.while.entity, kept_records_fixture_js_1.KEPT.links.entity].map((entityId) => {
    const copy = structuredClone(keptTypes);
    declaration(copy, 'entities', 'entityId', entityId).lifecycle = 'retired';
    return copy;
});
// BOM-1: the Pattern and Sheet record types before the Sheet fills its
// lines from its Pattern, and the same with the Sheet retired.
const fillHosts = applied(base, (0, line_fill_fixture_js_1.fillHostPatches)());
const retiredFillHosts = structuredClone(fillHosts);
declaration(retiredFillHosts, 'entities', 'entityId', id('entity.custom_sheet')).lifecycle = 'retired';
// TIME-CLOCK slice 1: a time block on the repair order (with its rules
// member first), and the rules alone over a base whose rules no member wrote.
const [timeBlock, timeRules] = customization.draftTimeEntries(repairOrders, { entityId: id('entity.custom_repair_order') });
// LABOUR-COST-2: pay rates on a clocked repair order that is a cost object.
// FREIGHT-COST-1: a supplier bill that posts to expense, and the same retired.
const supplierBills = applied(base, [
    customization.draftSupplierSettlement(base, 'Other bill', {
        target: id('entity.party'),
        prefix: 'OB',
        paymentLabel: 'Money out',
        paymentPrefix: 'MO',
        applicationLabel: 'Pay a bill',
    }),
]);
const retiredSupplierBills = structuredClone(supplierBills);
declaration(retiredSupplierBills, 'entities', 'entityId', id('entity.custom_other_bill')).lifecycle = 'retired';
const clockedRepairOrders = applied(repairOrders, [
    changeSet(timeBlock, timeRules),
    {
        kind: 'declareJournalCostObject',
        entityId: id('entity.custom_repair_order'),
        scope: 'line',
        relationId: id('relation.custom_journal_repair_order'),
        operationId: id('operation.bookkeeping_draft_post'),
    },
]);
const retiredClockedRepairOrders = structuredClone(clockedRepairOrders);
declaration(retiredClockedRepairOrders, 'entities', 'entityId', id('entity.custom_repair_order')).lifecycle = 'retired';
const retiredJobJournal = structuredClone(repairOrders);
declaration(retiredJobJournal, 'entities', 'entityId', id('entity.bookkeeping_draft')).lifecycle = 'retired';
// CLOCK-FIX-1: a day clock stands on a type of its own, beside the job's.
const withWorkDays = applied(clockedRepairOrders, [
    {
        kind: 'addRecordType',
        label: 'Work day',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    },
]);
const retiredWorkDays = structuredClone(withWorkDays);
declaration(retiredWorkDays, 'entities', 'entityId', id('entity.custom_work_day')).lifecycle = 'retired';
// MONEY-ASKS-1: a company that holds deposits, and the same with them retired.
const withHeldMoney = (0, three_in_one_setup_js_1.composeSteps)(money_asks_design_js_1.MONEY_STEPS).authored;
const retiredHeldMoney = structuredClone(withHeldMoney);
declaration(retiredHeldMoney, 'entities', 'entityId', id(`entity.${money_asks_design_js_1.HELD}`)).lifecycle = 'retired';
// WORK-LOG slice 1: the block replays over the same retired-type destination.
const workLogBlock = customization.draftWorkLog(repairOrders, {
    entityId: id('entity.custom_repair_order'),
    categories: { required: true, labels: ['Found', 'Did', 'Next'] },
    writers: 'permitted',
});
const foreignRules = structuredClone(base);
foreignRules.timeClockRules = {
    revision: id('revision.tcr_foreign'),
    overlap: 'refuse',
    flagOpenAfterHours: 8,
    selfCorrect: 'none',
};
// LINKED-STEP S1: the step replays over its Delivery -> Visit chain; a
// destination that retired the moved record type names it.
const linkedChain = (0, linked_step_fixture_js_1.linkedStepChain)(base);
const linkedSource = applied(base, linkedChain.before);
const retiredDelivery = structuredClone(linkedSource);
declaration(retiredDelivery, 'entities', 'entityId', linked_step_fixture_js_1.deliveryId).lifecycle =
    'retired';
// CROSS-RECORD-RULES S1: a guardMove replays by labels; a destination that
// retired the linked record type identifies it.
const fabrication = id('entity.custom_fabrication');
const guardSource = applied(base, [
    changeSet({
        kind: 'addRecordType',
        label: 'Fabrication',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    }, {
        kind: 'addRecordType',
        label: 'Assembly',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    }, {
        kind: 'addLink',
        entity: id('entity.custom_assembly'),
        label: 'Fabrication',
        target: fabrication,
        required: false,
    }, {
        kind: 'declareLifecycle',
        entity: fabrication,
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Done' }],
        transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
    }, {
        kind: 'declareLifecycle',
        entity: id('entity.custom_assembly'),
        initial: 'Planned',
        states: [{ label: 'Planned' }, { label: 'Started' }],
        transitions: [{ label: 'Start', from: 'Planned', to: 'Started' }],
    }),
]);
const retiredFabrication = structuredClone(guardSource);
declaration(retiredFabrication, 'entities', 'entityId', fabrication).lifecycle =
    'retired';
// X5-DOCGEN: the Raise member replays over its two types; a retired source
// is named.
const docgenBase = applied(base, [(0, docgen_fixture_js_1.docgenTypes)()]);
const retiredInspection = structuredClone(docgenBase);
declaration(retiredInspection, 'entities', 'entityId', docgen_fixture_js_1.DOCGEN.inspection).lifecycle = 'retired';
const retiredEquipment = structuredClone(extended);
declaration(retiredEquipment, 'entities', 'entityId', equipment).lifecycle =
    'retired';
const rulesBase = (0, booking_rule_fixture_js_1.bookingRuleBase)(base);
// BOOKING-SLOT-1: the members replay on a new base; a retired owner update
// permission or resource read is named by its ID.
const slotChain = (0, booking_rule_fixture_js_1.bookingRuleChain)(base);
const slotTypes = applied(base, slotChain.slice(0, 3));
/** The same role as BOOKING-SLOT-1 recorded it: booking.slot/v1, no Tasks. */
const v1Slot = (() => {
    const v3 = slotChain[4];
    const choices = { ...v3.choices };
    delete choices.taskIds;
    delete choices.bookings;
    // BOOKING-SLOT-2: the drafter now records booking.slot/v3 (Change hours);
    // a v1 role had Hold, Confirm and Cancel only.
    choices.operationIds = Object.fromEntries(Object.entries(choices.operationIds).filter(([verb]) => verb !== 'changeInterval'));
    return booking_slot_js_1.BookingSlotPatch.parse({
        ...v3,
        choices,
        slotRevision: (0, booking_slot_js_1.slotRevision)(v3.slotId, choices),
    });
})();
function slotReplay(subject, change, prefix = []) {
    const conflict = structuredClone(slotTypes);
    declaration(conflict, 'permissions', 'permissionId', subject).lifecycle =
        'retired';
    return {
        source: slotTypes,
        prefix,
        change,
        conflict,
        subject,
        code: 'RETIRED_TARGET',
    };
}
const ruleOffers = (b) => customization.customizationTargets((0, index_js_1.normalizeApplicationPackage)(b))
    .bookingRules;
const block = customization.draftResourceBlock(ruleOffers(rulesBase), booking_rule_fixture_js_1.bookingRuleDrafts.RB02);
const eligibility = customization.draftResourceEligibility(ruleOffers(rulesBase), booking_rule_fixture_js_1.bookingRuleDrafts.RE01);
function retiredRuleField(change, subject) {
    const conflict = structuredClone(rulesBase);
    declaration(conflict, 'fields', 'fieldId', subject).lifecycle = 'retired';
    return {
        source: rulesBase,
        change,
        conflict,
        subject,
        code: 'RETIRED_TARGET',
    };
}
const linkedEquipment = applied(base, [
    changeSet(record, {
        kind: 'addLink',
        entity: equipment,
        target: id('entity.party'),
        label: 'Recipient',
        recipientScope: 'tenantShared',
        required: false,
    }),
]);
const linkedPublication = applied(linkedEquipment, [template]);
// SIGN-SLOT-CUSTOMIZE S1: a tenant signature slot the two new kinds edit.
const equipmentSlot = {
    kind: 'addDocumentField',
    schemaVersion: 'northstar.document-field/v1',
    type: 'signature',
    entityId: equipment,
    fieldId: id('field.custom_equipment_signature'),
    label: 'Recipient signature',
    source: { kind: 'template', templateId: template.templateId },
    consent: {
        consentId: id('consent.custom_equipment_signature'),
        revision: 1,
        locale: 'en-CA',
        title: 'Equipment sheet consent',
        text: 'By typing my name and pressing Sign I accept the equipment sheet.',
    },
    order: 'sequential',
    signers: [
        {
            position: 1,
            roleId: id('signer.custom_equipment_recipient'),
            label: 'Recipient',
            party: {
                kind: 'contact',
                relationId: id('relation.custom_equipment_recipient'),
            },
            capacityLabel: 'Authorized representative',
        },
    ],
    completion: { kind: 'none' },
};
const signedPublication = applied(linkedPublication, [equipmentSlot]);
const cases = {
    amendSignatureConsent: {
        source: signedPublication,
        conflict: linkedPublication,
        subject: equipmentSlot.fieldId,
        code: 'RETIRED_TARGET',
        change: {
            kind: 'amendSignatureConsent',
            schemaVersion: 'northstar.signature-consent-amend/v1',
            fieldId: equipmentSlot.fieldId,
            fromRevision: 1,
            revision: 2,
            locale: 'en-CA',
            title: 'Equipment sheet consent',
            text: 'By typing my name and pressing Sign I accept the equipment sheet and its damage waiver.',
        },
    },
    retireSignatureSlot: {
        source: signedPublication,
        conflict: linkedPublication,
        subject: equipmentSlot.fieldId,
        code: 'RETIRED_TARGET',
        change: {
            kind: 'retireSignatureSlot',
            schemaVersion: 'northstar.signature-slot-retire/v1',
            fieldId: equipmentSlot.fieldId,
        },
    },
    declareCustomerLink: {
        source: linkedPublication,
        conflict: linkedEquipment,
        subject: template.templateId,
        code: 'RETIRED_TARGET',
        change: {
            kind: 'declareCustomerLink',
            schemaVersion: 'northstar.customer-link/v1',
            definitionId: id('link.custom_publication'),
            label: 'Read the issued sheet',
            entityId: equipment,
            contactRelationId: id('relation.custom_equipment_recipient'),
            maximumLifetimeHours: 8,
            purpose: {
                kind: 'view',
                templateId: template.templateId,
                revisionId: template.revisionId,
                disclosedFieldIds: [template.identityFieldId],
                includeCompanyName: true,
            },
        },
    },
    declareResourceBlock: retiredRuleField(block, booking_rule_fixture_js_1.statusId),
    declareResourceEligibility: retiredRuleField(eligibility, booking_rule_fixture_js_1.zoneId),
    addRecordTemplateBindingRevision: {
        source: collectionBase,
        conflict: changedCopies,
        subject: copies,
        code: 'INCOMPATIBLE_TYPE',
        change: customization.draftTemplateBinding([collection], {
            formId: collection.frame.formId,
            lifecycle: 'active',
            required: true,
            contextId: null,
            fields: collection.columns.map((c) => ({
                fieldId: c.fieldId,
                copyEligible: true,
            })),
        }),
    },
    addPresentationRevision: {
        source: extended,
        conflict: missingReportOperand,
        change: equipmentPresentation,
        subject: reportOperand,
        code: 'RETIRED_TARGET',
    },
    addReportRevision: {
        source: extended,
        conflict: missingReportOperand,
        change: equipmentReport,
        subject: reportOperand,
        code: 'RETIRED_TARGET',
    },
    // REPORTS-1 s2: a named measure replays like a report, by stable operand.
    addMeasureRevision: {
        source: extended,
        conflict: missingReportOperand,
        change: customization.draftMeasure(equipmentReports(extended), 'Statuses', 'trial', { kind: 'distinctCount', fieldId: reportOperand }),
        subject: reportOperand,
        code: 'RETIRED_TARGET',
    },
    addPopupActionRevision: {
        source: extended,
        conflict: base,
        change: (0, popup_revision_js_1.popupCommand)([equipmentPopup], {
            option: (0, popup_revision_js_1.popupOptionId)(equipmentPopup),
            label: 'Edit equipment name',
            inputs: [{ binding: id('field.custom_equipment_name'), source: 'entry' }],
        }),
        code: 'RETIRED_TARGET',
        subject: equipmentPopup.surface,
    },
    addDateTimeField: {
        source: extended,
        conflict: applied(extended, [appointment]),
        change: appointment,
        code: 'FIELD_COLLISION',
        subject: appointment.fieldId,
    },
    addCalendarViewRevision: retirement('fields', 'fieldId', calendarStart, customization.draftCalendarRevision(calendar, 'Location changes', {
        axis: { kind: 'iana', zone: 'America/Toronto' },
        startFieldId: calendarStart,
        factFieldIds: [],
    })),
    addBoardViewRevision: retirement('operations', 'operationId', cancel, customization.draftBoardRevision(board, 'Purchasing stages', customization.defaultBoardChoices(board))),
    addMapViewRevision: {
        source: depotBase,
        conflict: extended,
        change: customization.draftMapRevision(depotMap, {
            kind: 'addMapViewRevision',
            surface: depotMap.frame.listSurfaceId,
            label: 'Depot map',
            addressFieldId: depotAddress.fieldId,
            orderFieldId: depotMap.frame.label.fieldId,
            direction: 'asc',
        }),
        code: 'RETIRED_TARGET',
        subject: depotAddress.fieldId,
    },
    addAddressField: itemRetired(address),
    addMapPlacement: retirement('surfaces', 'surfaceId', mapSurface, changeSet(address, map)),
    addRecordType: collision(record, String(base.modules[0].moduleId), (target) => {
        target.modules[0].label = 'Equipment';
    }),
    addRatePlanVersion: collision(feePlan, feePlan.ratePlan.id, (target) => {
        target.billingPlans = [{ ...feePlan.ratePlan, serviceUnit: 'different' }];
    }),
    addField: itemRetired({ ...field, entity: item }),
    addChoice: collision(changeSet(record, {
        kind: 'addChoice',
        enumField: id('field.custom_equipment_status'),
        option: 'Loaned',
    }), newOption, (target) => appendOption(target, newOption, 'Loan terms')),
    addLink: itemRetired(changeSet(record, {
        kind: 'addLink',
        entity: equipment,
        target: item,
        label: 'Product',
    })),
    addLineTable: collision(changeSet(record, {
        kind: 'addLineTable',
        entity: equipment,
        label: 'Parts',
        fields: [{ label: 'Part', type: 'text' }],
    }), id('entity.custom_equipment_lines'), (target) => {
        target.entities.push({
            ...target.entities[0],
            entityId: id('entity.custom_equipment_lines'),
            label: 'Equipment lines',
        });
    }),
    declareLifecycle: collision(changeSet(record, {
        kind: 'declareLifecycle',
        entity: equipment,
        initial: 'Pending',
        states: [{ label: 'Pending' }, { label: 'Passed' }],
        transitions: [{ from: 'Pending', to: 'Passed', label: 'Pass' }],
    }), id('permission.custom_equipment_action_pass'), (target) => {
        target.permissions.push({
            ...target.permissions[0],
            permissionId: id('permission.custom_equipment_action_pass'),
        });
    }),
    // LINE-ROWS-1: an add-only extension replays as applied; a base that
    // gained one of its ids reports the collision by name.
    extendLifecycle: collision(changeSet(record, {
        kind: 'declareLifecycle',
        entity: equipment,
        initial: 'Pending',
        states: [{ label: 'Pending' }, { label: 'Passed' }],
        transitions: [{ from: 'Pending', to: 'Passed', label: 'Pass' }],
    }, {
        kind: 'extendLifecycle',
        entity: equipment,
        states: [{ label: 'On hold' }],
        transitions: [{ from: 'Pending', to: 'On hold', label: 'Hold' }],
    }), id('permission.custom_equipment_action_hold'), (target) => {
        target.permissions.push({
            ...target.permissions[0],
            permissionId: id('permission.custom_equipment_action_hold'),
        });
    }),
    // X30-APPROVAL-BLOCK: the approval mints one decider permission; a base
    // that gained its id reports the collision by name.
    requireApproval: collision(changeSet(record, {
        kind: 'declareLifecycle',
        entity: equipment,
        initial: 'Pending',
        states: [{ label: 'Pending' }, { label: 'Passed' }],
        transitions: [{ from: 'Pending', to: 'Passed', label: 'Pass' }],
    }, { kind: 'requireApproval', entity: equipment, action: 'Pass' }), id('permission.custom_equipment_approve_pass'), (target) => {
        target.permissions.push({
            ...target.permissions[0],
            permissionId: id('permission.custom_equipment_approve_pass'),
        });
    }),
    arrangeLayout: listRetired({
        kind: 'arrangeLayout',
        surface: itemList,
        relabel: [{ field: itemSku, label: 'Code' }],
    }),
    addLayoutRevision: retirement('surfaces', 'surfaceId', form.body.surfaceId, customization.layoutCommand(form, { action: 'create', label: 'Delivery' })),
    saveListView: listRetired({
        kind: 'saveListView',
        surface: itemList,
        label: 'Stock codes',
        columns: [id('list_column.item_list_sku')],
        sort: [],
        filters: [],
    }),
    addValidation: retirement('fields', 'fieldId', price, rule),
    addCalculatedDisplayField: retirement('fields', 'fieldId', price, calculated),
    // X12: a computed value over a retired operand replays as RETIRED_TARGET.
    addDerivedValue: derivedValueCase(),
    addMetricCard: listRetired({
        kind: 'addMetricCard',
        surface: itemList,
        label: 'Stock count',
    }),
    addDocumentField: itemRetired(itemFiles),
    addUploadCategory: itemRetired(changeSet({
        kind: 'addUploadCategory',
        schemaVersion: 'northstar.document-category/v1',
        entityId: item,
        fieldId: itemFiles.fieldId,
        categoryId: id('category.custom_item_evidence'),
        label: 'Evidence',
        contentTypes: ['image/png'],
        maxBytes: 1024,
        maxCount: 1,
        required: false,
        retentionClass: 'northstar.documents:retention.manual',
        visibility: 'internal',
        documentExpiryDate: null,
    }, {
        ...itemFiles,
        allowedCategoryIds: [id('category.custom_item_evidence')],
    })),
    addDocumentTemplateRevision: {
        source: extended,
        conflict: base,
        change: template,
        code: 'RETIRED_TARGET',
        subject: equipment,
    },
    retireDocumentTemplate: {
        source: templated,
        conflict: extended,
        change: {
            kind: 'retireDocumentTemplate',
            schemaVersion: 'northstar.document-template-retire/v1',
            templateId: template.templateId,
            previousRevisionId: template.revisionId,
        },
        code: 'RETIRED_TARGET',
        subject: template.templateId,
    },
    guardMove: {
        source: guardSource,
        conflict: retiredFabrication,
        change: {
            kind: 'guardMove',
            entity: id('entity.custom_assembly'),
            action: 'Start',
            requires: {
                kind: 'linkedIn',
                link: id('relation.custom_assembly_fabrication'),
                states: ['Done'],
            },
        },
        code: 'RETIRED_TARGET',
        subject: fabrication,
    },
    narrowPermission: retiredAction(limit),
    unNarrowPermission: {
        ...retiredAction({ ...limit, kind: 'unNarrowPermission' }),
        prefix: [limit],
    },
    // ROLE-PUBLISH-SIGNED-1: a destination that retired a selected permission.
    saveStaffRole: retirement('permissions', 'permissionId', id('permission.inventory_transaction_read'), {
        kind: 'saveStaffRole',
        role: {
            roleKey: 'count-desk',
            label: 'Count desk',
            applicationPermissions: [
                id('permission.inventory_transaction_create'),
                id('permission.inventory_transaction_read'),
            ],
        },
    }),
    // CODE-FLOW-1 (ruling 1 of batch 284): what a workflow names stops no upgrade,
    // see the test of its own below. One that is taken off has to be there.
    saveWorkflow: {
        source: afterReceiving(base),
        conflict: base,
        change: {
            kind: 'saveWorkflow',
            workflow: { workflowId: 'after-receiving', takenOff: true },
        },
        code: 'RETIRED_TARGET',
        subject: 'after-receiving',
    },
    // SANDBOXED-LOGIC-1: a destination that already holds a block of that ID.
    saveLogicBlock: collision(logicBlock, logicBlock.block.logicBlockId, (target) => {
        target.logicBlocks = [{ ...logicBlock.block, label: 'Another rate' }];
    }),
    // COMPANY-RULES-1: a destination without the action the rule stood on never
    // held the rule, so there is none to take off.
    removeCompanyRule: {
        source: ruleHosts,
        prefix: [(0, company_rule_fixture_js_1.cleaningRule)()],
        conflict: withoutReturned,
        change: company_rule_fixture_js_1.takeOffCleaningRule,
        code: 'RETIRED_TARGET',
        subject: company_rule_fixture_js_1.CLEANING_RULE,
    },
    // OPEN-ITEM-1 s3: a destination that already declares the role of the
    // type collides; the compatible replay compiles the tenant-declared role
    // in the sandbox (the in-app path).
    declareOpenItem: openItemCase('openItems', openItemFixture.NOTE),
    declareOpenItemApplication: openItemCase('openItemApplications', openItemFixture.APPLICATION),
    changeSet: itemRetired(changeSet({ ...field, entity: item }, itemFiles)),
    declareBookableResource: slotReplay(id('permission.custom_equipment_read'), slotChain[3]),
    declareBookingSlot: slotReplay(id('permission.custom_visit_update'), slotChain[4], [slotChain[3]]),
    // BOOKING-SLOT-UI: a v1 role gains its Tasks; a destination whose owner
    // page is retired names that page.
    addBookingSlotTasks: (() => {
        const conflict = structuredClone(slotTypes);
        declaration(conflict, 'surfaces', 'surfaceId', id('surface.custom_visit_detail')).lifecycle = 'retired';
        return {
            source: slotTypes,
            prefix: [slotChain[3], v1Slot],
            change: customization.draftBookingSlotTasks([v1Slot], {
                kind: 'addBookingSlotTasks',
                bookingSlotTasks: { action: 'add', slotId: v1Slot.slotId },
            }),
            conflict,
            subject: id('surface.custom_visit_detail'),
            code: 'INCOMPATIBLE_TYPE',
        };
    })(),
    // BOOKING-SLOT-UI-3: a state limit replays on a new base; a destination
    // whose owner lost its lifecycle names the owner.
    limitBookingStates: (() => {
        const source = applied(base, [...slotChain.slice(0, 3), booking_states_fixture_js_1.lifecycle]);
        const conflict = structuredClone(source);
        declaration(conflict, 'stateMachines', 'machineId', id('machine.custom_visit')).lifecycle = 'retired';
        return {
            source,
            prefix: [slotChain[3], slotChain[4]],
            change: (0, booking_states_fixture_js_1.limitTo)(applied(source, [slotChain[3], slotChain[4]]), ['Contract'])[0],
            conflict,
            subject: id('entity.custom_visit'),
            code: 'INCOMPATIBLE_TYPE',
        };
    })(),
    // X17-S4a: the resource-row calendar replays on a new base; a destination
    // whose owner lost its bookings read names that permission.
    addCalendarResourceRowsRevision: (() => {
        const roles = applied(base, (0, resource_rows_fixture_js_1.rolesChain)(base));
        const conflict = structuredClone(roles);
        const bookings = id('permission.custom_delivery_work_order_bookings');
        declaration(conflict, 'permissions', 'permissionId', bookings).lifecycle =
            'retired';
        return {
            source: roles,
            change: customization.draftResourceRowsRevision(roles, {
                kind: 'addCalendarResourceRowsRevision',
                label: 'Dispatch day',
                entity: resource_rows_fixture_js_1.DELIVERY,
            }),
            conflict,
            subject: bookings,
            code: 'INCOMPATIBLE_TYPE',
        };
    })(),
    // TIMELINE-VIEW-S1: a timeline replays on a new base; a destination whose
    // link was retired names the link.
    addTimelineViewRevision: (() => {
        const task = 'northstar.app:entity.custom_task';
        const shop = applied(base, [
            {
                kind: 'addRecordType',
                label: 'Project',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
            },
            {
                kind: 'addRecordType',
                label: 'Task',
                companyOwnership: 'entityOwned',
                fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'Start date', type: 'date' },
                    { label: 'Finish date', type: 'date' },
                ],
            },
            {
                kind: 'addLink',
                label: 'Project',
                entity: task,
                target: 'northstar.app:entity.custom_project',
            },
        ]);
        const link = id('relation.custom_task_project');
        const conflict = structuredClone(shop);
        declaration(conflict, 'relations', 'relationId', link).lifecycle =
            'retired';
        return {
            source: shop,
            change: customization.draftTimelineViewFromInput(shop, {
                kind: 'addTimelineViewRevision',
                label: 'Shop timeline',
                entity: task,
            }),
            conflict,
            subject: link,
            code: 'INCOMPATIBLE_TYPE',
        };
    })(),
    // X17-S4b1: the booking set replays on a new base; a destination whose
    // owner lost its bookings list names that read.
    declareBookingSet: (() => {
        const { viewed, crew } = (0, booking_set_fixture_js_1.setFixture)(base);
        const conflict = structuredClone(viewed);
        const usage = id('query.custom_delivery_work_order_bookings');
        declaration(conflict, 'queries', 'queryId', usage).lifecycle = 'retired';
        return {
            source: viewed,
            change: crew,
            conflict,
            subject: usage,
            code: 'RETIRED_TARGET',
        };
    })(),
    declareBookingClass: {
        ...itemRetired(booking),
        source: extended,
        conflict: applied(itemRetired(booking).conflict, [record]),
    },
    // TAX-2: tax on the open-item fixture's fee note replays by its stable
    // entity; a destination that retired the type identifies it.
    declareOpenItemPosting: {
        source: taxableFeeNotes,
        conflict: flippedFeeNotes,
        change: customization.preparePatchForRecording(patch({
            kind: 'declareOpenItemPosting',
            entity: open_item_fixture_js_1.NOTE,
            defaultRoleId: 'northstar.ledger:role.revenue',
            allowedRoleIds: ['northstar.ledger:role.revenue'],
        }), taxableFeeNotes),
        code: 'INCOMPATIBLE_TYPE',
        subject: open_item_fixture_js_1.NOTE,
    },
    // POSTING-RULES-1: the rule replays verbatim; a destination that retired
    // the record type identifies it.
    addPostingRule: {
        source: deposits,
        conflict: retiredDeposits,
        change: postingRuleFixture.forfeitMember,
        code: 'RETIRED_TARGET',
        subject: postingRuleFixture.DEPOSIT,
    },
    // POSTING-RULES-1: ending a rule replays onto a destination with the rule;
    // one without a rule in force names the type.
    endPostingRule: {
        source: postedDeposits,
        conflict: deposits,
        change: {
            kind: 'endPostingRule',
            schemaVersion: 'v6',
            entity: postingRuleFixture.DEPOSIT,
        },
        code: 'INCOMPATIBLE_TYPE',
        subject: postingRuleFixture.DEPOSIT,
    },
    // OO-2a: the carry-in replays onto posted fee notes; a destination that
    // already declares one collides on its action.
    declareOpenItemCarryIn: {
        source: postedFeeNotes,
        conflict: carriedFeeNotes,
        change: customization.preparePatchForRecording(patch({ kind: 'declareOpenItemCarryIn', entity: open_item_fixture_js_1.NOTE })),
        code: 'ID_COLLISION',
        subject: openItemFixture.CARRY_IN_NOTE,
    },
    // BILLING-BINDINGS 1a: the recorded binding replays verbatim; a
    // destination that retired the billed type identifies it.
    bindRatePlan: {
        source: unboundAgreements,
        conflict: retiredAgreements,
        change: customization.preparePatchForRecording(patch((0, billing_drafts_fixture_js_1.bindRatePlanMember)())),
        code: 'RETIRED_TARGET',
        subject: id('entity.custom_agreement'),
    },
    // PARTS-FROM-STOCK slice 1: the recorded stock IDs replay verbatim; a
    // destination that retired the record type identifies it.
    declareLineStock: {
        source: repairOrders,
        conflict: retiredRepairOrders,
        change: customization.preparePatchForRecording(patch(lineStockFixture.lineStockMember({ noun: 'parts' }))),
        code: 'RETIRED_TARGET',
        subject: id('entity.custom_repair_order'),
    },
    // BOM-1: the recorded fill ID replays verbatim; a destination that
    // retired the record being filled identifies it.
    declareLineFill: {
        source: fillHosts,
        conflict: retiredFillHosts,
        change: customization.preparePatchForRecording(patch((0, bom_fill_fixture_js_1.fillMember)())),
        code: 'RETIRED_TARGET',
        subject: id('entity.custom_sheet'),
    },
    // BOM-3a: the member replays verbatim; a retired parts list identifies it.
    declareStructure: {
        source: partsLists,
        conflict: retiredPartsLists,
        change: patch(structureFixture.structureMember()),
        code: 'RETIRED_TARGET',
        subject: structureFixture.LIST,
    },
    // BOM-5: a flow replays by its names; a destination that retired the
    // record type identifies it.
    declareItemFlow: {
        source: repairOrders,
        conflict: retiredRepairOrders,
        change: patch((0, item_flow_fixture_js_1.itemFlowMember)()),
        code: 'RETIRED_TARGET',
        subject: id('entity.custom_repair_order'),
    },
    declareJournalCostObject: {
        source: extended,
        conflict: retiredEquipment,
        change: {
            kind: 'declareJournalCostObject',
            entityId: equipment,
            scope: 'line',
            relationId: id('relation.custom_journal_equipment'),
            operationId: id('operation.bookkeeping_draft_post'),
        },
        code: 'RETIRED_TARGET',
        subject: equipment,
    },
    declareDocumentTax: {
        source: taxableFeeNotes,
        conflict: retiredFeeNotes,
        change: {
            kind: 'declareDocumentTax',
            schemaVersion: 'v6',
            entity: open_item_fixture_js_1.NOTE,
            taxPoint: true,
        },
        code: 'RETIRED_TARGET',
        subject: open_item_fixture_js_1.NOTE,
    },
    // TIME-CLOCK slice 1: the recorded block replays verbatim; a destination
    // that retired the record type identifies it.
    addTimeEntries: {
        source: repairOrders,
        conflict: retiredRepairOrders,
        prefix: [timeRules],
        change: timeBlock,
        code: 'RETIRED_TARGET',
        subject: id('entity.custom_repair_order'),
    },
    // The rules supersede only rules a member wrote; a destination carrying
    // rules of its own identifies this member's revision.
    setTimeClockRules: {
        source: base,
        conflict: foreignRules,
        change: timeRules,
        code: 'INCOMPATIBLE_TYPE',
        subject: timeRules.revision,
    },
    // WORK-LOG slice 1: the recorded block replays verbatim; a destination that
    // retired the record type identifies it.
    addWorkLog: {
        source: repairOrders,
        conflict: retiredRepairOrders,
        change: workLogBlock,
        code: 'RETIRED_TARGET',
        subject: id('entity.custom_repair_order'),
    },
    addLinkedStep: {
        source: linkedSource,
        conflict: retiredDelivery,
        change: linkedChain.step,
        code: 'RETIRED_TARGET',
        subject: linked_step_fixture_js_1.deliveryId,
    },
    declareDocumentMatch: {
        source: matchableCharges,
        conflict: retiredCharges,
        change: orderMatch,
        code: 'RETIRED_TARGET',
        subject: orderMatch.entity,
    },
    declareDocumentGeneration: {
        source: docgenBase,
        conflict: retiredInspection,
        change: customization.preparePatchForRecording(patch((0, docgen_fixture_js_1.raiseRepairOrder)())),
        code: 'RETIRED_TARGET',
        subject: docgen_fixture_js_1.DOCGEN.inspection,
    },
    // LABOUR-COST-1: a destination that retired the marked permission names it.
    declarePermissionByName: (() => {
        const read = id('permission.custom_repair_order_read');
        const conflict = structuredClone(repairOrders);
        declaration(conflict, 'permissions', 'permissionId', read).lifecycle =
            'retired';
        return {
            source: repairOrders,
            conflict,
            change: {
                kind: 'declarePermissionByName',
                permission: read,
                mark: 'byName',
            },
            code: 'RETIRED_TARGET',
            subject: read,
        };
    })(),
    // LABOUR-COST-2: a retired record type identifies it.
    declareLabourCost: {
        source: clockedRepairOrders,
        conflict: retiredClockedRepairOrders,
        change: {
            kind: 'declareLabourCost',
            entity: id('entity.custom_repair_order'),
            worker: id('entity.party'),
        },
        code: 'RETIRED_TARGET',
        subject: id('entity.custom_repair_order'),
    },
    // SERVICE-DUE-1: a retired record type identifies each.
    addMeterReading: {
        source: dueHosts,
        conflict: retiredDueJob,
        change: (0, due_changes_js_1.jobReading)(),
        code: 'RETIRED_TARGET',
        subject: due_changes_js_1.DUE.job,
    },
    declareDue: {
        source: dueReadings,
        conflict: retiredDuePlan,
        change: (0, due_changes_js_1.serviceDue)(),
        code: 'RETIRED_TARGET',
        subject: due_changes_js_1.DUE.plan,
    },
    // FREIGHT-COST-1: a retired supplier bill identifies it.
    declareStockCosts: {
        source: supplierBills,
        conflict: retiredSupplierBills,
        change: {
            kind: 'declareStockCosts',
            entity: id('entity.custom_other_bill'),
        },
        code: 'RETIRED_TARGET',
        subject: id('entity.custom_other_bill'),
    },
    // REPEAT-BILL-1: a retired record type with a price rule identifies it.
    declarePreparedBills: {
        source: billedAgreements,
        conflict: retiredRepeatBilled,
        change: {
            kind: 'declarePreparedBills',
            entity: id('entity.custom_agreements'),
            prepare: 'whenDue',
        },
        code: 'RETIRED_TARGET',
        subject: id('entity.custom_agreements'),
    },
    // LOOKUP-KEEP-1: a retired record type identifies it.
    declareStartingValue: {
        source: startTypes,
        conflict: retiredStart,
        change: starting_values_fixture_js_1.hourlyRule,
        code: 'RETIRED_TARGET',
        subject: starting_values_fixture_js_1.hourlyRule.entity,
    },
    // JOB-RIGHT-1: a retired record type identifies each.
    declareKeptWhile: {
        source: keptTypes,
        conflict: retiredKept,
        change: kept_records_fixture_js_1.KEPT.while,
        code: 'RETIRED_TARGET',
        subject: kept_records_fixture_js_1.KEPT.while.entity,
    },
    declareKeptLinks: {
        source: keptTypes,
        conflict: retiredEnding,
        change: kept_records_fixture_js_1.KEPT.links,
        code: 'RETIRED_TARGET',
        subject: kept_records_fixture_js_1.KEPT.links.entity,
    },
    // LINK-SET-LATER S3: a retired record type identifies it.
    declareLinkLater: {
        source: keptTypes,
        conflict: retiredKept,
        change: {
            kind: 'declareLinkLater',
            entity: kept_records_fixture_js_1.KEPT.while.entity,
            links: [kept_records_fixture_js_1.KEPT.while.link],
            change: 'yes',
        },
        code: 'RETIRED_TARGET',
        subject: kept_records_fixture_js_1.KEPT.while.entity,
    },
    // READ-SCOPE-1: a retired record type identifies it.
    declareRoleReads: {
        source: keptTypes,
        conflict: retiredKept,
        change: {
            kind: 'declareRoleReads',
            roleKey: 'mechanic-driver',
            entity: kept_records_fixture_js_1.KEPT.while.entity,
            hiddenFields: [id('field.custom_sections_amount')],
        },
        code: 'RETIRED_TARGET',
        subject: kept_records_fixture_js_1.KEPT.while.entity,
    },
    // SEND-MAIL-1: a retired record type identifies it.
    declareDocumentEmail: {
        source: quotes,
        conflict: retiredQuotes,
        change: (0, document_email_changes_js_1.quoteEmail)(),
        code: 'RETIRED_TARGET',
        subject: document_email_changes_js_1.EMAIL.quote,
    },
    // SHOP-PLAN-1: a destination whose link to the machine was retired names it.
    addWorkPlan: (() => {
        const { chain, revision } = (0, work_plan_shop_js_1.shopWithPlan)(base, work_plan_shop_js_1.WORKSHOP);
        const source = applied(base, chain.slice(0, -1));
        const link = id('relation.custom_job_station');
        const conflict = structuredClone(source);
        declaration(conflict, 'relations', 'relationId', link).lifecycle =
            'retired';
        return {
            source,
            change: revision,
            conflict,
            subject: link,
            code: 'INCOMPATIBLE_TYPE',
        };
    })(),
    // HISTORY-1: a retired record type identifies it.
    declareChangeHistory: {
        source: repairOrders,
        conflict: retiredRepairOrders,
        change: {
            kind: 'declareChangeHistory',
            entity: id('entity.custom_repair_order'),
            show: true,
        },
        code: 'RETIRED_TARGET',
        subject: id('entity.custom_repair_order'),
    },
    // IMPORT-FILE-1: a retired record type identifies it.
    declareFileImport: {
        source: repairOrders,
        conflict: retiredRepairOrders,
        change: {
            kind: 'declareFileImport',
            entity: id('entity.custom_repair_order'),
            take: true,
        },
        code: 'RETIRED_TARGET',
        subject: id('entity.custom_repair_order'),
    },
    // SCAN-1: a retired record type identifies it.
    declareRecordCodes: {
        source: repairOrders,
        conflict: retiredRepairOrders,
        change: {
            kind: 'declareRecordCodes',
            entity: id('entity.custom_repair_order'),
            codes: 'addAndMake',
        },
        code: 'RETIRED_TARGET',
        subject: id('entity.custom_repair_order'),
    },
    // BUY-FROM-LIST-1: a retired kind of order identifies it.
    declareBuyingOrders: {
        source: buyableOrders,
        conflict: retiredOrders,
        change: { ...buying_orders_js_1.BUYING },
        code: 'RETIRED_TARGET',
        subject: buying_orders_js_1.BUYING.entity,
    },
    // MADE-PLAN-1: likewise the one whose planned cost is kept.
    declareCostPlan: {
        source: plannable,
        conflict: retiredPlannable,
        change: { ...made_plan_js_1.KEEPING },
        code: 'RETIRED_TARGET',
        subject: made_plan_js_1.KEEPING.entity,
    },
    // MADE-PLAN-1: a retired kind of record identifies it.
    declareMadePlan: {
        source: plannable,
        conflict: retiredPlannable,
        change: { ...made_plan_js_1.PLANNING_DAYS },
        code: 'RETIRED_TARGET',
        subject: made_plan_js_1.PLANNING_DAYS.entity,
    },
    // NUMBER-OWN-1: a retired record type identifies it.
    declareNumbering: {
        source: repairOrders,
        conflict: retiredRepairOrders,
        change: {
            kind: 'declareNumbering',
            entity: id('entity.custom_repair_order'),
            label: 'Order number',
            prefix: 'R',
            start: '0101',
        },
        code: 'RETIRED_TARGET',
        subject: id('entity.custom_repair_order'),
    },
    // CLOCK-FIX-1: a destination that retired the record type names it.
    declareClockStages: {
        source: clockedRepairOrders,
        conflict: retiredClockedRepairOrders,
        change: {
            kind: 'declareClockStages',
            entity: id('entity.custom_repair_order'),
            of: id('entity.custom_repair_order'),
            states: [id('state.custom_repair_order_open')],
        },
        code: 'RETIRED_TARGET',
        subject: id('entity.custom_repair_order'),
    },
    declareDayClock: {
        source: withWorkDays,
        conflict: retiredWorkDays,
        change: {
            kind: 'declareDayClock',
            entity: id('entity.custom_work_day'),
        },
        code: 'RETIRED_TARGET',
        subject: id('entity.custom_work_day'),
    },
    declareTimeCorrections: {
        source: clockedRepairOrders,
        conflict: retiredClockedRepairOrders,
        change: {
            kind: 'declareTimeCorrections',
            entity: id('entity.custom_repair_order'),
        },
        code: 'RETIRED_TARGET',
        subject: id('entity.custom_repair_order'),
    },
    // SALES-TAX-T7A: the journal itself is a shipped record type.
    declareJournalTax: {
        source: repairOrders,
        conflict: retiredJobJournal,
        change: {
            kind: 'declareJournalTax',
            entity: id('entity.bookkeeping_draft'),
        },
        code: 'RETIRED_TARGET',
        subject: id('entity.bookkeeping_draft'),
    },
    // BUDGET-CHARTS-1: a retired record type identifies it.
    declareBudget: {
        source: budgetRows,
        conflict: retiredBudgetRows,
        change: company_budget_fixture_js_1.isBudget,
        code: 'RETIRED_TARGET',
        subject: company_budget_fixture_js_1.BUDGET,
    },
    // BOOKS-MONTH-1: a retired record type identifies it.
    declareMonthlyBooks: {
        source: base,
        conflict: retiredJournal,
        change: {
            kind: 'declareMonthlyBooks',
            part: 'repeatingJournal',
            entity: id('entity.bookkeeping_draft'),
            show: true,
        },
        code: 'RETIRED_TARGET',
        subject: id('entity.bookkeeping_draft'),
    },
    // SMALL-GAPS-271: the record type whose cost is told identifies it.
    declareOrderedCost: {
        source: assemblies,
        conflict: retiredAssemblies,
        change: ordered_cost_designs_js_1.countsForAssemblies,
        code: 'RETIRED_TARGET',
        subject: ordered_cost_designs_js_1.countsForAssemblies.entity,
    },
    // FIRST-PAGE-1: a list the destination took away cannot stand on a page.
    declareFirstPage: {
        source: repairOrders,
        conflict: withoutRepairList,
        change: {
            kind: 'declareFirstPage',
            roleKey: 'mechanic-driver',
            parts: [`list ${id('surface.custom_repair_order_list')}`],
        },
        code: 'RETIRED_TARGET',
        subject: id('surface.custom_repair_order_list'),
    },
    // SCREENS-UPGRADE-1: it names no part; a destination that already looks
    // like this is told so.
    declareCompanyLook: {
        conflict: { ...base, companyLook: { schemaVersion: 'v6', ...blueLook } },
        change: { kind: 'declareCompanyLook', ...blueLook },
        code: 'RETIRED_TARGET',
        subject: 'declareCompanyLook',
    },
    declareStepDeadline: {
        source: clockedRepairOrders,
        conflict: retiredClockedRepairOrders,
        change: {
            kind: 'declareStepDeadline',
            entity: id('entity.custom_repair_order'),
            state: id('state.custom_repair_order_open'),
            days: '2',
        },
        code: 'RETIRED_TARGET',
        subject: id('entity.custom_repair_order'),
    },
    // MONEY-ASKS-1: a retired kind of held money identifies it.
    declareHeldMoney: {
        source: withHeldMoney,
        conflict: retiredHeldMoney,
        change: {
            kind: 'declareHeldMoney',
            entity: id(`entity.${money_asks_design_js_1.HELD}`),
            partOfPrice: true,
        },
        code: 'RETIRED_TARGET',
        subject: id(`entity.${money_asks_design_js_1.HELD}`),
    },
    // CUSTOMER-TERMS-1: the destination has its fields already.
    declareDueTerms: {
        source: postedFeeNotes,
        conflict: dueFeeNotes,
        change: patch({
            kind: 'declareDueTerms',
            entity: openItemFixture.NOTE,
            ...DUE_DAYS,
        }),
        code: 'FIELD_COLLISION',
        subject: id('field.custom_account_days_to_pay'),
    },
    // RECORD-FOLLOWS-1: the retired type of the first record identifies it.
    declareFollower: {
        source: followHosts,
        conflict: retiredFollowHosts,
        change: (0, record_follows_fixture_js_1.assemblyFollower)(),
        code: 'RETIRED_TARGET',
        subject: id('entity.custom_unit'),
    },
    // SHOP-RESULT-1A: the list that holds the shops identifies it.
    declareResultMark: {
        source: repairOrders,
        conflict: retiredRepairOrders,
        change: {
            kind: 'declareResultMark',
            entity: id('entity.custom_repair_order'),
            name: 'Shop',
            sources: [id('entity.bookkeeping_draft')],
        },
        code: 'RETIRED_TARGET',
        subject: id('entity.custom_repair_order'),
    },
    // CLOCKS-1: a retired record type identifies it.
    declareClockStart: {
        source: applied(withWorkDays, [
            { kind: 'declareDayClock', entity: id('entity.custom_work_day') },
        ]),
        conflict: retiredWorkDays,
        change: {
            kind: 'declareClockStart',
            entity: id('entity.custom_work_day'),
            wordsField: id('field.custom_work_day_name'),
            jobAtEnd: 'ends',
        },
        code: 'RETIRED_TARGET',
        subject: id('entity.custom_work_day'),
    },
    // TIME-RULES-1: a retired record type identifies it.
    declareClockAsks: {
        source: applied(withWorkDays, [
            { kind: 'declareDayClock', entity: id('entity.custom_work_day') },
        ]),
        conflict: retiredWorkDays,
        change: {
            kind: 'declareClockAsks',
            entity: id('entity.custom_work_day'),
            breakAfter: '5.00',
            breakOff: '0.50',
        },
        code: 'RETIRED_TARGET',
        subject: id('entity.custom_work_day'),
    },
    // INTERCO-BILL-1: the invoice type that becomes a bill identifies it.
    declareOwnCompanyBills: {
        source: ownBillPapers,
        conflict: retiredOwnBillPapers,
        change: (0, own_company_bills_design_js_1.becomesBill)(),
        code: 'RETIRED_TARGET',
        subject: (0, own_company_bills_design_js_1.becomesBill)().invoice,
    },
    // GOING-OUT-1: a retired record type identifies it.
    declareFarDates: {
        source: repairOrders,
        conflict: retiredRepairOrders,
        change: {
            kind: 'declareFarDates',
            entity: id('entity.custom_repair_order'),
            days: '90',
        },
        code: 'RETIRED_TARGET',
        subject: id('entity.custom_repair_order'),
    },
    declareCostLines: {
        source: clockedBase,
        conflict: retiredClockedBase,
        change: made_cost_designs_js_1.COST_LINES,
        code: 'RETIRED_TARGET',
        subject: made_cost_designs_js_1.COST_LINES.entity,
    },
};
exports.changeKindCases = cases;
test('booking rules replay active and retired over label edits, a new field and a list arrangement', async () => {
    const live = applied(rulesBase, [block, eligibility]);
    const offers = ruleOffers(live);
    const retireBlock = customization.draftResourceBlock(offers, {
        kind: block.kind,
        resourceBlock: { action: 'retire', resourceEntity: equipment },
    });
    const retireEligibility = customization.draftResourceEligibility(offers, {
        kind: eligibility.kind,
        eligibility: { action: 'retire', holdOperationId: booking_rule_fixture_js_1.holdId },
    });
    const renamed = structuredClone(rulesBase);
    declaration(renamed, 'entities', 'entityId', equipment).label = 'Machine';
    declaration(renamed, 'fields', 'fieldId', booking_rule_fixture_js_1.zoneId).label = 'Service region';
    const status = declaration(renamed, 'fields', 'fieldId', booking_rule_fixture_js_1.statusId);
    status.fieldType.options.find((o) => o.optionId === booking_rule_fixture_js_1.bookingRuleDrafts.RB02.resourceBlock.values[0]).label = 'Out of service';
    declaration(renamed, 'permissions', 'permissionId', block.choices.anchors[0].resourceReadPermission).label = 'View machine';
    strict_1.default.deepEqual(customization.draftResourceBlock(ruleOffers(renamed), booking_rule_fixture_js_1.bookingRuleDrafts.RB02), block);
    strict_1.default.deepEqual(customization.draftResourceEligibility(ruleOffers(renamed), booking_rule_fixture_js_1.bookingRuleDrafts.RE01), eligibility);
    const edits = changeSet(field, {
        kind: 'arrangeLayout',
        surface: id('surface.custom_equipment_list'),
        relabel: [{ field: booking_rule_fixture_js_1.zoneId, label: 'Dispatch region' }],
    });
    for (const retired of [false, true]) {
        const chain = [
            block,
            eligibility,
            ...(retired ? [retireBlock, retireEligibility] : []),
            edits,
        ].map(patch);
        const result = await customization.compileInSandbox({
            acknowledgement,
            base: renamed,
            chain,
            tip: customization.serializeRelease(tip),
            upgradeBaseRoot: tip.compiled.releaseRoot,
            origins: chain.map((_, i) => ({
                patchId: String(i + 1),
                differentBase: true,
                ...(i === 0 && { parent: rulesBase }),
            })),
        });
        strict_1.default.ok(result.status === 'compiled', JSON.stringify(result.status === 'compiled' ? null : result));
        const last = result.steps.at(-1);
        const definition = JSON.parse(Buffer.from(last.release.normalizedDefinitionBytesBase64, 'base64').toString());
        const ops = definition.operations
            .filter((op) => op.booking)
            .map((op) => op.booking);
        // Hold, Confirm, Cancel and (BOOKING-SLOT-2) Change hours.
        strict_1.default.equal(ops.length, 4);
        strict_1.default.equal(ops.some((b) => b.resourceBlocks), !retired);
        strict_1.default.equal(ops.some((b) => b.resourceEligibility), !retired);
        if (!retired)
            strict_1.default.match(last.rendered.text, /no candidate is eligible/u);
    }
    for (const [declaration, retirement] of [
        [block, retireBlock],
        [eligibility, retireEligibility],
    ]) {
        const stale = { ...retirement, declarationRevision: id('revision.stale') };
        const duplicate = customization.applyCustomizationPatches(rulesBase, [
            declaration,
            declaration,
        ]);
        strict_1.default.ok(duplicate.status === 'refused' &&
            duplicate.code === 'CUSTOMIZE_BOOKING_RULE_CONFLICT');
        strict_1.default.equal(customization.applyCustomizationPatches(rulesBase, [declaration, stale])
            .status, 'refused');
        strict_1.default.equal(customization.applyCustomizationPatches(rulesBase, [
            declaration,
            retirement,
            declaration,
        ]).status, 'applied');
        const missing = retiredRuleField(declaration, declaration.choices.predicate.fieldId).conflict;
        strict_1.default.equal((0, upgrade_replay_js_1.replayCustomizationPatches)(missing, [declaration, retirement]).status, 'applied');
    }
    const rel = booking_rule_fixture_js_1.bookingRuleDrafts.RE02;
    strict_1.default.throws(() => customization.draftResourceEligibility(ruleOffers(rulesBase), {
        ...rel,
        eligibility: {
            ...rel.eligibility,
            condition: { ...rel.eligibility.condition, required: true },
        },
    }));
});
test('a reservable class pins endpoint authority and survives field, list and label edits, active and retired', async () => {
    const live = applied(extended, [booking]);
    const retire = customization.draftBookingClass(bookingOffers(live), {
        kind: booking.kind,
        bookingClass: { action: 'retire', classEntity: equipment },
    });
    const renamed = structuredClone(extended);
    declaration(renamed, 'entities', 'entityId', equipment).label =
        'Equipment category';
    declaration(renamed, 'permissions', 'permissionId', booking.choices.member.readPermission).label = 'View a unit';
    strict_1.default.deepEqual(customization.draftBookingClass(bookingOffers(renamed), bookingDraft), booking);
    const operations = live.operations.filter((o) => o.booking);
    strict_1.default.equal(operations.length, 9);
    for (const op of operations) {
        const membership = ['addMember', 'removeMember'].includes(op.booking.operation);
        strict_1.default.equal(op.booking.ownerEntity, membership ? equipment : booking.choices.owner.entityId);
        strict_1.default.equal(op.permission.targetId, (membership ? booking.choices.resource : booking.choices.owner)
            .writePermission);
        strict_1.default.ok(Object.values(booking.choices.operationIds).includes(op.operationId));
    }
    const edits = changeSet(field, {
        kind: 'arrangeLayout',
        surface: id('surface.custom_equipment_list'),
        relabel: [
            { field: id('field.custom_equipment_name'), label: 'Class name' },
        ],
    });
    for (const revisions of [[booking], [booking, retire]]) {
        const chain = [...revisions, edits].map(patch);
        const result = await customization.compileInSandbox({
            acknowledgement,
            base: renamed,
            chain,
            tip: customization.serializeRelease(tip),
            upgradeBaseRoot: tip.compiled.releaseRoot,
            origins: chain.map((_, i) => ({
                patchId: String(i + 1),
                differentBase: true,
                ...(i === 0 && { parent: extended }),
            })),
        });
        strict_1.default.ok(result.status === 'compiled', JSON.stringify(result.status === 'compiled' ? null : result));
        const last = result.steps.at(-1);
        const compiled = JSON.parse(Buffer.from(last.release.normalizedDefinitionBytesBase64, 'base64').toString());
        strict_1.default.equal(compiled.operations.filter((op) => op.booking).length, revisions.length === 1 ? 9 : 0);
        if (revisions.length === 1)
            strict_1.default.match(last.rendered.text, /Equipment category.*Item.*Party/iu);
    }
    const changed = structuredClone(extended);
    declaration(changed, 'permissions', 'permissionId', booking.choices.resource.writePermission).action = 'read';
    strict_1.default.equal((0, upgrade_replay_js_1.replayCustomizationPatches)(changed, [booking]).status, 'replayConflict');
    strict_1.default.equal((0, upgrade_replay_js_1.replayCustomizationPatches)(changed, [booking, retire]).status, 'applied');
    strict_1.default.equal(customization.applyCustomizationPatches(extended, [
        { ...booking, choices: { ...booking.choices, holdSeconds: 1 } },
    ]).status, 'refused');
    strict_1.default.equal(customization.applyCustomizationPatches(extended, [
        booking,
        { ...retire, declarationRevision: id('revision.stale') },
    ]).status, 'refused');
});
test('active and retired reports allow further fields and list layout edits on their source', async () => {
    const retire = customization.draftReport(equipmentReports(applied(extended, [equipmentReport])), equipmentReport.label, undefined, equipmentReport.reportId, 'retired');
    for (const reports of [[equipmentReport], [equipmentReport, retire]]) {
        const result = await customization.compileInSandbox({
            acknowledgement,
            base: extended,
            chain: [
                ...reports,
                field,
                {
                    kind: 'arrangeLayout',
                    surface: id('surface.custom_equipment_list'),
                    relabel: [{ field: reportOperand, label: 'Condition' }],
                },
            ].map(patch),
            tip: customization.serializeRelease(tip),
        });
        strict_1.default.ok(result.status === 'compiled', JSON.stringify(result.status === 'compiled' ? null : result));
    }
});
test('an active or retired template never blocks editing its record type', async () => {
    const retire = {
        kind: 'retireDocumentTemplate',
        schemaVersion: 'northstar.document-template-retire/v1',
        templateId: template.templateId,
        previousRevisionId: template.revisionId,
    };
    const arrange = {
        kind: 'arrangeLayout',
        surface: id('surface.custom_equipment_list'),
        relabel: [{ field: id('field.custom_equipment_name'), label: 'Tool' }],
    };
    for (const state of [[template], [template, retire]])
        for (const edit of [field, arrange]) {
            const result = await customization.compileInSandbox({
                acknowledgement,
                base: extended,
                chain: [...state, edit].map(patch),
                tip: customization.serializeRelease(tip),
            });
            strict_1.default.equal(result.status, 'compiled', `${state.length === 1 ? 'active' : 'retired'} template, ${edit.kind}: ${JSON.stringify(result)}`.slice(0, 2000));
        }
});
test('record template bindings reproduce their authoring root and survive independent edits in both states', async () => {
    const active = cases.addRecordTemplateBindingRevision.change;
    const retired = customization.draftTemplateBinding([{ ...collection, previous: active }], {
        formId: collection.frame.formId,
        contextId: null,
        required: true,
        lifecycle: 'retired',
        fields: active.body.columns.map(({ fieldId, copyEligible }) => ({
            fieldId,
            copyEligible,
        })),
    });
    const arrange = {
        kind: 'arrangeLayout',
        surface: id('surface.custom_equipment_list'),
        relabel: [{ field: id('field.custom_equipment_name'), label: 'Tool' }],
    };
    const rebased = structuredClone(collectionBase);
    declaration(rebased, 'fields', 'fieldId', copies).label = 'Number of copies';
    for (const state of [[active], [active, retired]]) {
        const chain = [...state, field, arrange].map(patch);
        const build = (base, upgrade) => customization.compileInSandbox({
            acknowledgement,
            base,
            chain,
            tip: customization.serializeRelease(tip),
            ...(upgrade && {
                upgradeBaseRoot: tip.compiled.releaseRoot,
                origins: chain.map((_, i) => ({
                    patchId: String(i + 1),
                    differentBase: base !== collectionBase,
                    ...(i === 0 && { parent: collectionBase }),
                })),
            }),
        });
        const authored = await build(collectionBase, false), reproduced = await customization.compileInSandbox({
            acknowledgement,
            base: structuredClone(collectionBase),
            chain: chain.map((m) => patch(JSON.parse(JSON.stringify(m)))),
            tip: customization.serializeRelease(tip),
        });
        strict_1.default.ok(authored.status === 'compiled' && reproduced.status === 'compiled', JSON.stringify([
            authored.status === 'compiled' ? null : authored,
            reproduced.status === 'compiled' ? null : reproduced,
        ]).slice(0, 2500));
        if (state.length === 1) {
            const proposal = await customization.draftPatchFromRequest({
                modelId: 'template-builder-parity',
                next: async ({ tools }) => (0, drafting_kind_choice_js_1.choosesKinds)({ tools })
                    ? (0, drafting_kind_choice_js_1.kindChoice)([{ kind: active.kind }])
                    : {
                        text: '',
                        toolCalls: [
                            {
                                id: 'binding',
                                name: tools[0].name,
                                input: {
                                    kind: active.kind,
                                    templateBinding: {
                                        formId: active.body.formId,
                                        contextId: null,
                                        required: true,
                                        lifecycle: 'active',
                                        fields: active.body.columns.map(({ fieldId, copyEligible }) => ({
                                            fieldId,
                                            copyEligible,
                                        })),
                                    },
                                },
                            },
                        ],
                    },
            }, 'Use reviewed templates for the steps in this collection.', customization.customizationTargets((0, index_js_1.normalizeApplicationPackage)(collectionBase)));
            strict_1.default.ok(proposal.status === 'parsed');
            const english = await customization.compileInSandbox({
                acknowledgement,
                base: collectionBase,
                chain: [proposal.patch],
                tip: customization.serializeRelease(tip),
            });
            strict_1.default.ok(english.status === 'compiled');
            strict_1.default.equal(english.steps[0].rendered.text, authored.steps[0].rendered.text);
        }
        strict_1.default.equal(authored.steps.at(-1).release.releaseRoot, reproduced.steps.at(-1).release.releaseRoot);
        const moved = await build(rebased, true);
        strict_1.default.ok(moved.status === 'compiled', JSON.stringify(moved.status === 'compiled' ? null : moved));
    }
});
test('rule 10: a new choice on a bound choice column compiles with the binding active and retired', async () => {
    const resultsBase = applied(extended, [
        {
            kind: 'addLineTable',
            entity: equipment,
            label: 'Results',
            fields: [
                { label: 'Caption', type: 'text' },
                { label: 'Result', type: 'choice', options: ['Pass', 'Fail', 'N/A'] },
            ],
        },
    ]);
    const offer = customization
        .customizationTargets((0, index_js_1.normalizeApplicationPackage)(resultsBase))
        .templateBindings.find((o) => o.frame.entityId === equipment);
    const result = offer.columns.find((c) => c.label === 'Result').fieldId;
    const choices = (lifecycle) => ({
        formId: offer.frame.formId,
        lifecycle,
        required: true,
        contextId: null,
        fields: offer.columns.map((c) => ({
            fieldId: c.fieldId,
            copyEligible: true,
        })),
    });
    const active = customization.draftTemplateBinding([offer], choices('active'));
    const retired = customization.draftTemplateBinding([{ ...offer, previous: active }], choices('retired'));
    const addChoice = {
        kind: 'addChoice',
        enumField: result,
        option: 'Deferred',
    };
    for (const state of [[active], [active, retired]]) {
        const compiled = await customization.compileInSandbox({
            acknowledgement,
            base: resultsBase,
            chain: [...state, addChoice].map(patch),
            tip: customization.serializeRelease(tip),
        });
        strict_1.default.ok(compiled.status === 'compiled', `${state.length === 1 ? 'active' : 'retired'}: ${JSON.stringify(compiled.status === 'compiled' ? null : compiled).slice(0, 1500)}`);
    }
    // The binding still matches its offer after the choice: nothing to re-review.
    const after = customization
        .customizationTargets((0, index_js_1.normalizeApplicationPackage)(applied(resultsBase, [active, addChoice])))
        .templateBindings.find((o) => o.frame.entityId === equipment);
    strict_1.default.deepEqual(after.columns.map((c) => c.contract), offer.columns.map((c) => c.contract));
});
test('a record template binding compiles beside a validation rule in either order, and after it retires', async () => {
    const isolateTemplateReader = (source) => (0, without_stated_total_js_1.withoutCommerceReaders)((0, without_document_posting_js_1.withoutDocumentPosting)(source));
    const templateTip = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, line_totals_fixture_js_1.rentalApplication)(isolateTemplateReader(base), [])).application;
    const templateBase = isolateTemplateReader(collectionBase);
    const active = cases.addRecordTemplateBindingRevision.change;
    const retired = customization.draftTemplateBinding([{ ...collection, previous: active }], {
        formId: collection.frame.formId,
        contextId: null,
        required: true,
        lifecycle: 'retired',
        fields: active.body.columns.map(({ fieldId, copyEligible }) => ({
            fieldId,
            copyEligible,
        })),
    });
    // The template operation reader (7) claims the validation readers below it.
    for (const [label, chain] of [
        ['[rule, binding]', [rule, active]],
        ['[binding, rule]', [active, rule]],
        ['[binding, retired binding, rule]', [active, retired, rule]],
    ]) {
        const result = await customization.compileInSandbox({
            acknowledgement,
            base: templateBase,
            chain: chain.map(patch),
            tip: customization.serializeRelease(templateTip),
        });
        strict_1.default.ok(result.status === 'compiled', `${label}: ${JSON.stringify(result.status === 'compiled' ? null : result).slice(0, 1500)}`);
        const manifest = result.steps.at(-1).release.releaseManifest;
        const operation = manifest.projections.find((p) => p.familyId.endsWith('operation-catalog'));
        // The highest operation reader present wins: the composed base carries
        // Books' document-posting block (DOCUMENT-POSTING), above templates, and
        // (X30, X17) the purchase order's declared amendment writer above both.
        strict_1.default.ok(document_posting_js_1.DOCUMENT_POSTING_OPERATION_READER < move_approval_js_1.STAGED_CHANGE_WRITER_OPERATION_READER);
        strict_1.default.equal(operation.requiredRuntimeCapability.minimumVersion, move_approval_js_1.STAGED_CHANGE_WRITER_OPERATION_READER, label);
    }
});
test('the Customize tool admits the parsed vocabulary and declares template selections from their schema', () => {
    const schema = customization.draftingToolInputSchema();
    strict_1.default.deepEqual(schema.properties.kind.enum.filter((k) => k !== 'unsupported').sort(), customization.CUSTOMIZATION_PATCH_KINDS.filter((k) => !(k in ai_draft_kinds_js_1.DRAFTER_EXCEPTIONS)).sort());
    strict_1.default.deepEqual([...schema.properties.patches.items.properties.kind.enum].sort(), customization.CUSTOMIZATION_CHANGE_MEMBER_KINDS.filter((k) => !(k in ai_draft_kinds_js_1.DRAFTER_EXCEPTIONS)).sort());
    strict_1.default.deepEqual(schema.properties.templateBinding.properties, record_template_binding_js_1.TemplateBindingChoicesSchema.toJSONSchema().properties);
});
test('upgrade replay admission and its named cases cover the independently parsed vocabulary', () => {
    const admitted = [...customization.UPGRADE_PATCH_KINDS].sort();
    strict_1.default.deepEqual(admitted, [...customization.CUSTOMIZATION_PATCH_KINDS].sort());
    const [single, changeSet] = customization.CustomizationPatchSchema.options;
    strict_1.default.deepEqual([
        ...single.options.map(customization.customizationMemberKind),
        changeSet.shape.kind.value,
    ].sort(), admitted);
    strict_1.default.deepEqual(Object.keys(cases).sort(), admitted);
    strict_1.default.deepEqual(customization.unadmittedMembers({
        kind: 'changeSet',
        patches: [{ kind: 'addField' }, { kind: 'futureKind' }],
    }), [{ kind: 'futureKind', memberIndex: 1 }]);
});
test('upgrade diagnostic codes and meanings match v1', () => {
    strict_1.default.deepEqual(customization.UPGRADE_CODES_V1, {
        RETIRED_TARGET: 'A referenced subject is absent on the destination.',
        MOVED_MEMBER: 'A member or anchor has a different placement.',
        INCOMPATIBLE_TYPE: 'A bound subject has a different contract.',
        INCOMPATIBLE_SCOPE: 'A subject has a different scope.',
        FIELD_COLLISION: 'A first-party field occupies the proposed tenant field ID or name.',
        ID_COLLISION: 'A first-party declaration occupies the proposed tenant ID or name.',
        MISSING_BODY: 'A bound artifact body is missing.',
        REMOVED_ACTION: 'A workflow action is absent.',
        CHANGED_ACTION_SIGNATURE: 'A bound workflow action has a different contract.',
        REQUIRED_INPUT_CONCEALED: 'A tenant layout conceals a required input.',
        UNSATISFIABLE_RULE: 'A destination constraint defeats a tenant validation witness.',
        WORKFLOW_FIXTURE_FAILED: 'A workflow fixture fails verification under the destination SDK.',
        KIND_NOT_ADMITTED: 'A patch kind has no replay admission.',
        CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE: 'The recorded source lineage cannot be reproduced.',
        WHOLE_PACKAGE_FAILURE: 'The package cannot be replayed or the refusal is unclassified.',
    });
});
const replays = Object.entries(cases);
const originsOf = (chain, source) => chain.map((_, index) => ({
    patchId: String(index + 1),
    differentBase: true,
    ...(index === 0 && { parent: source }),
}));
const chainOf = (example) => [...(example.prefix ?? []), example.change].map(patch);
const compiles = new Map();
/** A replay on its compatible base. Each compiles in a process of its own, so
 * the next two are started while this one is waited for: one after another they
 * took 13 of the job's 25 minutes and left three of its four processors idle. */
function compatibleReplay(at) {
    for (const [kind, example] of replays.slice(at, at + 3)) {
        if (compiles.has(kind))
            continue;
        const source = example.source ?? base;
        const chain = chainOf(example);
        const compatible = structuredClone(source);
        declaration(compatible, 'fields', 'fieldId', itemSku).label =
            'Stock identifier';
        if (kind === 'addReportRevision' || kind === 'addMeasureRevision')
            declaration(compatible, 'fields', 'fieldId', reportOperand).label =
                'Equipment condition';
        const started = customization.compileInSandbox({
            acknowledgement,
            base: compatible,
            chain,
            origins: originsOf(chain, source),
            tip: customization.serializeRelease(tip),
            upgradeBaseRoot: tip.compiled.releaseRoot,
        });
        // Its own test awaits it and says what went wrong.
        started.catch(() => undefined);
        compiles.set(kind, started);
    }
    return compiles.get(replays[at][0]);
}
for (const [at, [kind, example]] of replays.entries()) {
    test(`upgrade replay of ${kind} accepts a compatible base and identifies a conflicting base`, async () => {
        const compiling = compatibleReplay(at);
        const chain = chainOf(example);
        const origins = originsOf(chain, example.source ?? base);
        const conflict = customization.compileCustomizationCandidate({
            acknowledgement,
            base: example.conflict,
            chain,
            parent: tip,
            origins,
            upgradeReplay: true,
        });
        strict_1.default.equal(conflict.status, 'replayConflict');
        strict_1.default.ok(conflict.findings.some((f) => (kind === 'changeSet' || f.patchKind === kind) &&
            f.subject === example.subject &&
            f.code === example.code &&
            f.patchId === origins.at(-1).patchId), JSON.stringify(conflict));
        const result = await compiling;
        strict_1.default.ok(result.status === 'compiled', JSON.stringify(result.status === 'compiled' ? null : result));
    });
}
// BOM-1 review 7: a destination that retired the record type the fill's
// link names (the Pattern) identifies it as a retired target too.
test('upgrade replay of a line fill identifies a destination that retired its source type', () => {
    const retiredSource = structuredClone(fillHosts);
    declaration(retiredSource, 'entities', 'entityId', id('entity.custom_pattern')).lifecycle = 'retired';
    const conflict = inspectReplay(retiredSource, [customization.preparePatchForRecording(patch((0, bom_fill_fixture_js_1.fillMember)()))], fillHosts);
    strict_1.default.equal(conflict.status, 'replayConflict');
    strict_1.default.ok(conflict.findings.some((f) => f.patchKind === 'declareLineFill' &&
        f.code === 'RETIRED_TARGET' &&
        f.subject === id('entity.custom_pattern')), JSON.stringify(conflict));
});
// BILLING-BINDINGS-1B2 fix round 1 (review nit, design §5.1): a possession
// binding replays over its tracked slot. The slot member has no retire
// action, so a retired slot is an absent one: the destination lacks the
// slot's bookings read, named RETIRED_TARGET. A slot the destination holds
// as scheduled is a changed contract (INCOMPATIBLE_TYPE on the billed type).
test('upgrade replay of a possession binding identifies a destination without its tracked slot', async () => {
    const possession = { maxBackdateDays: 2 };
    const slotted = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ unbound: true, possession })
        .authored;
    const withoutSlot = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ unbound: true }).authored;
    strict_1.default.ok(!withoutSlot.operations.some((op) => op.booking?.slotId === billing_drafts_fixture_js_1.POSSESSION_SLOT));
    const change = customization.preparePatchForRecording(patch((0, billing_drafts_fixture_js_1.bindRatePlanMember)({ possession })));
    const conflict = inspectReplay(withoutSlot, [change], slotted);
    strict_1.default.equal(conflict.status, 'replayConflict');
    strict_1.default.ok(conflict.findings.some((f) => f.patchKind === 'bindRatePlan' &&
        f.code === 'RETIRED_TARGET' &&
        f.subject === id('query.custom_agreement_bookings')), JSON.stringify(conflict));
    const scheduled = inspectReplay((0, billing_drafts_fixture_js_1.billingDraftsAuthored)({
        unbound: true,
        possession: { fulfilment: 'scheduled' },
    }).authored, [change], slotted);
    strict_1.default.ok(scheduled.status === 'replayConflict' &&
        scheduled.findings.some((f) => f.patchKind === 'bindRatePlan' &&
            f.code === 'INCOMPATIBLE_TYPE' &&
            f.subject === id('entity.custom_agreement')), JSON.stringify(scheduled));
    const chain = [change].map(patch);
    const result = await customization.compileInSandbox({
        acknowledgement,
        base: slotted,
        chain,
        origins: [{ patchId: '1', differentBase: true, parent: slotted }],
        tip: customization.serializeRelease(tip),
        upgradeBaseRoot: tip.compiled.releaseRoot,
    });
    strict_1.default.ok(result.status === 'compiled', JSON.stringify(result.status === 'compiled' ? null : result));
});
function inspectReplay(target, changes, source = base) {
    const chain = changes.map(patch);
    return customization.compileCustomizationCandidate({
        acknowledgement,
        base: target,
        chain,
        parent: tip,
        upgradeReplay: true,
        origins: chain.map((_, i) => ({
            patchId: String(i + 1),
            differentBase: true,
            ...(i === 0 && { parent: source }),
        })),
    });
}
const salesPage = targets.layouts.find((l) => l.body.surfaceId === id('surface.sales_order_detail') &&
    l.body.mode === 'detail');
const city = id('field.sales_order_ship_to_city');
const cityEdit = customization.layoutCommand(salesPage, {
    action: 'move',
    member: city,
    destination: salesPage.body.sections[0].id,
});
function salesDefinition(change) {
    const target = structuredClone(base);
    const surfaces = target.surfaces;
    const composition = surfaces.find((s) => s.surfaceId === salesPage.body.surfaceId).composition;
    if (change === 'retyped') {
        const fields = target.fields;
        fields.find((f) => f.fieldId === city).fieldType.maxLength = 42;
    }
    else {
        const group = composition.presentation.blocks[0];
        group.columns = group.columns.filter((c) => c !== id('column.ship_to_city'));
        if (change === 'retired')
            composition.fields = composition.fields.filter((c) => c.field !== city);
    }
    return target;
}
for (const [variant, code] of [
    ['moved', 'MOVED_MEMBER'],
    ['retired', 'RETIRED_TARGET'],
    ['retyped', 'INCOMPATIBLE_TYPE'],
]) {
    test(`structural layout replay identifies a ${variant} binding on the destination`, () => {
        const result = inspectReplay(salesDefinition(variant), [cityEdit]);
        strict_1.default.equal(result.status, 'replayConflict');
        strict_1.default.deepEqual(result.findings.map((f) => [f.subject, f.code, f.editIndex]), [[city, code, 0]]);
        strict_1.default.notDeepEqual(result.findings[0].expected, result.findings[0].observed);
    });
}
test('one replay reports independent changes and points blocked changes at their originating edits', () => {
    const collision = {
        ...field,
        entity: id('entity.item'),
        field: { label: 'Shelf code', type: 'text' },
    };
    const target = applied(salesDefinition('moved'), [collision]);
    const sourceAfter = applied(base, [cityEdit]);
    const layout = customization
        .customizationTargets((0, index_js_1.normalizeApplicationPackage)(sourceAfter))
        .layouts.find((l) => l.body.surfaceId === salesPage.body.surfaceId &&
        l.body.mode === 'detail');
    const successor = customization.layoutCommand(layout, {
        action: 'rename',
        member: city,
        label: 'Destination city',
    });
    const result = inspectReplay(target, [cityEdit, collision, successor]);
    strict_1.default.equal(result.status, 'replayConflict');
    strict_1.default.deepEqual(result.findings.map((f) => [f.patchId, f.code]), [
        ['1', 'MOVED_MEMBER'],
        ['2', 'FIELD_COLLISION'],
    ]);
    strict_1.default.deepEqual(result.blocked.map((b) => [b.patchId, b.blockedBy.patchId]), [['3', '1']]);
});
test('a changeSet member depending on a failed creation is blocked while unrelated members are checked', () => {
    const collision = {
        ...field,
        entity: id('entity.item'),
        field: { label: 'Shelf code', type: 'text' },
    };
    const target = applied(base, [collision]);
    // A base module has taken the tenant type's proposed name.
    target.modules[0].label = 'Equipment';
    const result = inspectReplay(target, [
        { kind: 'changeSet', patches: [record, field, collision] },
    ]);
    strict_1.default.equal(result.status, 'replayConflict');
    strict_1.default.deepEqual(result.findings.map((f) => f.memberIndex), [0, 2]);
    strict_1.default.deepEqual(result.blocked.map((b) => [b.memberIndex, b.blockedBy.memberIndex]), [[1, 0]]);
});
test('a failed validation witness identifies the tenant rule and the conflicting base constraint', () => {
    const stricter = structuredClone(rule);
    stricter.rule.ruleId = id('rule.custom_platform_price_floor');
    stricter.rule.predicate.right.scalar.value = '20';
    const target = applied(base, [stricter]);
    const result = inspectReplay(target, [rule]);
    strict_1.default.equal(result.status, 'replayConflict');
    const finding = result.findings[0];
    strict_1.default.equal(finding.code, 'UNSATISFIABLE_RULE');
    strict_1.default.equal(finding.subject, rule.rule.ruleId);
    strict_1.default.deepEqual(finding.observed.constraints, [stricter.rule.ruleId]);
});
test('an unrelated layout edit is still checked when its sibling refers to a failed field creation', () => {
    const added = {
        ...field,
        entity: id('entity.sales_order'),
        field: { type: 'text', label: 'Loading bay' },
    };
    const source = applied(base, [added]);
    const target = applied(salesDefinition('moved'), [added]);
    const page = customization
        .customizationTargets((0, index_js_1.normalizeApplicationPackage)(source))
        .layouts.find((l) => l.body.surfaceId === salesPage.body.surfaceId &&
        l.body.mode === 'detail');
    const edits = [id('field.custom_sales_order_loading_bay'), city].map((member) => {
        const parent = page.body.sections.find((s) => s.fields.some((f) => f.id === member));
        return {
            kind: 'rename',
            schemaVersion: 'v6',
            id: member,
            parent: parent.id,
            label: { schemaVersion: 'v6', text: 'Destination' },
        };
    });
    const result = inspectReplay(target, [
        added,
        customization.draftLayoutRevision(page, edits),
    ]);
    strict_1.default.equal(result.status, 'replayConflict');
    strict_1.default.deepEqual(result.findings.map((f) => [f.patchId, f.editIndex, f.code]), [
        ['1', 0, 'FIELD_COLLISION'],
        ['2', 1, 'MOVED_MEMBER'],
    ]);
    strict_1.default.deepEqual(result.blocked.map((b) => [b.patchId, b.editIndex, b.blockedBy.patchId]), [['2', 0, '1']]);
});
function replayApplied(target, change) {
    const result = (0, upgrade_replay_js_1.replayCustomizationPatches)(target, [patch(change)], [{ parent: base, differentBase: true, patchId: 'saved' }]);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result.status === 'applied' ? null : result));
    return result.authored;
}
function replayedLayout(target, revision) {
    const result = replayApplied(target, revision);
    const surface = declaration(result, 'surfaces', 'surfaceId', revision.surface);
    return surface.layouts.find((l) => l.body.mode === revision.mode);
}
function salesColumns(target) {
    const page = declaration(target, 'surfaces', 'surfaceId', salesPage.body.surfaceId);
    return page.composition
        .fields;
}
function rename(target, member) {
    return customization.layoutCommand(target, {
        action: 'rename',
        member,
        label: 'Office label',
    });
}
test('an appended choice preserves a list column and a form override', () => {
    const target = structuredClone(base);
    appendOption(target, id('option.sales_order_payment_terms_net_90'), 'Net 90');
    const edited = replayApplied(target, {
        kind: 'arrangeLayout',
        surface: id('surface.sales_order_list'),
        order: [terms],
        relabel: [{ field: terms, label: 'Due terms' }],
    });
    const list = declaration(edited, 'surfaces', 'surfaceId', id('surface.sales_order_list')).list;
    strict_1.default.equal(list.columns.find((c) => c.field === terms)?.label, 'Due terms');
    const layout = replayedLayout(target, rename(form, terms));
    strict_1.default.equal(layout.body.sections.flatMap((s) => s.fields).find((f) => f.id === terms)
        .label.text, 'Office label');
});
test('a document header label preserves the tenant override on a different base', () => {
    const target = structuredClone(base);
    const customer = id('field.sales_order_customer_party_id');
    for (const surface of target.surfaces) {
        const editor = surface.documentEditor;
        if (editor?.headerFormSurfaceId === form.body.surfaceId)
            editor.headerFields.find((f) => f.fieldId === customer).label = 'Client';
    }
    const layout = replayedLayout(target, rename(form, customer));
    strict_1.default.equal(layout.body.sections.flatMap((s) => s.fields).find((f) => f.id === customer)
        ?.label.text, 'Office label');
});
function shiftedDetailsFold() {
    const target = applied(base, [
        {
            ...field,
            entity: id('entity.sales_order'),
            field: { label: 'Dock code', type: 'text' },
        },
    ]);
    const added = id('field.custom_sales_order_dock_code');
    salesColumns(target).find((c) => c.field === added).orderKey = 1;
    return { target, added };
}
test('an early optional detail field changes the eighth field tier and goes last when it has no predecessor', () => {
    const { target, added } = shiftedDetailsFold();
    const eighth = salesPage.body.sections[0].fields[7];
    strict_1.default.equal(eighth.tier, 'always');
    const layout = replayedLayout(target, rename(salesPage, eighth.id));
    const fields = layout.body.sections[0].fields;
    strict_1.default.equal(fields.find((f) => f.id === eighth.id).tier, 'progressive');
    strict_1.default.equal(fields.find((f) => f.id === eighth.id).label.text, 'Office label');
    strict_1.default.equal(fields.at(-1).id, added);
    strict_1.default.equal(layout.placementRuleVersion, 1);
});
test('a move across a shifted Details fold names the affected tenant edit', () => {
    const { target } = shiftedDetailsFold();
    const fields = salesPage.body.sections[0].fields;
    for (const [member, action] of [
        [fields[7].id, 'up'],
        [fields[6].id, 'down'],
    ]) {
        const move = customization.layoutCommand(salesPage, { action, member });
        replayApplied(base, move);
        const result = inspectReplay(target, [move]);
        strict_1.default.equal(result.status, 'replayConflict');
        strict_1.default.deepEqual(result.findings.map((f) => [f.patchId, f.editIndex, f.subject, f.code]), [['1', 0, member, 'MOVED_MEMBER']]);
    }
});
function customerLookupFixture() {
    const target = structuredClone(base);
    const customer = id('field.sales_order_customer_party_id');
    const editor = target.surfaces
        .map((s) => s.documentEditor)
        .find((e) => e?.headerFormSurfaceId === form.body.surfaceId);
    const reference = editor.headerFields.find((f) => f.fieldId === customer)
        .reference;
    return { target, customer, reference };
}
test('a changed document lookup query conflicts with the tenant field override', () => {
    const { target, customer, reference } = customerLookupFixture();
    reference.queryId = id('query.item_list');
    const result = inspectReplay(target, [rename(form, customer)]);
    strict_1.default.equal(result.status, 'replayConflict');
    strict_1.default.deepEqual(result.findings.map((f) => [f.subject, f.code]), [[customer, 'INCOMPATIBLE_TYPE']]);
});
test('a future binding named label outside the display paths still conflicts', () => {
    const { target, customer, reference } = customerLookupFixture();
    reference.label = id('field.item_sku');
    const result = (0, upgrade_replay_js_1.replayCustomizationPatches)(target, [patch(rename(form, customer))], [{ parent: base, differentBase: true, patchId: 'saved' }]);
    strict_1.default.equal(result.status, 'replayConflict');
    strict_1.default.deepEqual(result.findings.map((f) => [f.subject, f.code]), [[customer, 'INCOMPATIBLE_TYPE']]);
});
test('moving a section does not bind its untouched children', () => {
    const shipping = salesPage.body.sections.find((s) => s.fields.some((f) => f.id === city));
    const layout = replayedLayout(salesDefinition('retired'), customization.layoutCommand(salesPage, {
        action: 'up',
        member: shipping.id,
    }));
    strict_1.default.ok(!layout.body.sections.flatMap((s) => s.fields).some((f) => f.id === city));
    strict_1.default.equal(layout.body.order.indexOf(shipping.id), salesPage.body.order.indexOf(shipping.id) - 1);
});
test('a renamed member may cross an untouched sibling on its base', () => {
    const target = structuredClone(base);
    const region = id('field.sales_order_ship_to_region');
    const fields = salesColumns(target);
    const a = fields.find((c) => c.field === city);
    const b = fields.find((c) => c.field === region);
    [a.orderKey, b.orderKey] = [b.orderKey, a.orderKey];
    const layout = replayedLayout(target, rename(salesPage, region));
    const group = layout.body.sections.find((s) => s.fields.some((f) => f.id === region)).fields;
    strict_1.default.ok(group.findIndex((f) => f.id === region) <
        group.findIndex((f) => f.id === city));
    strict_1.default.equal(group.find((f) => f.id === region).label.text, 'Office label');
});
test('a change of scope reports the expected and observed classification', () => {
    const target = structuredClone(base);
    declaration(target, 'fields', 'fieldId', price).classification =
        'confidential';
    const result = inspectReplay(target, [rule]);
    strict_1.default.equal(result.status, 'replayConflict');
    strict_1.default.deepEqual(result.findings.map((f) => [f.code, f.subject, f.expected, f.observed]), [['INCOMPATIBLE_SCOPE', price, 'internal', 'confidential']]);
});
test('a valid historical edit must reproduce on its recorded parent', () => {
    const revision = rename(form, terms);
    revision.resultLayoutDigest = '0'.repeat(64);
    const result = inspectReplay(base, [revision]);
    strict_1.default.equal(result.status, 'replayConflict');
    strict_1.default.deepEqual(result.findings.map((f) => [f.patchId, f.code]), [['1', 'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE']]);
    strict_1.default.match(String(result.findings[0].observed), /digest/u);
});
test('an ordinary draft needs the authoring parent of each different-base layout', () => {
    const result = customization.applyCustomizationPatches(base, [rename(form, terms)], [{ patchId: 'saved', differentBase: true }]);
    strict_1.default.equal(result.status, 'refused');
    strict_1.default.match(result.message, /authoring parent is missing/u);
});
test('report subjects are sorted inside each edit before moving to the next patch', () => {
    const target = structuredClone(base);
    const sku = id('field.item_sku'), name = id('field.item_name');
    for (const subject of [sku, name])
        declaration(target, 'fields', 'fieldId', subject).lifecycle = 'retired';
    const result = inspectReplay(target, [
        {
            kind: 'arrangeLayout',
            surface: itemList,
            relabel: [
                { field: sku, label: 'Code' },
                { field: name, label: 'Title' },
            ],
        },
        {
            kind: 'arrangeLayout',
            surface: itemList,
            relabel: [{ field: name, label: 'Stock' }],
        },
    ]);
    strict_1.default.equal(result.status, 'replayConflict');
    strict_1.default.deepEqual(result.findings.map((f) => [f.patchIndex, f.editIndex, f.subject]), [
        [0, 0, name],
        [0, 0, sku],
        [1, 0, name],
    ]);
});
test('the final formula check identifies retired and retyped operands of rules and calculations', () => {
    const original = (0, index_js_1.normalizeApplicationPackage)(base);
    for (const change of [rule, calculated]) {
        const source = (0, index_js_1.normalizeApplicationPackage)(applied(base, [change]));
        for (const retired of [true, false]) {
            const destination = structuredClone(original);
            const operand = destination.fields.find((f) => f.fieldId === price);
            if (retired)
                operand.lifecycle = 'retired';
            else
                operand.fieldType = {
                    ...operand.fieldType,
                    kind: 'textFieldType',
                    maximumLength: 64,
                };
            const finding = customization.finalFormulaConflict(source, destination, original, [patch(change)], [{ patchId: 'formula' }]);
            strict_1.default.deepEqual([finding?.patchId, finding?.subject, finding?.code], ['formula', price, retired ? 'RETIRED_TARGET' : 'INCOMPATIBLE_TYPE']);
        }
    }
});
test('a removed or reordered choice keeps its field conflict on lists and forms', () => {
    for (const change of ['remove', 'reorder']) {
        const target = structuredClone(base);
        const type = declaration(target, 'fields', 'fieldId', terms).fieldType;
        if (change === 'remove')
            type.options.pop();
        else
            type.options[0].orderKey = 5;
        for (const edit of [
            {
                kind: 'arrangeLayout',
                surface: id('surface.sales_order_list'),
                order: [terms],
            },
            rename(form, terms),
        ]) {
            const result = inspectReplay(target, [edit]);
            strict_1.default.equal(result.status, 'replayConflict');
            strict_1.default.deepEqual(result.findings.map((f) => [f.subject, f.code]), [[terms, 'INCOMPATIBLE_TYPE']]);
        }
    }
});
test('permission replay distinguishes an occupied restriction from a missing operation or restriction', () => {
    const retired = structuredClone(base);
    declaration(retired, 'operations', 'operationId', action.id).lifecycle =
        'retired';
    for (const [target, edit, code] of [
        [applied(base, [limit]), limit, 'ID_COLLISION'],
        [retired, limit, 'RETIRED_TARGET'],
        [base, { ...limit, kind: 'unNarrowPermission' }, 'RETIRED_TARGET'],
    ]) {
        const result = (0, upgrade_replay_js_1.replayCustomizationPatches)(target, [patch(edit)]);
        strict_1.default.equal(result.status, 'replayConflict');
        strict_1.default.deepEqual(result.findings.map((f) => [f.code, f.subject]), [[code, action.id]]);
    }
});
test('an unclassified package refusal carries the package ID and no patch attribution', () => {
    const target = applied(base, Array.from({ length: 8 }, (_, i) => ({
        kind: 'addMetricCard',
        label: 'Platform count ' + i,
        surface: itemList,
    })));
    const result = inspectReplay(target, [
        { kind: 'addMetricCard', surface: itemList, label: 'Office count' },
    ]);
    strict_1.default.equal(result.status, 'replayConflict');
    strict_1.default.deepEqual(result.findings.map((f) => [
        f.code,
        f.subject,
        f.patchId,
        f.patchIndex,
        f.patchKind,
    ]), [
        [
            'WHOLE_PACKAGE_FAILURE',
            id('package.application'),
            undefined,
            undefined,
            undefined,
        ],
    ]);
});
test('a refused report redacts protected evidence on either side, its issue and summary', () => {
    const report = {
        version: 'northstar.upgrade-report/v1',
        upgradeId: 'upgrade',
        tenantId: 'tenant',
        environmentId: 'env',
        sourceReleaseId: 'source',
        sourceFence: '2',
        targetPackageId: 'pkg',
        targetVersion: '3',
        targetRoot: 'root',
        approvalMode: 'Manual',
        blocked: [],
        findings: [
            {
                code: 'INCOMPATIBLE_SCOPE',
                subject: 'one',
                expected: { field: 'private-id' },
                observed: 'public',
            },
            {
                code: 'INCOMPATIBLE_SCOPE',
                subject: 'two',
                expected: null,
                observed: { label: 'Confidential label' },
            },
            {
                code: 'INCOMPATIBLE_SCOPE',
                subject: 'three',
                expected: 'internal',
                observed: 'public',
            },
        ],
    };
    const fields = [
        { fieldId: 'private-id', label: 'Private', classification: 'restricted' },
        {
            fieldId: 'sensitive-id',
            label: 'Confidential label',
            classification: 'confidential',
        },
        { fieldId: 'three', label: 'Public label', classification: 'public' },
    ];
    const visible = (0, customization_service_js_1.discloseUpgradeReport)(report, 'Changed private-id', 'INCOMPATIBLE_SCOPE', fields);
    strict_1.default.equal(visible.message, customization.UPGRADE_CODES_V1.INCOMPATIBLE_SCOPE);
    strict_1.default.deepEqual(visible.report.findings.map((f) => [f.subject, f.expected, f.observed]), [
        ['Restricted field', 'Restricted', 'Restricted'],
        ['Restricted field', 'Restricted', 'Restricted'],
        ['three', 'internal', 'public'],
    ]);
    strict_1.default.deepEqual(visible.issues.map((i) => JSON.parse(i)), visible.report.findings);
    strict_1.default.doesNotMatch(JSON.stringify(visible), /private-id|Confidential label/u);
    const historical = (0, customization_service_js_1.discloseUpgradeReport)(report, 'Detailed refusal', 'INCOMPATIBLE_SCOPE', null);
    strict_1.default.ok(historical.report.findings.every((f) => f.subject === 'Restricted field'));
});
test('the record template eval cases score a drafted binding in three businesses and fail a wrong one', async () => {
    strict_1.default.deepEqual(build_eval_cases_js_1.RECORD_TEMPLATE_CASES.map((c) => c.id), ['R01', 'R02', 'R03']);
    const local = (v) => v.slice(v.indexOf('.', v.indexOf(':')) + 1);
    for (const c of build_eval_cases_js_1.RECORD_TEMPLATE_CASES) {
        const expect = c.expect;
        strict_1.default.ok(expect.outcome === 'templateBinding');
        const source = applied(base, [...(c.base ?? [])]);
        const before = customization.customizationTargets((0, index_js_1.normalizeApplicationPackage)(source));
        const offer = before.templateBindings.find((o) => local(o.frame.formId).startsWith(expect.form));
        strict_1.default.ok(offer, c.id + ' offers its collection');
        const selector = offer.contexts.find(({ selector: s }) => (s.kind === 'choice'
            ? local(s.fieldId)
            : s.kind === 'link'
                ? local(s.relationId)
                : null) === expect.context)?.selector;
        strict_1.default.ok(selector, c.id + ' offers its context');
        const choices = (required, contextId) => ({
            formId: offer.frame.formId,
            contextId,
            required,
            lifecycle: 'active',
            fields: offer.columns.map((col) => ({
                fieldId: col.fieldId,
                copyEligible: true,
            })),
        });
        const score = async (input) => {
            const drafted = await customization.draftPatchFromRequest({
                modelId: 'template-eval-scripted',
                next: async ({ tools }) => (0, drafting_kind_choice_js_1.choosesKinds)({ tools })
                    ? (0, drafting_kind_choice_js_1.kindChoice)([{ kind: 'addRecordTemplateBindingRevision' }])
                    : {
                        text: '',
                        toolCalls: [
                            {
                                id: 'binding',
                                name: tools[0].name,
                                input: {
                                    kind: 'addRecordTemplateBindingRevision',
                                    templateBinding: input,
                                },
                            },
                        ],
                    },
            }, c.request, before);
            strict_1.default.ok(drafted.status === 'parsed', JSON.stringify(drafted));
            const after = customization.customizationTargets((0, index_js_1.normalizeApplicationPackage)(applied(source, [drafted.patch])));
            return (0, build_eval_cases_js_1.templateBindingMisses)(expect, before, after);
        };
        const contextId = selector.kind === 'choice'
            ? selector.fieldId
            : selector.kind === 'link'
                ? selector.relationId
                : null;
        strict_1.default.deepEqual(await score(choices(expect.required, contextId)), []);
        strict_1.default.deepEqual(await score(choices(!expect.required, contextId)), [
            expect.required ? 'binding is optional' : 'binding is required',
        ]);
        strict_1.default.deepEqual(await score(choices(expect.required, null)), [
            `assigned by null, expected ${String(expect.context)}`,
        ]);
        strict_1.default.deepEqual((0, build_eval_cases_js_1.templateBindingMisses)(expect, before, before), [
            'no active template binding on the form',
        ]);
    }
});
test('a retired presentation revision is replayed by identity only, so the old rules it carries never refuse an upgrade', () => {
    // "Remove the colours": the retire carries v1's rules, which read the status.
    const retire = customization.presentationMember(customization
        .customizationTargets((0, index_js_1.normalizeApplicationPackage)(applied(extended, [equipmentPresentation])))
        .presentation.filter((t) => t.surfaceId === equipmentList), { kind: 'addPresentationRevision', surface: equipmentList, retire: true });
    strict_1.default.equal(retire.status, 'retired');
    strict_1.default.ok(JSON.stringify(retire).includes(reportOperand));
    // A clean base: the same record type without the status field.
    const withoutStatus = applied(base, [
        { ...record, fields: record.fields.slice(0, 1) },
    ]);
    const chain = [equipmentPresentation, retire];
    const replayed = (0, upgrade_replay_js_1.replayCustomizationPatches)(withoutStatus, chain.map(patch), chain.map((_, index) => ({
        patchId: String(index + 1),
        differentBase: true,
        ...(index === 0 && { parent: extended }),
    })));
    strict_1.default.equal(replayed.status, 'applied', JSON.stringify(replayed));
});
test('a superseded presentation revision is replayed by identity only, so a value only it read never refuses an upgrade', () => {
    const nameField = id('field.custom_equipment_name');
    // v2 replaces every rule of v1 and no longer reads the status.
    const v2 = customization.presentationMember(customization
        .customizationTargets((0, index_js_1.normalizeApplicationPackage)(applied(extended, [equipmentPresentation])))
        .presentation.filter((t) => t.surfaceId === equipmentList), {
        kind: 'addPresentationRevision',
        surface: equipmentList,
        replaceCurrent: true,
        tones: [
            {
                target: 'row',
                fieldId: nameField,
                operator: 'equal',
                compareTo: { value: 'Spare' },
                tone: 'attention',
                reason: 'Spare',
            },
        ],
    });
    strict_1.default.ok(!JSON.stringify(v2).includes(reportOperand));
    // A clean base: the same record type without the status field.
    const withoutStatus = applied(base, [
        { ...record, fields: record.fields.slice(0, 1) },
    ]);
    const replay = (chain) => (0, upgrade_replay_js_1.replayCustomizationPatches)(withoutStatus, chain.map(patch), chain.map((_, index) => ({
        patchId: String(index + 1),
        differentBase: true,
        ...(index === 0 && { parent: extended }),
    })));
    const replayed = replay([equipmentPresentation, v2]);
    strict_1.default.equal(replayed.status, 'applied', JSON.stringify(replayed));
    // Control: the latest revision is still checked in full and names the ID.
    const latest = replay([equipmentPresentation]);
    strict_1.default.ok(latest.status === 'replayConflict' &&
        latest.findings.some((f) => f.code === 'RETIRED_TARGET' && f.subject === reportOperand), JSON.stringify(latest));
});

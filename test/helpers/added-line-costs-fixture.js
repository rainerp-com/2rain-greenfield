"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.kilnRelease = exports.kilnDesign = exports.REPORT = exports.FILL = exports.BILLED = exports.BILLED_COST = exports.DUE = exports.PART_COST = exports.PART = exports.REFIT = exports.USE_TOTAL = exports.WEAR_TOTAL = exports.USE = exports.WEAR = exports.RATE = exports.WORTH = exports.OWN_RATE = exports.CHARGE = exports.FIRING = exports.KILN = exports.relation = exports.field = exports.entity = void 0;
/**
 * COST-FOLLOW-1: kilns that know what they cost and what their keeper agreed to
 * pay, and firings that book one. A step of "Close" adds a line to the firing,
 * with both amounts of the booked kiln. And refits with parts, whose cost a fill
 * copies onto the lines of a charge, which is an invoice. Made up for this test: no
 * runtime code knows these words, and every amount is invented.
 */
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const catalog_definition_js_1 = require("../../packages/customization/src/catalog-definition.js");
const document_template_draft_js_1 = require("../../packages/customization/src/document-template-draft.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const report_revision_js_1 = require("../../packages/customization/src/report-revision.js");
const targets_js_1 = require("../../packages/customization/src/targets.js");
const design_in_use_js_1 = require("./design-in-use.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
const role_reads_fixture_js_1 = require("./role-reads-fixture.js");
const time_billing_fixture_js_1 = require("./time-billing-fixture.js");
const N = 'northstar.app:';
const entity = (local) => `${N}entity.${local}`;
exports.entity = entity;
const field = (local) => `${N}field.${local}`;
exports.field = field;
const relation = (local) => `${N}relation.${local}`;
exports.relation = relation;
exports.KILN = 'custom_kilns';
exports.FIRING = 'custom_firings';
exports.CHARGE = `${exports.FIRING}_lines`;
exports.OWN_RATE = (0, exports.field)('custom_party_own_rate');
exports.WORTH = (0, exports.field)(`${exports.KILN}_worth`);
exports.RATE = (0, exports.field)(`${exports.KILN}_rate`);
/** The two amounts of a line. */
exports.WEAR = (0, exports.field)(`${exports.CHARGE}_wear`);
exports.USE = (0, exports.field)(`${exports.CHARGE}_use`);
exports.WEAR_TOTAL = (0, exports.field)(`${exports.FIRING}_worn`);
exports.USE_TOTAL = (0, exports.field)(`${exports.FIRING}_used`);
exports.REFIT = 'custom_refits';
exports.PART = `${exports.REFIT}_lines`;
exports.PART_COST = (0, exports.field)(`${exports.PART}_unit_cost`);
/** The invoice, and what its lines say an item costs and what they charge. */
exports.DUE = 'custom_dues';
exports.BILLED_COST = (0, exports.field)(`${exports.DUE}_lines_unit_cost`);
exports.BILLED = (0, exports.field)(`${exports.DUE}_lines_amount`);
exports.FILL = `${exports.DUE}_fill_refit`;
const SLOT = `${N}slot.${exports.FIRING}_kiln`;
const set = (patches) => ({ kind: 'changeSet', patches });
const cad = (label) => ({
    label,
    type: 'money',
    currency: { kind: 'fixed', code: 'CAD' },
});
const type = (label, fields) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const link = (from, label, to) => ({
    kind: 'addLink',
    entity: (0, exports.entity)(from),
    label,
    target: (0, exports.entity)(to),
    required: false,
});
const starts = (fieldId, from) => ({
    kind: 'declareStartingValue',
    entity: (0, exports.entity)(exports.KILN),
    fieldId,
    from,
});
const total = (label, aggregandFieldId) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: (0, exports.entity)(exports.FIRING),
    value: {
        kind: 'total',
        label,
        relationId: (0, exports.relation)(`${exports.CHARGE}_parent`),
        operator: 'sum',
        aggregandFieldId,
    },
});
const TYPES = [
    set([
        { kind: 'addField', entity: (0, exports.entity)('party'), field: cad('Own rate') },
        type('Kilns', [cad('Worth'), cad('Rate')]),
        link(exports.KILN, 'Item', 'item'),
        link(exports.KILN, 'Keeper', 'party'),
        type('Firings', [{ label: 'Currency', type: 'currency' }]),
        {
            kind: 'addLineTable',
            entity: (0, exports.entity)(exports.FIRING),
            label: 'Lines',
            fields: [
                { label: 'What', type: 'text' },
                { ...cad('Wear'), required: true },
                { ...cad('Use'), required: true },
            ],
        },
        {
            kind: 'declareLifecycle',
            entity: (0, exports.entity)(exports.FIRING),
            initial: 'Open',
            states: [{ label: 'Open' }, { label: 'Closed', role: 'attention' }],
            transitions: [
                { label: 'Close', from: 'Open', to: 'Closed' },
                // So the kiln stays booked: a stage nothing leads out of ends that.
                { label: 'Reopen', from: 'Closed', to: 'Open' },
            ],
        },
    ]),
    set([total('Worn', exports.WEAR), total('Used', exports.USE)]),
    starts(exports.WORTH, `${(0, exports.relation)(`${exports.KILN}_item`)} ${(0, exports.field)('item_standard_cost_cad')}`),
    starts(exports.RATE, `${(0, exports.relation)(`${exports.KILN}_keeper`)} ${exports.OWN_RATE}`),
];
const owed = (label) => ({
    label,
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
});
const state = (local) => `${N}state.${exports.DUE}_${local}`;
const DUES = [
    set([
        type('Refits', [{ label: 'Size', type: 'decimal', scale: 2 }]),
        {
            kind: 'addLineTable',
            entity: (0, exports.entity)(exports.REFIT),
            label: 'Parts',
            fields: [{ label: 'What', type: 'text' }, cad('Unit cost')],
        },
        link(exports.PART, 'Item', 'item'),
        type('Dues', [
            { label: 'Currency', type: 'currency', required: true },
            { label: 'Number', type: 'text' },
            { label: 'Document date', type: 'date' },
            { label: 'How many', type: 'decimal', scale: 2 },
            ...['Subtotal', 'Total', 'Applied', 'Balance'].map(owed),
        ]),
        {
            ...link(exports.DUE, 'Customer', 'party'),
            required: true,
            recipientScope: 'tenantShared',
        },
        link(exports.DUE, 'Refit', exports.REFIT),
        {
            kind: 'addLineTable',
            entity: (0, exports.entity)(exports.DUE),
            label: 'Lines',
            fields: [
                { label: 'What', type: 'text' },
                cad('Unit cost'),
                owed('Amount'),
            ],
        },
        {
            kind: 'declareLifecycle',
            entity: (0, exports.entity)(exports.DUE),
            initial: 'Draft',
            states: ['Draft', 'Open', 'Partially settled', 'Settled', 'Void'].map((label) => ({ label })),
            transitions: [
                { label: 'Issue', from: 'Draft', to: 'Open' },
                { label: 'Void', from: 'Open', to: 'Void' },
            ],
        },
        {
            kind: 'declareOpenItem',
            entity: (0, exports.entity)(exports.DUE),
            direction: 'receivable',
            side: 'debit',
            counterparty: (0, exports.relation)(`${exports.DUE}_customer`),
            currencyField: (0, exports.field)(`${exports.DUE}_currency`),
            numberField: (0, exports.field)(`${exports.DUE}_number`),
            documentDateField: (0, exports.field)(`${exports.DUE}_document_date`),
            subtotalField: (0, exports.field)(`${exports.DUE}_subtotal`),
            totalField: (0, exports.field)(`${exports.DUE}_total`),
            appliedField: (0, exports.field)(`${exports.DUE}_applied`),
            balanceField: (0, exports.field)(`${exports.DUE}_balance`),
            lines: { relation: (0, exports.relation)(`${exports.DUE}_lines_parent`), amountField: exports.BILLED },
            states: {
                draft: state('draft'),
                open: state('open'),
                partiallySettled: state('partially_settled'),
                settled: state('settled'),
                void: state('void'),
            },
            issue: `${N}transition.${exports.DUE}_issue`,
            void: `${N}transition.${exports.DUE}_void`,
            numbering: { prefix: 'DU' },
        },
    ]),
    {
        ...starts(exports.PART_COST, `${(0, exports.relation)(`${exports.PART}_item`)} ${(0, exports.field)('item_standard_cost_cad')}`),
        entity: (0, exports.entity)(exports.PART),
    },
    {
        kind: 'declareLineFill',
        schemaVersion: 'v6',
        recordType: (0, exports.entity)(exports.DUE),
        lines: (0, exports.relation)(`${exports.DUE}_lines_parent`),
        sourceLink: (0, exports.relation)(`${exports.DUE}_refit`),
        sourceLines: (0, exports.relation)(`${exports.PART}_parent`),
        quantity: (0, exports.field)(`${exports.DUE}_how_many`),
        map: ['line_number', 'what'].map((one) => ({
            from: (0, exports.field)(`${exports.PART}_${one}`),
            to: (0, exports.field)(`${exports.DUE}_lines_${one}`),
            scaled: false,
        })),
        amounts: [{ from: exports.PART_COST, to: exports.BILLED_COST }],
        states: [state('draft')],
    },
];
const booksKiln = (authored) => {
    const resources = (0, index_js_2.bookableResourceTargets)(authored);
    const kiln = (0, index_js_2.draftBookableResource)(resources, {
        kind: 'declareBookableResource',
        bookableResource: { action: 'declare', entityId: (0, exports.entity)(exports.KILN) },
    });
    return set([
        kiln,
        (0, index_js_2.draftBookingSlot)(resources, (0, index_js_2.bookingOwnerTargets)(authored), {
            kind: 'declareBookingSlot',
            bookingSlot: {
                action: 'declare',
                ownerEntityId: (0, exports.entity)(exports.FIRING),
                resourceEntityId: (0, exports.entity)(exports.KILN),
                role: 'kiln',
                roleLabel: 'Kiln',
                writePermission: `${N}permission.${exports.FIRING}_update`,
                fulfilment: 'tracked',
                maxBackdateDays: 31,
            },
        }, [kiln]),
    ]);
};
/** Only then a step of the firing may ask which kiln it has booked. */
const asksKiln = (authored) => (0, index_js_2.draftSlotLosses)((0, index_js_2.slotLossesTargets)(authored), {
    action: 'allowLosses',
    slotId: SLOT,
});
const addsLine = {
    kind: 'addLinkedStep',
    entity: (0, exports.entity)(exports.FIRING),
    action: 'Close',
    operation: `${N}operation.${exports.CHARGE}_create`,
    addLine: {
        slotId: SLOT,
        parentRelationId: (0, exports.relation)(`${exports.CHARGE}_parent`),
        numberFieldId: (0, exports.field)(`${exports.CHARGE}_line_number`),
        values: {
            [(0, exports.field)(`${exports.CHARGE}_what`)]: {
                kind: 'bookedField',
                fieldId: (0, exports.field)(`${exports.KILN}_name`),
            },
            [exports.WEAR]: { kind: 'bookedField', fieldId: exports.WORTH },
            [exports.USE]: { kind: 'bookedField', fieldId: exports.RATE },
        },
        relations: {},
        currency: {
            recordFieldId: (0, exports.field)(`${exports.FIRING}_currency`),
            priceIn: { code: 'CAD' },
        },
    },
};
/** What each firing was charged for, and its paper. */
exports.REPORT = `Wear by firing`;
const report = (authored) => {
    const target = (0, report_revision_js_1.reportTargets)((0, index_js_1.normalizeApplicationPackage)(structuredClone(authored))).find(({ source }) => source.entityId === (0, exports.entity)(exports.CHARGE));
    if (!target)
        throw new Error('no report over the lines');
    return (0, index_js_2.draftReport)(target, exports.REPORT, {
        dimensions: [{ kind: 'direct', fieldId: (0, exports.field)(`${exports.CHARGE}_what`) }],
        filters: [],
        measures: [exports.WEAR, exports.USE].map((fieldId, at) => ({
            kind: 'inline',
            measureId: `${N}measure.custom_amount_${String(at)}`,
            label: at ? 'Use' : 'Wear',
            operator: { kind: 'sum', fieldId },
        })),
        outputs: [{ kind: 'table' }, { kind: 'csv' }],
    });
};
const paper = (authored) => (0, document_template_draft_js_1.draftDocumentTemplate)((0, targets_js_1.documentOffers)((0, catalog_definition_js_1.catalogDefinition)(authored))
    .documentTemplateTargets ?? [], {
    kind: 'addDocumentTemplateRevision',
    entity: (0, exports.entity)(exports.FIRING),
    templateEdit: {
        label: 'Firing sheet',
        documentKind: 'quote',
        identityField: (0, exports.field)(`${exports.FIRING}_name`),
        fields: [(0, exports.field)(`${exports.FIRING}_name`)],
        table: {
            relation: (0, exports.relation)(`${exports.CHARGE}_parent`),
            label: 'What was used',
            columns: [(0, exports.field)(`${exports.CHARGE}_what`), exports.WEAR, exports.USE],
        },
        format: { currency: 'CAD' },
    },
});
/** The design, with the step that adds the line. */
const kilnDesign = () => {
    const { authored, said } = (0, role_reads_fixture_js_1.shopOf)([...TYPES, ...DUES], 
    // Goods come in at a cost, so who may read that is who may read a cost.
    ...(0, part_for_record_designs_js_1.supplyFirst)((0, design_in_use_js_1.composedApplicationDefinition)()).map(({ draft }) => draft), booksKiln, asksKiln, addsLine, report, paper);
    if (said)
        throw new Error(said);
    return authored;
};
exports.kilnDesign = kilnDesign;
/** Installed as a next version of the shipped application. */
const kilnRelease = (authored = (0, exports.kilnDesign)()) => (0, time_billing_fixture_js_1.releaseOf)({
    ...authored,
    package: JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')).package,
});
exports.kilnRelease = kilnRelease;

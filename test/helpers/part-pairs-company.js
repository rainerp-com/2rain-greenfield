"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.companyChain = exports.COMPANY_CHANGES = exports.set = exports.moment = exports.customer = exports.link = exports.recordType = exports.money = exports.stored = exports.BILL = exports.UNIT = exports.JOB = exports.ORDER = exports.PLACE = exports.ITEM = exports.PARTY = exports.listOf = exports.transition = exports.operation = exports.state = exports.relation = exports.field = exports.entity = exports.NS = void 0;
exports.recorded = recorded;
exports.shipped = shipped;
exports.companyAuthored = companyAuthored;
/**
 * PAIRS-1: the small neutral company every pair of parts is tried on. Orders
 * with lines, Jobs with tasks, Units that are stock, Bills with lines; the
 * customer is the built-in party. It holds records, fields, links and plain
 * stages only: each block an owner adds is a part (`part-pairs-parts.ts`).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/customization/src/index.js");
const line_stock_js_1 = require("../../packages/customization/src/line-stock.js");
const cost_home_designs_js_1 = require("./cost-home-designs.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
exports.NS = 'northstar.app';
const entity = (local) => `${exports.NS}:entity.${local}`;
exports.entity = entity;
const field = (local) => `${exports.NS}:field.${local}`;
exports.field = field;
const relation = (local) => `${exports.NS}:relation.${local}`;
exports.relation = relation;
const state = (local) => `${exports.NS}:state.${local}`;
exports.state = state;
const operation = (local) => `${exports.NS}:operation.${local}`;
exports.operation = operation;
const transition = (local) => `${exports.NS}:transition.${local}`;
exports.transition = transition;
const listOf = (local) => `${exports.NS}:surface.${local}_list`;
exports.listOf = listOf;
exports.PARTY = (0, exports.entity)('party');
exports.ITEM = (0, exports.entity)('item');
exports.PLACE = (0, exports.entity)('location');
exports.ORDER = 'custom_orders';
exports.JOB = 'custom_jobs';
exports.UNIT = 'custom_units';
exports.BILL = 'custom_bills';
exports.stored = { kind: 'stored', fieldLabel: 'Currency' };
const money = (label, required = false) => ({
    label,
    type: 'money',
    currency: exports.stored,
    ...(required && { required }),
});
exports.money = money;
const recordType = (label, fields) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
exports.recordType = recordType;
const link = (from, label, target, required = false) => ({ kind: 'addLink', entity: (0, exports.entity)(from), label, target, required });
exports.link = link;
/** A link to a customer that a customer link may use later. */
const customer = (from) => ({
    ...(0, exports.link)(from, 'Customer', exports.PARTY, true),
    recipientScope: 'tenantShared',
});
exports.customer = customer;
const moment = (type, label) => ({
    kind: 'addDateTimeField',
    schemaVersion: 'northstar.date-time-field/v1',
    target: { kind: 'tenantRecordType', recordTypeId: (0, exports.entity)(type) },
    fieldId: (0, exports.field)(`${type}_${label.toLowerCase().replaceAll(' ', '_')}`),
    label,
    required: true,
    zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
});
exports.moment = moment;
const set = (patches) => ({
    kind: 'changeSet',
    patches,
});
exports.set = set;
const stages = (type, labels, moves) => ({
    kind: 'declareLifecycle',
    entity: (0, exports.entity)(type),
    initial: labels[0],
    states: labels.map((label) => ({ label })),
    transitions: moves.map(([label, from, to]) => ({ label, from, to })),
});
const units = (0, exports.set)([
    (0, exports.recordType)('Units', [
        { label: 'Built on', type: 'date' },
        { label: 'Places', type: 'number', required: true },
    ]),
    (0, exports.link)(exports.UNIT, 'Stock item', exports.ITEM, true),
    (0, exports.link)(exports.UNIT, 'Kept at', exports.PLACE, true),
    (0, exports.link)(exports.UNIT, 'Out at', exports.PLACE, true),
    stages(exports.UNIT, ['Available', 'In repair'], [
        ['Send to repair', 'Available', 'In repair'],
        ['Back in service', 'In repair', 'Available'],
    ]),
]);
const orders = (0, exports.set)([
    (0, exports.recordType)('Orders', [
        { label: 'Currency', type: 'currency', required: true },
        { label: 'Day', type: 'date', required: true },
        (0, exports.money)('Fee', true),
        { label: 'Note', type: 'text' },
        {
            label: 'Priority',
            type: 'choice',
            options: ['Normal', 'High'],
            required: true,
        },
    ]),
    (0, exports.customer)(exports.ORDER),
    (0, exports.moment)(exports.ORDER, 'Starts at'),
    (0, exports.moment)(exports.ORDER, 'Ends at'),
    {
        kind: 'addLineTable',
        entity: (0, exports.entity)(exports.ORDER),
        label: 'Lines',
        fields: [
            { label: 'Description', type: 'text' },
            {
                label: 'Quantity',
                type: 'exactDecimal',
                precision: 29,
                scale: 9,
                required: true,
            },
            { label: 'Unit', type: 'text', required: true },
            (0, exports.money)('Price', true),
            (0, exports.money)('Amount'),
        ],
    },
    // An amount is worked out only in a currency nobody changes afterwards.
    {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: (0, exports.entity)(exports.ORDER),
        value: { kind: 'createOnly', fieldId: (0, exports.field)(`${exports.ORDER}_currency`) },
    },
    (0, exports.link)(`${exports.ORDER}_lines`, 'Product', exports.ITEM, true),
    (0, exports.link)(`${exports.ORDER}_lines`, 'Take from', exports.PLACE, true),
]);
const jobs = (0, exports.set)([
    (0, exports.recordType)('Jobs', [
        { label: 'Currency', type: 'currency', required: true },
        { label: 'Day', type: 'date' },
        { label: 'Note', type: 'text' },
        { label: 'Rate', type: 'decimal', scale: 2 },
        { label: 'Reading', type: 'decimal', scale: 2 },
        { label: 'Reason', type: 'text' },
        { label: 'Count', type: 'decimal', scale: 2 },
    ]),
    (0, exports.customer)(exports.JOB),
    (0, exports.link)(exports.JOB, 'Order', (0, exports.entity)(exports.ORDER)),
    (0, exports.link)(exports.JOB, 'Unit', (0, exports.entity)(exports.UNIT)),
    (0, exports.link)(exports.JOB, 'Worker', exports.PARTY),
    {
        kind: 'addLineTable',
        entity: (0, exports.entity)(exports.JOB),
        label: 'Tasks',
        fields: [
            { label: 'What', type: 'text' },
            { label: 'Hours', type: 'decimal', scale: 2 },
            (0, exports.money)('Amount'),
            { label: 'Result', type: 'choice', options: ['Good', 'Not good'] },
        ],
    },
    stages(exports.JOB, ['Open', 'Under way', 'Finished'], [
        ['Start', 'Open', 'Under way'],
        ['Finish', 'Under way', 'Finished'],
        ['Put back', 'Under way', 'Open'],
    ]),
]);
const bills = (0, exports.set)([
    (0, exports.recordType)('Bills', [
        { label: 'Currency', type: 'currency', required: true },
        { label: 'Number', type: 'text' },
        { label: 'Document date', type: 'date' },
        { label: 'Due date', type: 'date' },
        { label: 'Period from', type: 'date' },
        { label: 'Period to', type: 'date' },
        ...['Subtotal', 'Total', 'Applied', 'Balance'].map((one) => (0, exports.money)(one)),
    ]),
    (0, exports.customer)(exports.BILL),
    {
        kind: 'addLineTable',
        entity: (0, exports.entity)(exports.BILL),
        label: 'Lines',
        fields: [{ label: 'What', type: 'text' }, (0, exports.money)('Amount')],
    },
    (0, exports.link)(`${exports.BILL}_lines`, 'Job', (0, exports.entity)(exports.JOB)),
    {
        kind: 'declareLifecycle',
        entity: (0, exports.entity)(exports.BILL),
        initial: 'Draft',
        states: ['Draft', 'Open', 'Partially settled', 'Settled', 'Void'].map((label) => ({ label })),
        transitions: [
            { label: 'Issue', from: 'Draft', to: 'Open' },
            { label: 'Void', from: 'Open', to: 'Void' },
        ],
    },
    {
        kind: 'declareOpenItem',
        entity: (0, exports.entity)(exports.BILL),
        direction: 'receivable',
        side: 'debit',
        counterparty: (0, exports.relation)(`${exports.BILL}_customer`),
        currencyField: (0, exports.field)(`${exports.BILL}_currency`),
        numberField: (0, exports.field)(`${exports.BILL}_number`),
        documentDateField: (0, exports.field)(`${exports.BILL}_document_date`),
        dueDateField: (0, exports.field)(`${exports.BILL}_due_date`),
        subtotalField: (0, exports.field)(`${exports.BILL}_subtotal`),
        totalField: (0, exports.field)(`${exports.BILL}_total`),
        appliedField: (0, exports.field)(`${exports.BILL}_applied`),
        balanceField: (0, exports.field)(`${exports.BILL}_balance`),
        lines: {
            relation: (0, exports.relation)(`${exports.BILL}_lines_parent`),
            amountField: (0, exports.field)(`${exports.BILL}_lines_amount`),
        },
        states: {
            draft: (0, exports.state)(`${exports.BILL}_draft`),
            open: (0, exports.state)(`${exports.BILL}_open`),
            partiallySettled: (0, exports.state)(`${exports.BILL}_partially_settled`),
            settled: (0, exports.state)(`${exports.BILL}_settled`),
            void: (0, exports.state)(`${exports.BILL}_void`),
        },
        issue: (0, exports.transition)(`${exports.BILL}_issue`),
        void: (0, exports.transition)(`${exports.BILL}_void`),
        numbering: { prefix: 'BL' },
    },
]);
/** Goods come in at a cost first; lines can then take stock at that cost. */
const arrivals = (() => {
    const base = shipped();
    // The frozen design has a built-in receipt that does this (use-orders-design).
    if ((0, line_stock_js_1.takesAtCost)(base))
        return [];
    // Names no part uses: some parts make purchases and deliveries of their own.
    const ordered = (0, cost_home_designs_js_1.purchasesChange)(base, 'Restock orders');
    return [
        ordered,
        (0, cost_home_designs_js_1.deliveriesChange)((0, part_for_record_designs_js_1.changed)(base, ordered), 'Restock arrivals', 'custom_restock_orders'),
    ];
})();
exports.COMPANY_CHANGES = [
    ...arrivals,
    units,
    orders,
    jobs,
    bills,
];
/** Parsed and recorded as Save does. */
function recorded(change) {
    const parsed = (0, index_js_1.parseCustomizationPatch)(change);
    if (parsed.status !== 'parsed') {
        // The parser's own words; a schema path is no sentence for an owner.
        const said = parsed.status === 'invalid' ? parsed.issues.join(' | ') : parsed.message;
        throw new Error(`NOT PARSED: ${said}`);
    }
    return (0, index_js_1.preparePatchForRecording)(parsed.patch);
}
function shipped() {
    return JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
}
const companyChain = () => exports.COMPANY_CHANGES.map((change) => (0, index_js_1.preparePatchForRecording)(index_js_1.CustomizationPatchSchema.parse(change)));
exports.companyChain = companyChain;
let company;
/** The authored company, once per process. */
function companyAuthored() {
    if (company)
        return company;
    const result = (0, index_js_1.applyCustomizationPatches)(shipped(), (0, exports.companyChain)());
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 900));
    return (company = result.authored);
}

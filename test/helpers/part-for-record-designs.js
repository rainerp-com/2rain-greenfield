"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withWaits = exports.waitsChange = exports.AGAIN = exports.SENT = exports.supplyFirst = exports.SUPPLY_STEPS = exports.orderDraft = exports.arrivalDraft = exports.withOrders = exports.companyDay = exports.FOR_JOB = exports.relation = exports.field = exports.entity = exports.ARRIVAL = exports.ORDER = exports.JOB = exports.ns = void 0;
exports.changed = changed;
exports.withoutOrderingFor = withoutOrderingFor;
exports.supplyChanges = supplyChanges;
exports.withGoodsBack = withGoodsBack;
exports.withCalculatedLines = withCalculatedLines;
exports.orderingChange = orderingChange;
exports.withOrderingFor = withOrderingFor;
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const customization_fixture_js_1 = require("./customization-fixture.js");
/**
 * PART-FOR-JOB-1: the designs an owner makes with the Builder's own forms:
 * jobs whose parts are taken from stock at cost, orders whose lines count as
 * On order, arrivals matched to them, and the box that lets an order be made
 * for a job. The names are test cases only. No database is needed here.
 */
exports.ns = 'northstar.app:';
exports.JOB = 'custom_jobs';
exports.ORDER = 'custom_orders';
exports.ARRIVAL = 'custom_arrivals';
const entity = (local) => `${exports.ns}entity.${local}`;
exports.entity = entity;
const field = (local) => `${exports.ns}field.${local}`;
exports.field = field;
const relation = (local) => `${exports.ns}relation.${local}`;
exports.relation = relation;
exports.FOR_JOB = `${exports.ORDER}_lines_for_jobs`;
/** The next release: one Builder change on top of `authored`. */
function changed(authored, patch) {
    const applied = (0, index_js_1.applyCustomizationPatches)(authored, [(0, index_js_1.preparePatchForRecording)(index_js_1.CustomizationPatchSchema.parse(patch))], undefined, true);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    return applied.authored;
}
/** A day of the company's calendar, `days` from today. */
const companyDay = (days = 0) => new Date(Date.now() + days * 86_400_000).toLocaleDateString('en-CA', {
    timeZone: 'America/Edmonton',
});
exports.companyDay = companyDay;
const product = { label: 'Product', target: (0, exports.entity)('item') };
const drafted = (authored, label, document) => changed(authored, (0, index_js_1.draftLinkedDocument)(authored, (0, exports.entity)('location'), label, 'exactDecimal', document));
/** Jobs, orders and arrivals, before anything is ordered for a job. */
function withoutOrderingFor(holding = false, 
/** HOLDS-HOME-1: the application they are made on. */
application = customization_fixture_js_1.firstPartyAuthored, 
/** DROP-SHIP-1: the same jobs with more of the form's own choices. */
more = {}) {
    // COST-HOME-1: without the built-in receipts something must bring goods in at
    // a cost before a job can take them at one: the arrivals come first.
    const first = (0, exports.supplyFirst)(application).length > 0;
    const jobs = drafted(first ? (0, exports.withOrders)(application) : application, 'Jobs', {
        ...more,
        linesLabel: 'Parts',
        valueLabel: 'Needed',
        headerReference: { label: 'Customer', target: (0, exports.entity)('party') },
        reference: product,
        stock: 'demandAndTakeWithCost',
        recordCost: true,
    });
    // This owner lets an open job go back to draft to change its lines.
    const reopened = changed(jobs, {
        kind: 'extendLifecycle',
        entity: (0, exports.entity)(exports.JOB),
        states: [],
        transitions: [{ label: 'Reopen', from: 'Open', to: 'Draft' }],
    });
    // An owner who also holds stock when a job is opened, as before.
    const held = holding
        ? changed(reopened, {
            kind: 'extendLifecycle',
            entity: (0, exports.entity)(exports.JOB),
            states: [],
            transitions: [],
            stock: {
                lines: (0, exports.relation)(`${exports.JOB}_lines_parent`),
                moves: [
                    { action: 'Open', does: 'holds' },
                    { action: 'Close', does: 'releases' },
                    { action: 'Cancel', does: 'releases' },
                ],
                takeIn: ['Open'],
            },
        })
        : reopened;
    return first ? held : (0, exports.withOrders)(held);
}
/** Orders whose lines count as On order, and arrivals matched to them. */
const withOrders = (authored) => exports.SUPPLY_STEPS.reduce((made, { draft }) => changed(made, draft(made)), authored);
exports.withOrders = withOrders;
/** The arrivals of those orders: what brings goods in at a cost. */
const arrivalDraft = (authored) => (0, index_js_1.draftLinkedDocument)(authored, (0, exports.entity)('location'), 'Arrivals', 'exactDecimal', {
    linesLabel: 'Entries',
    valueLabel: 'Arrived',
    headerReference: { label: 'Source', target: (0, exports.entity)(exports.ORDER) },
    reference: product,
    stock: 'receiveAgainstSupplyWithCost',
});
exports.arrivalDraft = arrivalDraft;
/** The orders by themselves, as the Builder's form drafts them. */
const orderDraft = (authored) => (0, index_js_1.draftLinkedDocument)(authored, (0, exports.entity)('location'), 'Orders', 'exactDecimal', {
    linesLabel: 'Entries',
    valueLabel: 'Requested',
    columns: [
        { label: 'Unit', format: 'shortCode' },
        { label: 'Unit rate', format: 'exactDecimal' },
        { label: 'Amount', format: 'money' },
    ],
    headerReference: { label: 'Supplier', target: (0, exports.entity)('party') },
    reference: product,
    stock: 'supply',
});
exports.orderDraft = orderDraft;
/** COST-HOME-1: goods come in at a cost before anything takes them at one. */
exports.SUPPLY_STEPS = [
    { name: 'Orders', draft: exports.orderDraft },
    { name: 'Arrivals', draft: exports.arrivalDraft },
];
/** The two changes themselves, for a release that is made from its changes. */
function supplyChanges(application) {
    let made = application;
    return exports.SUPPLY_STEPS.map(({ draft }) => {
        const change = draft(made);
        made = changed(made, change);
        return change;
    });
}
/** Those two, where the application has nothing of its own that does. */
const supplyFirst = (application = customization_fixture_js_1.firstPartyAuthored) => application.entities.some(({ entityId }) => entityId === (0, exports.entity)('goods_receipt'))
    ? []
    : exports.SUPPLY_STEPS;
exports.supplyFirst = supplyFirst;
exports.SENT = 'custom_sent_back';
exports.AGAIN = 'custom_taken_in_again';
/** Goods of an arrival can go back to the supplier, and come in again. */
function withGoodsBack(authored) {
    const change = (0, index_js_1.draftRecordAdditions)(authored, (0, exports.entity)(exports.ARRIVAL), {
        goodsBack: { label: 'Sent back', againLabel: 'Taken in again' },
    });
    strict_1.default.ok(change, 'the arrivals do not offer goods back');
    return changed(authored, change);
}
/** A number on the job that every one of its lines is calculated from. */
function withCalculatedLines(authored) {
    const lines = (0, exports.entity)(`${exports.JOB}_lines`);
    return [
        {
            kind: 'addField',
            entity: (0, exports.entity)(exports.JOB),
            field: { label: 'Sets', type: 'decimal', scale: 2 },
        },
        {
            kind: 'addField',
            entity: lines,
            field: { label: 'In all', type: 'decimal', scale: 2 },
        },
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: lines,
            value: {
                kind: 'derived',
                fieldId: (0, exports.field)(`${exports.JOB}_lines_in_all`),
                expression: {
                    kind: 'arithmetic',
                    operator: 'multiply',
                    left: { kind: 'field', fieldId: (0, exports.field)(`${exports.JOB}_lines_needed`) },
                    right: {
                        kind: 'path',
                        relationIds: [(0, exports.relation)(`${exports.JOB}_lines_parent`)],
                        fieldId: (0, exports.field)(`${exports.JOB}_sets`),
                    },
                },
            },
        },
    ].reduce((release, patch) => changed(release, patch), authored);
}
/** The box ticked: an order can be made for a job. */
function orderingChange(base, record = exports.JOB) {
    const change = (0, index_js_1.draftRecordAdditions)(base, (0, exports.entity)(record), {
        orderedOn: { recordType: (0, exports.entity)(exports.ORDER), expected: true },
    });
    strict_1.default.ok(change, 'the box is not offered');
    return change;
}
function withOrderingFor(holding = false, application = customization_fixture_js_1.firstPartyAuthored) {
    const base = withoutOrderingFor(holding, application);
    return changed(base, orderingChange(base));
}
/** WAITING-STOCK-1: the owner says that lines wait from this step on. */
const waitsChange = (step, record = exports.JOB) => ({
    kind: 'extendLifecycle',
    entity: (0, exports.entity)(record),
    states: [],
    transitions: [],
    stock: { lines: (0, exports.relation)(`${record}_lines_parent`), waitsFrom: step },
});
exports.waitsChange = waitsChange;
const withWaits = (authored, step = 'Draft') => changed(authored, (0, exports.waitsChange)(step));
exports.withWaits = withWaits;

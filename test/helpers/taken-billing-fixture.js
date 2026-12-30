"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.listedTaken = exports.chargeLessPercent = exports.percentField = exports.agreedField = exports.chargeField = exports.EARLIER = exports.ASSISTED = exports.LISTED = exports.draftTakenOrder = exports.takenInvoice = exports.BILL = exports.ORDER = exports.NS = void 0;
exports.takenOrderChange = takenOrderChange;
exports.recorded = recorded;
exports.withOtherRoutes = withOtherRoutes;
/**
 * BILL-TAKEN-1: an owner's order whose lines take stock, with an invoice that
 * bills what was taken at the line's Quote; drafted by the staff Builder's own
 * constructor. An order is a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const customization_fixture_js_1 = require("./customization-fixture.js");
exports.NS = 'northstar.app:';
exports.ORDER = 'custom_dispatch_orders';
exports.BILL = 'custom_customer_bill';
exports.takenInvoice = {
    label: 'Customer bill',
    amountLabel: 'Charge',
    priceLabel: 'Quote',
    prefix: 'CB',
};
/** The Builder's answer for these choices, or null when it refuses them. */
const draftTakenOrder = (invoice = exports.takenInvoice, authored = customization_fixture_js_1.firstPartyAuthored) => (0, index_js_1.draftLinkedDocument)(authored, `${exports.NS}entity.location`, 'Dispatch orders', 'exactDecimal', {
    linesLabel: 'Entries',
    valueLabel: 'Requested',
    stock: 'demandAndTake',
    stockLimitLabel: 'Batch size',
    reference: { label: 'Product', target: `${exports.NS}entity.item` },
    headerReference: { label: 'Customer', target: `${exports.NS}entity.party` },
    columns: [
        { label: 'Quote', format: 'money' },
        { label: 'Charge', format: 'money' },
    ],
    invoice: invoice,
});
exports.draftTakenOrder = draftTakenOrder;
function takenOrderChange(invoice) {
    const change = (0, index_js_1.preparePatchForRecording)(index_js_1.CustomizationPatchSchema.parse((0, exports.draftTakenOrder)(invoice)));
    strict_1.default.ok(change.kind === 'changeSet');
    return change;
}
/** The same order type under another name, without an invoice of its own. */
const orderOnly = (label, calculated, authored) => (0, index_js_1.draftLinkedDocument)(authored, `${exports.NS}entity.location`, label, 'exactDecimal', {
    linesLabel: 'Entries',
    valueLabel: 'Requested',
    stock: 'demandAndTake',
    stockLimitLabel: 'Batch size',
    reference: { label: 'Product', target: `${exports.NS}entity.item` },
    headerReference: { label: 'Customer', target: `${exports.NS}entity.party` },
    columns: [
        { label: 'Quote', format: 'money' },
        ...(calculated ? [] : [{ label: 'Charge', format: 'money' }]),
    ],
});
/** Orders whose button was added later, by each way there is to add one. */
exports.LISTED = 'custom_listed_orders';
exports.ASSISTED = 'custom_assisted_orders';
/** Published before a button had to name the line total. */
exports.EARLIER = 'custom_earlier_orders';
/** An optional money column "Charge", in the order's own currency. */
const chargeField = (order) => ({
    kind: 'addField',
    entity: `${exports.NS}entity.${order}_lines`,
    field: {
        label: 'Charge',
        type: 'money',
        currency: { kind: 'stored', fieldLabel: 'Currency' },
    },
});
exports.chargeField = chargeField;
/** An optional amount of the line that is always in CAD. */
const agreedField = (order) => ({
    kind: 'addField',
    entity: `${exports.NS}entity.${order}_lines`,
    field: {
        label: 'Agreed total',
        type: 'money',
        currency: { kind: 'fixed', code: 'CAD' },
    },
});
exports.agreedField = agreedField;
const percentField = (order) => ({
    kind: 'addField',
    entity: `${exports.NS}entity.${order}_lines`,
    field: { label: 'Percent off', type: 'decimal', scale: 2 },
});
exports.percentField = percentField;
/** Charge = Requested x Quote, less Percent off. */
const chargeLessPercent = (order) => {
    const field = (name) => `${exports.NS}field.${order}_lines_${name}`;
    return {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: `${exports.NS}entity.${order}_lines`,
        value: {
            kind: 'derived',
            fieldId: field('charge'),
            expression: {
                kind: 'arithmetic',
                operator: 'multiply',
                left: { kind: 'field', fieldId: field('requested') },
                right: { kind: 'field', fieldId: field('quote') },
            },
            pricing: { percentOffFieldId: field('percent_off') },
        },
    };
};
exports.chargeLessPercent = chargeLessPercent;
/** `change` recorded after `patches`, as a new draft is (or as an old one). */
function recorded(patches, change, asDraft = true) {
    const next = [
        ...patches,
        (0, index_js_1.preparePatchForRecording)(index_js_1.CustomizationPatchSchema.parse(change)),
    ];
    const result = (0, index_js_1.applyCustomizationPatches)(customization_fixture_js_1.firstPartyAuthored, next, undefined, asDraft);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result).slice(0, 900));
    return { patches: next, authored: result.authored };
}
/** The listed way to bill what `order` took at its Quote onto the bill. */
const listedTaken = (authored, order) => {
    const listed = (0, index_js_1.takenBillingTargets)(authored).filter((t) => t.source === `${exports.NS}entity.${order}` &&
        t.document === `${exports.NS}entity.${exports.BILL}` &&
        t.amount.endsWith('_quote'));
    strict_1.default.equal(listed.length, 1, `one way to bill ${order}`);
    return listed[0];
};
exports.listedTaken = listedTaken;
/**
 * `base`, then: Listed orders (typed Charge; "Bill lines on an invoice"),
 * Assisted orders (Charge calculated less Percent off; the assistant's draft)
 * and Earlier orders (typed Charge, and an Agreed total that is always in CAD;
 * a stored button without a line total).
 */
function withOtherRoutes(base) {
    let at = { patches: [...base], authored: customization_fixture_js_1.firstPartyAuthored };
    const add = (change, asDraft = true) => {
        at = recorded(at.patches, change(at.authored), asDraft);
    };
    at = recorded(base.slice(0, -1), base.at(-1));
    add((authored) => orderOnly('Listed orders', false, authored));
    add((authored) => {
        const target = (0, exports.listedTaken)(authored, exports.LISTED);
        return (0, index_js_1.draftLineBilling)([target], (0, index_js_1.lineBillingKey)(target), 'Bill taken')
            .member;
    });
    add((authored) => orderOnly('Assisted orders', true, authored));
    // A calculated value is optional; a column of the order form never is.
    add(() => (0, exports.percentField)(exports.ASSISTED));
    add(() => (0, exports.chargeField)(exports.ASSISTED));
    // Its lines read the order's currency, so it is fixed at creation.
    add(() => ({
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: `${exports.NS}entity.${exports.ASSISTED}`,
        value: { kind: 'createOnly', fieldId: `${exports.NS}field.${exports.ASSISTED}_currency` },
    }));
    add(() => (0, exports.chargeLessPercent)(exports.ASSISTED));
    add((authored) => (0, index_js_1.draftDocumentGenerationFromInput)((0, index_js_1.customizationTargets)((0, index_js_2.normalizeApplicationPackage)(authored)), {
        kind: 'declareDocumentGeneration',
        label: 'Bill taken',
        billMapping: (0, index_js_1.lineBillingKey)((0, exports.listedTaken)(authored, exports.ASSISTED)),
    }));
    add((authored) => orderOnly('Earlier orders', false, authored));
    add(() => (0, exports.agreedField)(exports.EARLIER));
    add((authored) => {
        const target = (0, exports.listedTaken)(authored, exports.EARLIER);
        const { member } = (0, index_js_1.draftLineBilling)([target], (0, index_js_1.lineBillingKey)(target), 'Bill taken', {}, `${exports.NS}field.${exports.EARLIER}_lines_charge`);
        const lines = { ...member.target.lines };
        delete lines.total;
        return { ...member, target: { ...member.target, lines } };
    }, false);
    return at;
}

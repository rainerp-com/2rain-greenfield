"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.customerRateRelease = exports.customerRateAuthored = exports.TOTAL_DUE = exports.HOUR_AMOUNT = exports.RATE_NUMBER = exports.SHEET_RATE = exports.SHEET_TOTAL = exports.STATEMENT = exports.HOURS = exports.SHEET = exports.OWN_RATE_FIELD = exports.SOLD_AT = exports.LIST_RATE = exports.CUSTOMER_RATE = exports.LIST_PRICE = exports.OWN_RATE = exports.PRICE_LIST = void 0;
exports.customerRateButton = customerRateButton;
/**
 * EXT-FIELDS-1: a customer's own hourly rate, kept as money on the built-in
 * customer record, on the application of `time-billing-fixture.ts`. Every
 * change is one the Customize form or the assistant drafts.
 *
 * - Customers get "Own hourly rate" (money, always CAD), empty by default.
 * - "Price lists" (owner-built, one company's) hold "Hourly price" in CAD.
 * - A call links to its customer and to a price list. "Customer rate" and
 *   "List rate" copy the two; "Hour sold at" is the customer's own rate, else
 *   the list's. The button bills clocked time at "Hour sold at".
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const time_billing_fixture_js_1 = require("./time-billing-fixture.js");
const NS = 'northstar.app';
const entity = (local) => `${NS}:entity.${local}`;
const relation = (local) => `${NS}:relation.${local}`;
const field = (local) => `${NS}:field.${local}`;
exports.PRICE_LIST = 'custom_price_lists';
exports.OWN_RATE = field('custom_party_own_hourly_rate');
exports.LIST_PRICE = field(`${exports.PRICE_LIST}_hourly_price`);
exports.CUSTOMER_RATE = field(`${time_billing_fixture_js_1.CALL}_customer_rate`);
exports.LIST_RATE = field(`${time_billing_fixture_js_1.CALL}_list_rate`);
exports.SOLD_AT = field(`${time_billing_fixture_js_1.CALL}_hour_sold_at`);
const cad = (label) => ({
    label,
    type: 'money',
    currency: { kind: 'fixed', code: 'CAD' },
});
const set = (patches) => ({ kind: 'changeSet', patches });
const calculated = (fieldId, expression, rest = {}, on = time_billing_fixture_js_1.CALL) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: entity(on),
    value: { kind: 'derived', fieldId, expression, ...rest },
});
const linked = (link, fieldId) => ({
    kind: 'path',
    relationIds: [relation(`${time_billing_fixture_js_1.CALL}_${link}`)],
    fieldId,
});
const read = (fieldId) => ({ kind: 'field', fieldId });
exports.OWN_RATE_FIELD = {
    kind: 'addField',
    entity: entity('party'),
    field: cad('Own hourly rate'),
};
const BEFORE_BUTTON = [
    () => exports.OWN_RATE_FIELD,
    () => set([
        {
            kind: 'addRecordType',
            label: 'Price lists',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                cad('Hourly price'),
            ],
        },
        {
            kind: 'addLink',
            entity: entity(time_billing_fixture_js_1.CALL),
            label: 'Price list',
            target: entity(exports.PRICE_LIST),
        },
        ...['Customer rate', 'List rate', 'Hour sold at'].map((label) => ({
            kind: 'addField',
            entity: entity(time_billing_fixture_js_1.CALL),
            field: cad(label),
        })),
    ]),
    () => set([
        calculated(exports.CUSTOMER_RATE, linked('customer', exports.OWN_RATE)),
        calculated(exports.LIST_RATE, linked('price_list', exports.LIST_PRICE)),
        // No rate of their own reads as -1, so an agreed 0.00 stays 0.00.
        calculated(exports.SOLD_AT, {
            kind: 'conditional',
            when: {
                kind: 'compare',
                operator: 'greaterThanOrEqual',
                left: read(exports.CUSTOMER_RATE),
                right: { kind: 'decimalLiteral', value: '0' },
            },
            then: read(exports.CUSTOMER_RATE),
            else: read(exports.LIST_RATE),
        }, { absentAs: [{ fieldId: exports.CUSTOMER_RATE, value: '-1' }] }),
    ]),
];
exports.SHEET = 'custom_day_sheets';
exports.HOURS = `${exports.SHEET}_lines`;
exports.STATEMENT = 'custom_statements';
exports.SHEET_TOTAL = field(`${exports.SHEET}_sheet_total`);
exports.SHEET_RATE = field(`${exports.SHEET}_rate`);
exports.RATE_NUMBER = field(`${exports.SHEET}_rate_number`);
exports.HOUR_AMOUNT = field(`${exports.HOURS}_amount`);
exports.TOTAL_DUE = field(`${exports.STATEMENT}_total_due`);
/**
 * Review round 1, B1: the rate reaches a day sheet, its lines, a stored total
 * of the lines, and a statement through a button. The binder refuses the two
 * short ways (lines that read a customer of their own cannot be totalled, and
 * a line reads no money of its sheet), so the sheet makes a number of it: the
 * rate divided by one dollar.
 */
const CARRIERS = [
    () => set([
        {
            kind: 'addRecordType',
            label: 'Day sheets',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                cad('Rate'),
                cad('Dollar'),
                { label: 'Rate number', type: 'decimal', scale: 2 },
                { label: 'Sheet total', type: 'decimal', scale: 2 },
            ],
        },
        {
            kind: 'addLineTable',
            entity: entity(exports.SHEET),
            label: 'Hours',
            fields: [
                { label: 'Note', type: 'text' },
                { label: 'Quantity', type: 'decimal', scale: 2 },
                { label: 'Amount', type: 'decimal', scale: 2 },
            ],
        },
        {
            kind: 'addLink',
            entity: entity(exports.SHEET),
            label: 'Customer',
            target: entity('party'),
        },
        {
            kind: 'addRecordType',
            label: 'Statements',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Total due', type: 'decimal', scale: 2 },
            ],
        },
        {
            kind: 'addLink',
            entity: entity(exports.STATEMENT),
            label: 'Sheet',
            target: entity(exports.SHEET),
        },
    ]),
    () => set([
        calculated(exports.SHEET_RATE, {
            kind: 'path',
            relationIds: [relation(`${exports.SHEET}_customer`)],
            fieldId: exports.OWN_RATE,
        }, {}, exports.SHEET),
        calculated(exports.RATE_NUMBER, {
            kind: 'arithmetic',
            operator: 'divide',
            left: read(exports.SHEET_RATE),
            right: read(field(`${exports.SHEET}_dollar`)),
        }, {}, exports.SHEET),
        calculated(exports.HOUR_AMOUNT, {
            kind: 'arithmetic',
            operator: 'multiply',
            left: read(field(`${exports.HOURS}_quantity`)),
            right: {
                kind: 'path',
                relationIds: [relation(`${exports.HOURS}_parent`)],
                fieldId: exports.RATE_NUMBER,
            },
        }, {}, exports.HOURS),
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: entity(exports.SHEET),
            value: {
                kind: 'total',
                label: 'Hours total',
                relationId: relation(`${exports.HOURS}_parent`),
                aggregandFieldId: exports.HOUR_AMOUNT,
            },
        },
        calculated(exports.SHEET_TOTAL, { kind: 'value', label: 'Hours total' }, {}, exports.SHEET),
    ]),
    () => ({
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Make statement',
        source: entity(exports.SHEET),
        target: {
            kind: 'create',
            entity: entity(exports.STATEMENT),
            backLink: relation(`${exports.STATEMENT}_sheet`),
            header: [
                { from: field(`${exports.SHEET}_name`), to: field(`${exports.STATEMENT}_name`) },
                { from: exports.SHEET_TOTAL, to: exports.TOTAL_DUE },
            ],
            repeat: 'once',
        },
    }),
];
/** The button that bills the calls' time, always in CAD, at `rate`. */
function customerRateButton(authored, rate) {
    const targets = (0, index_js_1.timeBillingTargets)(authored).filter((t) => t.mapping.startsWith(`["${entity(time_billing_fixture_js_1.CALL)}","${entity(time_billing_fixture_js_1.BILL)}"`) &&
        t.description.endsWith('always CAD'));
    strict_1.default.equal(targets.length, 1, 'one way to bill a rate kept in CAD');
    const choice = targets[0].rates.find((r) => r.label === rate);
    strict_1.default.ok(choice, `${rate} is not offered as a selling rate`);
    return (0, index_js_1.draftTimeBilling)(targets, 'Bill time', {
        mapping: targets[0].mapping,
        rate: choice.id,
        rounding: 'exact',
        detail: 'total',
    });
}
const customerRateAuthored = (withButton = true) => (0, time_billing_fixture_js_1.timeBillingAuthored)(time_billing_fixture_js_1.BEFORE_BUTTONS, [
    ...BEFORE_BUTTON,
    ...(withButton
        ? [
            (authored) => customerRateButton(authored, 'Hour sold at of the Calls'),
            ...CARRIERS,
        ]
        : []),
]).authored;
exports.customerRateAuthored = customerRateAuthored;
const customerRateRelease = () => (0, time_billing_fixture_js_1.releaseOf)((0, exports.customerRateAuthored)());
exports.customerRateRelease = customerRateRelease;

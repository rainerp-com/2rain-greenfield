"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MARK_UP_RULES = exports.MARK_UP_STAGES = exports.MARK_UP_TYPES = exports.delivery = exports.travel = exports.banded = exports.plus25 = exports.orderedCost = exports.beside = exports.TABLE = exports.LOOSE_CURRENCY_TYPES = exports.LONG = exports.ORDERED = exports.ORDERS = exports.DELIVERIES = exports.HIRES = exports.COSTS = exports.JOBS = exports.relation = exports.field = exports.entity = exports.changeSet = exports.BANDS = void 0;
/**
 * MARKUP-1: a price made of a cost that stands on the line itself, in two
 * trades. A workshop bills outside work, travel and freight on a job; a hire
 * yard bills what a carrier asks for a delivery. Test words only: no runtime
 * code knows them. All numbers are invented.
 */
const record_field_js_1 = require("../../packages/canonical-model/src/record-field.js");
const starting_values_fixture_js_1 = require("./starting-values-fixture.js");
Object.defineProperty(exports, "BANDS", { enumerable: true, get: function () { return starting_values_fixture_js_1.BANDS; } });
Object.defineProperty(exports, "changeSet", { enumerable: true, get: function () { return starting_values_fixture_js_1.changeSet; } });
Object.defineProperty(exports, "entity", { enumerable: true, get: function () { return starting_values_fixture_js_1.entity; } });
Object.defineProperty(exports, "field", { enumerable: true, get: function () { return starting_values_fixture_js_1.field; } });
Object.defineProperty(exports, "relation", { enumerable: true, get: function () { return starting_values_fixture_js_1.relation; } });
exports.JOBS = 'custom_repairs';
exports.COSTS = `${exports.JOBS}_lines`;
exports.HIRES = 'custom_hires';
exports.DELIVERIES = `${exports.HIRES}_lines`;
exports.ORDERS = 'custom_work_orders';
exports.ORDERED = `${exports.ORDERS}_lines`;
/** As long as a company may name a field: 80 characters. */
exports.LONG = 'What the haulier asks for all of the way to the site and back again, before tax';
const named = { label: 'Name', type: 'text', required: true };
const decimal = (label) => ({ label, type: 'decimal', scale: 2 });
const cad = (label) => ({
    label,
    type: 'money',
    currency: { kind: 'fixed', code: 'CAD' },
});
/** In the currency its own job, hire or order names. */
const money = (label, of) => ({
    label,
    type: 'money',
    currency: { kind: 'stored', fieldId: (0, starting_values_fixture_js_1.field)(`${of}_currency`) },
});
const type = (label, fields) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [named, ...fields],
});
const lines = (of, label, fields) => ({
    kind: 'addLineTable',
    entity: (0, starting_values_fixture_js_1.entity)(of),
    label,
    fields: [{ label: 'What', type: 'text', required: true }, ...fields],
});
const currency = { label: 'Currency', type: 'currency', required: true };
/** Before the currency of a repair is fixed at its creation. */
exports.LOOSE_CURRENCY_TYPES = [
    (0, starting_values_fixture_js_1.changeSet)([
        type('Repairs', [currency, decimal('Distance')]),
        type('Hires', [currency]),
        type('Work orders', [currency]),
        type('Markups', [cad('Cost up to'), decimal('Percent')]),
    ]),
    (0, starting_values_fixture_js_1.changeSet)([
        lines(exports.ORDERS, 'Lines', [money('Amount', exports.ORDERS)]),
        lines(exports.JOBS, 'Other costs', [
            cad('Rate'),
            cad('Worked out'),
            cad('Lowest'),
            money('Cost', exports.JOBS),
            money('Price', exports.JOBS),
            money('Banded price', exports.JOBS),
            money('Travel price', exports.JOBS),
            cad('Cost each'),
            cad('Price each'),
            decimal('Count'),
            cad('Comes to'),
            cad(exports.LONG),
            cad('Long price'),
        ]),
        lines(exports.HIRES, 'Deliveries', [
            money('Carrier asks', exports.HIRES),
            money('Charge', exports.HIRES),
        ]),
    ]),
    {
        kind: 'addLink',
        entity: (0, starting_values_fixture_js_1.entity)(exports.COSTS),
        target: (0, starting_values_fixture_js_1.entity)(exports.ORDERED),
        label: 'Ordered as',
        required: false,
    },
];
const TYPES = [
    ...exports.LOOSE_CURRENCY_TYPES,
    {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: (0, starting_values_fixture_js_1.entity)(exports.JOBS),
        value: { kind: 'createOnly', fieldId: (0, starting_values_fixture_js_1.field)(`${exports.JOBS}_currency`) },
    },
];
exports.TABLE = [
    (0, starting_values_fixture_js_1.entity)(starting_values_fixture_js_1.BANDS),
    (0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.BANDS}_cost_up_to`),
    (0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.BANDS}_percent`),
].join(' ');
const longId = (0, starting_values_fixture_js_1.field)(`${exports.COSTS}_${(0, record_field_js_1.slug)(exports.LONG)}`);
const starts = (on, name, from, more = {}) => ({
    kind: 'declareStartingValue',
    entity: (0, starting_values_fixture_js_1.entity)(on),
    fieldId: (0, starting_values_fixture_js_1.field)(`${on}_${name}`),
    from,
    ...more,
});
const beside = (on, name) => `this ${(0, starting_values_fixture_js_1.field)(`${on}_${name}`)}`;
exports.beside = beside;
/** What the cost is, where it was ordered. */
exports.orderedCost = starts(exports.COSTS, 'cost', `${(0, starting_values_fixture_js_1.relation)(`${exports.COSTS}_ordered_as`)} ${(0, starting_values_fixture_js_1.field)(`${exports.ORDERED}_amount`)}`);
exports.plus25 = starts(exports.COSTS, 'price', (0, exports.beside)(exports.COSTS, 'cost'), {
    percent: '25',
});
exports.banded = starts(exports.COSTS, 'banded_price', (0, exports.beside)(exports.COSTS, 'cost'), {
    markUp: exports.TABLE,
});
/** 48 km x 0.65: a cost the line works out; how far it is stands on the job. */
const WORKED_OUT = {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: (0, starting_values_fixture_js_1.entity)(exports.COSTS),
    value: {
        kind: 'derived',
        fieldId: (0, starting_values_fixture_js_1.field)(`${exports.COSTS}_worked_out`),
        expression: {
            kind: 'arithmetic',
            operator: 'multiply',
            left: { kind: 'field', fieldId: (0, starting_values_fixture_js_1.field)(`${exports.COSTS}_rate`) },
            right: {
                kind: 'path',
                relationIds: [(0, starting_values_fixture_js_1.relation)(`${exports.COSTS}_parent`)],
                fieldId: (0, starting_values_fixture_js_1.field)(`${exports.JOBS}_distance`),
            },
        },
    },
};
/** 100 holes at 0.33 each: the price of one is rounded, then multiplied. */
const each = starts(exports.COSTS, 'price_each', (0, exports.beside)(exports.COSTS, 'cost_each'), {
    percent: '25',
});
const COMES_TO = {
    ...WORKED_OUT,
    value: {
        kind: 'derived',
        fieldId: (0, starting_values_fixture_js_1.field)(`${exports.COSTS}_comes_to`),
        expression: {
            kind: 'arithmetic',
            operator: 'multiply',
            left: { kind: 'field', fieldId: (0, starting_values_fixture_js_1.field)(`${exports.COSTS}_price_each`) },
            right: { kind: 'field', fieldId: (0, starting_values_fixture_js_1.field)(`${exports.COSTS}_count`) },
        },
    },
};
const LONG_COST = {
    ...WORKED_OUT,
    value: { ...WORKED_OUT.value, fieldId: longId },
};
const longPrice = starts(exports.COSTS, 'long_price', `this ${longId}`, {
    percent: '25',
});
exports.travel = starts(exports.COSTS, 'travel_price', (0, exports.beside)(exports.COSTS, 'worked_out'), { percent: '30', atLeast: (0, exports.beside)(exports.COSTS, 'lowest') });
exports.delivery = starts(exports.DELIVERIES, 'charge', (0, exports.beside)(exports.DELIVERIES, 'carrier_asks'), { percent: '10' });
/** What is agreed is changed only with a yes. */
const AGREED = [
    {
        kind: 'declareLifecycle',
        entity: (0, starting_values_fixture_js_1.entity)(exports.JOBS),
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Agreed', role: 'inProgress' }],
        transitions: [{ label: 'Agree', from: 'Open', to: 'Agreed' }],
    },
    {
        kind: 'requireApproval',
        entity: (0, starting_values_fixture_js_1.entity)(exports.COSTS),
        changes: true,
        whileIn: ['Agreed'],
        requesterMayDecide: true,
    },
];
const step = (name, one) => ({ name, draft: () => one });
exports.MARK_UP_TYPES = TYPES.map((one, at) => step(`Types ${String(at + 1)}`, one));
exports.MARK_UP_STAGES = AGREED.map((one) => step(one.kind, one));
exports.MARK_UP_RULES = [
    step('What the distance costs', WORKED_OUT),
    step('Outside work costs what was ordered', exports.orderedCost),
    step('Outside work sells at its cost plus 25 %', exports.plus25),
    step('or at the mark-up of the table', exports.banded),
    step('Travel sells at its cost plus 30 %', exports.travel),
    step('One of many sells at its cost plus 25 %', each),
    step('What many of them come to', COMES_TO),
    step('A cost with a long name', LONG_COST),
    step('and its price', longPrice),
    step('A delivery is charged at 10 % more than the carrier asks', exports.delivery),
];

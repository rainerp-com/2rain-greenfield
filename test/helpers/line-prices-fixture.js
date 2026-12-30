"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PRICE_RULES = exports.buyPrice = exports.partPrice = exports.orderPrice = exports.PRICE_SETUP = exports.worksOut = exports.cad = exports.SUPPLIER_PRICES = exports.BUY_LINES = exports.BUYS = exports.PARTS = exports.REPAIRS = exports.LINES = exports.ORDERS = exports.relation = exports.field = exports.entity = exports.changeSet = void 0;
/**
 * PRICE-LIST-ANY-1: two trades whose lines start from a price. A wholesaler's
 * orders name their currency and their day; a repair shop's parts are always in
 * CAD and priced on the day they are added. Test words only: no runtime code
 * knows them. All numbers are invented.
 */
const starting_values_fixture_js_1 = require("./starting-values-fixture.js");
Object.defineProperty(exports, "changeSet", { enumerable: true, get: function () { return starting_values_fixture_js_1.changeSet; } });
Object.defineProperty(exports, "entity", { enumerable: true, get: function () { return starting_values_fixture_js_1.entity; } });
Object.defineProperty(exports, "field", { enumerable: true, get: function () { return starting_values_fixture_js_1.field; } });
Object.defineProperty(exports, "relation", { enumerable: true, get: function () { return starting_values_fixture_js_1.relation; } });
exports.ORDERS = 'custom_orders';
exports.LINES = `${exports.ORDERS}_lines`;
exports.REPAIRS = 'custom_repairs';
exports.PARTS = `${exports.REPAIRS}_lines`;
exports.BUYS = 'custom_buys';
exports.BUY_LINES = `${exports.BUYS}_lines`;
exports.SUPPLIER_PRICES = 'custom_supplier_prices';
const named = { label: 'Name', type: 'text', required: true };
const cad = (label) => ({
    label,
    type: 'money',
    currency: { kind: 'fixed', code: 'CAD' },
});
exports.cad = cad;
const inOwn = (label, of) => ({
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
const link = (of, to, label) => ({
    kind: 'addLink',
    entity: (0, starting_values_fixture_js_1.entity)(of),
    target: (0, starting_values_fixture_js_1.entity)(to),
    label,
    required: false,
});
const count = (label) => ({ label, type: 'decimal', scale: 2 });
const table = (of, label, fields) => ({
    kind: 'addLineTable',
    entity: (0, starting_values_fixture_js_1.entity)(of),
    label,
    fields: [{ label: 'What', type: 'text' }, ...fields],
});
const fixedAtCreation = (of) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: (0, starting_values_fixture_js_1.entity)(of),
    value: { kind: 'createOnly', fieldId: (0, starting_values_fixture_js_1.field)(`${of}_currency`) },
});
/** Quantity times price, on a field that a person typed until then. */
const worksOut = (of, quantity = 'quantity', more = {}) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: (0, starting_values_fixture_js_1.entity)(of),
    value: {
        kind: 'derived',
        fieldId: (0, starting_values_fixture_js_1.field)(`${of}_amount`),
        expression: {
            kind: 'arithmetic',
            operator: 'multiply',
            left: { kind: 'field', fieldId: (0, starting_values_fixture_js_1.field)(`${of}_${quantity}`) },
            right: { kind: 'field', fieldId: (0, starting_values_fixture_js_1.field)(`${of}_price`) },
        },
        ...more,
    },
});
exports.worksOut = worksOut;
const CURRENCY = { label: 'Currency', type: 'currency', required: true };
const step = (name, patch) => ({ name, draft: () => patch });
/** The types as they are there, live, before any price is looked up. The
 * amount of an order's line must be typed. */
exports.PRICE_SETUP = [
    step('Orders, repairs and buying', (0, starting_values_fixture_js_1.changeSet)([
        type('Orders', [CURRENCY, { label: 'Order date', type: 'date' }]),
        type('Buys', [CURRENCY, { label: 'Order date', type: 'date' }]),
        type('Repairs', []),
        fixedAtCreation(exports.BUYS),
        link(exports.ORDERS, 'party', 'Customer'),
        link(exports.BUYS, 'party', 'Supplier'),
        link(exports.REPAIRS, 'party', 'Customer'),
    ])),
    step('Their lines', (0, starting_values_fixture_js_1.changeSet)([
        table(exports.ORDERS, 'Lines', [
            count('Quantity'),
            { label: 'Unit', type: 'text' },
            { ...inOwn('Price', exports.ORDERS), required: true },
            { ...inOwn('Amount', exports.ORDERS), required: true },
        ]),
        table(exports.BUYS, 'Lines', [
            count('Quantity'),
            inOwn('Price', exports.BUYS),
            inOwn('Amount', exports.BUYS),
        ]),
        table(exports.REPAIRS, 'Lines', [count('Quantity'), (0, exports.cad)('Price'), (0, exports.cad)('Amount')]),
        link(exports.LINES, 'item', 'Item'),
        link(exports.BUY_LINES, 'item', 'Item'),
        link(exports.PARTS, 'item', 'Part'),
    ])),
    step('What bought lines come to', (0, exports.worksOut)(exports.BUY_LINES)),
];
exports.orderPrice = {
    kind: 'declareStartingValue',
    entity: (0, starting_values_fixture_js_1.entity)(exports.LINES),
    fieldId: (0, starting_values_fixture_js_1.field)(`${exports.LINES}_price`),
    from: `priceLists ${(0, starting_values_fixture_js_1.relation)(`${exports.LINES}_item`)}`,
    quantityField: (0, starting_values_fixture_js_1.field)(`${exports.LINES}_quantity`),
    whose: (0, starting_values_fixture_js_1.relation)(`${exports.ORDERS}_customer`),
    day: (0, starting_values_fixture_js_1.field)(`${exports.ORDERS}_order_date`),
};
exports.partPrice = {
    kind: 'declareStartingValue',
    entity: (0, starting_values_fixture_js_1.entity)(exports.PARTS),
    fieldId: (0, starting_values_fixture_js_1.field)(`${exports.PARTS}_price`),
    from: `priceLists ${(0, starting_values_fixture_js_1.relation)(`${exports.PARTS}_part`)}`,
    quantityField: (0, starting_values_fixture_js_1.field)(`${exports.PARTS}_quantity`),
    whose: (0, starting_values_fixture_js_1.relation)(`${exports.REPAIRS}_customer`),
    day: 'today',
};
exports.buyPrice = {
    kind: 'declareStartingValue',
    entity: (0, starting_values_fixture_js_1.entity)(exports.BUY_LINES),
    fieldId: (0, starting_values_fixture_js_1.field)(`${exports.BUY_LINES}_price`),
    from: `supplierPrices ${(0, starting_values_fixture_js_1.relation)(`${exports.BUY_LINES}_item`)}`,
    quantityField: (0, starting_values_fixture_js_1.field)(`${exports.BUY_LINES}_quantity`),
    whose: (0, starting_values_fixture_js_1.relation)(`${exports.BUYS}_supplier`),
    day: (0, starting_values_fixture_js_1.field)(`${exports.BUYS}_order_date`),
};
exports.PRICE_RULES = [
    step('A line starts from the price lists', exports.orderPrice),
    step('What an order line comes to', (0, exports.worksOut)(exports.LINES, 'quantity', { savedRecords: 'keep' })),
    step('A part and a bought line too', (0, starting_values_fixture_js_1.changeSet)([
        exports.partPrice,
        exports.buyPrice,
        (0, exports.worksOut)(exports.PARTS, 'quantity', { savedRecords: 'keep' }),
    ])),
];

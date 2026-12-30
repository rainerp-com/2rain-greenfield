"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AMOUNT_WORKED_OUT = exports.SUPPLIER_PRICED = exports.withBuying = exports.withoutBuying = exports.orderTypeChange = exports.EXPECTED = exports.EXPECTED_FIELD = exports.BUYING = void 0;
exports.ordersInAnyStage = ordersInAnyStage;
const index_js_1 = require("../../packages/customization/src/index.js");
const customization_fixture_js_1 = require("./customization-fixture.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
/**
 * BUY-FROM-LIST-1: orders whose lines count as on order, made on the
 * Builder's own form, and the change that lets the Buying worklist order into
 * them. The names are test cases only. No database is needed here.
 */
exports.BUYING = Object.freeze({
    kind: 'declareBuyingOrders',
    entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER),
    ordering: 'fromList',
    supplier: (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.ORDER}_supplier`),
    price: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_lines_unit_rate`),
    lineAmount: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_lines_amount`),
});
/** A day the order is expected on, which its form does not start with. */
exports.EXPECTED_FIELD = {
    kind: 'addField',
    entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER),
    field: { label: 'Expected on', type: 'date' },
};
exports.EXPECTED = (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_expected_on`);
/** The change that makes the orders, as one saved change. */
const orderTypeChange = () => (0, part_for_record_designs_js_1.orderDraft)(customization_fixture_js_1.firstPartyAuthored);
exports.orderTypeChange = orderTypeChange;
const withoutBuying = (application = customization_fixture_js_1.firstPartyAuthored) => (0, part_for_record_designs_js_1.withOrders)(application);
exports.withoutBuying = withoutBuying;
const withBuying = (application) => (0, part_for_record_designs_js_1.changed)((0, part_for_record_designs_js_1.changed)((0, exports.withoutBuying)(application), exports.EXPECTED_FIELD), {
    ...exports.BUYING,
    expected: exports.EXPECTED,
});
exports.withBuying = withBuying;
/**
 * The same orders, whose owner can also cancel and refuse a draft, take a
 * cancelled one up again and send an open one back; and arrivals that may be
 * entered in any unit, which bring the lists of units and conversions.
 */
function ordersInAnyStage() {
    const orders = (0, part_for_record_designs_js_1.changed)(customization_fixture_js_1.firstPartyAuthored, (0, exports.orderTypeChange)());
    const staged = (0, part_for_record_designs_js_1.changed)(orders, {
        kind: 'extendLifecycle',
        entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER),
        states: [{ label: 'Refused', role: 'attention' }],
        transitions: [
            {
                label: 'Cancel draft',
                from: 'Draft',
                to: 'Cancelled',
                cancels: true,
            },
            { label: 'Reopen', from: 'Cancelled', to: 'Draft' },
            { label: 'Send back', from: 'Open', to: 'Draft' },
            { label: 'Refuse', from: 'Draft', to: 'Refused' },
        ],
    });
    return (0, part_for_record_designs_js_1.changed)(staged, (0, index_js_1.draftLinkedDocument)(staged, (0, part_for_record_designs_js_1.entity)('location'), 'Arrivals', 'exactDecimal', {
        linesLabel: 'Entries',
        valueLabel: 'Arrived',
        headerReference: { label: 'Source', target: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER) },
        reference: { label: 'Product', target: (0, part_for_record_designs_js_1.entity)('item') },
        stock: 'receiveAgainstSupplyWithCost',
        enteredUnits: true,
    }));
}
/** PRICE-LIST-ANY-1: the price of one starts from what the supplier asks, else
 * from the last price paid; the line works its amount out itself. */
exports.SUPPLIER_PRICED = {
    kind: 'changeSet',
    patches: [
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER),
            value: { kind: 'createOnly', fieldId: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_currency`) },
        },
        {
            kind: 'declareStartingValue',
            entity: (0, part_for_record_designs_js_1.entity)(`${part_for_record_designs_js_1.ORDER}_lines`),
            fieldId: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_lines_unit_rate`),
            from: `supplierPrices ${(0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.ORDER}_lines_product`)}`,
            quantityField: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_lines_requested`),
            whose: (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.ORDER}_supplier`),
            day: 'today',
            lastPrice: 'yes',
        },
    ],
};
exports.AMOUNT_WORKED_OUT = {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: (0, part_for_record_designs_js_1.entity)(`${part_for_record_designs_js_1.ORDER}_lines`),
    value: {
        kind: 'derived',
        fieldId: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_lines_amount`),
        expression: {
            kind: 'arithmetic',
            operator: 'multiply',
            left: { kind: 'field', fieldId: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_lines_requested`) },
            right: { kind: 'field', fieldId: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_lines_unit_rate`) },
        },
    },
};

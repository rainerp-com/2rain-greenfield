"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.withPlan = exports.planBase = exports.withoutPlan = exports.KEEPING = exports.PLANNING_DAYS = exports.PLANNING = exports.NEEDED_ON = exports.DUE = exports.LIST = exports.SALE = void 0;
const customization_fixture_js_1 = require("./customization-fixture.js");
const buying_orders_js_1 = require("./buying-orders.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const structure_fixture_js_1 = require("./structure-fixture.js");
/**
 * MADE-PLAN-1: a business that makes things: customers' orders ("Client orders"),
 * records that make an item from parts ("Jobs"), parts lists inside each other,
 * and orders to suppliers. Built by the Builder's own forms; the names are test
 * cases only. No database is needed here.
 */
exports.SALE = 'custom_client_orders';
exports.LIST = 'custom_parts_list';
exports.DUE = (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.JOB}_ready_by`);
exports.NEEDED_ON = (0, part_for_record_designs_js_1.field)(`${exports.SALE}_needed_on`);
exports.PLANNING = Object.freeze({
    kind: 'declareMadePlan',
    entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
    planning: 'fromOrders',
    makes: (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_makes`),
    quantity: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.JOB}_how_many`),
});
exports.PLANNING_DAYS = Object.freeze({
    ...exports.PLANNING,
    due: exports.DUE,
    neededOn: exports.NEEDED_ON,
});
/** Part 2: a job keeps what it was planned to cost when it is opened. */
exports.KEEPING = Object.freeze({
    kind: 'declareCostPlan',
    entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
    keeping: 'whenOpened',
    stage: `${part_for_record_designs_js_1.ns}state.${part_for_record_designs_js_1.JOB}_open`,
});
const day = (type, label) => ({
    kind: 'addField',
    entity: (0, part_for_record_designs_js_1.entity)(type),
    field: { label, type: 'date' },
});
const product = { label: 'Product', target: (0, part_for_record_designs_js_1.entity)('item') };
const lined = (label, document) => (authored) => (0, index_js_1.draftLinkedDocument)(authored, (0, part_for_record_designs_js_1.entity)('location'), label, 'exactDecimal', document);
/** Each change, made on what the changes before it left. */
const STEPS = [
    // Jobs take their parts at cost, so what brings goods in comes first.
    part_for_record_designs_js_1.orderDraft,
    lined('Arrivals', {
        linesLabel: 'Entries',
        valueLabel: 'Arrived',
        headerReference: { label: 'Source', target: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER) },
        reference: product,
        stock: 'receiveAgainstSupplyWithCost',
    }),
    lined('Jobs', {
        linesLabel: 'Parts',
        valueLabel: 'Needed',
        reference: product,
        stock: 'demandAndTakeWithCost',
        recordCost: true,
    }),
    {
        kind: 'addLink',
        entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
        label: 'Makes',
        target: (0, part_for_record_designs_js_1.entity)('item'),
    },
    {
        kind: 'addField',
        entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
        field: { label: 'How many', type: 'decimal', scale: 2 },
    },
    day(part_for_record_designs_js_1.JOB, 'Ready by'),
    buying_orders_js_1.EXPECTED_FIELD,
    { ...buying_orders_js_1.BUYING, expected: buying_orders_js_1.EXPECTED },
    (0, structure_fixture_js_1.listChange)(),
    {
        kind: 'addField',
        entity: (0, part_for_record_designs_js_1.entity)(exports.LIST),
        field: { label: 'Usual one', type: 'yesNo' },
    },
    (0, structure_fixture_js_1.structureMember)({ isDefault: (0, part_for_record_designs_js_1.field)(`${exports.LIST}_usual_one`) }),
    { kind: 'addLink', entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB), label: 'List', target: (0, part_for_record_designs_js_1.entity)(exports.LIST) },
    lined('Client orders', {
        linesLabel: 'Goods',
        valueLabel: 'Sold',
        headerReference: { label: 'Customer', target: (0, part_for_record_designs_js_1.entity)('party') },
        reference: product,
        stock: 'demand',
    }),
    day(exports.SALE, 'Needed on'),
];
function built(application) {
    let authored = application;
    const patches = [];
    for (const step of STEPS) {
        const patch = typeof step === 'function' ? step(authored) : step;
        if (!patch)
            throw new Error(`step ${String(patches.length)} drafts nothing`);
        patches.push(patch);
        authored = (0, part_for_record_designs_js_1.changed)(authored, patch);
    }
    return { authored, patches };
}
/** Everything the plan stands on, without the plan. */
const withoutPlan = (application = customization_fixture_js_1.firstPartyAuthored) => built(application).authored;
exports.withoutPlan = withoutPlan;
/** The same, change by change. */
const planBase = () => built(customization_fixture_js_1.firstPartyAuthored).patches;
exports.planBase = planBase;
const withPlan = (application) => (0, part_for_record_designs_js_1.changed)((0, exports.withoutPlan)(application), exports.PLANNING_DAYS);
exports.withPlan = withPlan;

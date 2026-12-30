"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.YARD_COST = exports.YARD_PLAN = exports.REPAIR = exports.KIT = void 0;
exports.yardDesign = yardDesign;
const index_js_1 = require("../../packages/customization/src/index.js");
const made_plan_js_1 = require("./made-plan.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
/**
 * MADE-PLAN-1, the second trade: a rental yard that puts kits together for its
 * own fleet from things it buys. Its record has its own words, its lines their
 * own unit, and its lifecycle a stage nobody gave a meaning, one with a mark
 * and a shortcut past both. Names are test cases only.
 */
exports.KIT = 'custom_kit_builds';
exports.REPAIR = 'custom_repairs';
exports.YARD_PLAN = {
    kind: 'declareMadePlan',
    entity: (0, part_for_record_designs_js_1.entity)(exports.KIT),
    planning: 'fromOrders',
    makes: (0, part_for_record_designs_js_1.relation)(`${exports.KIT}_kit`),
    quantity: (0, part_for_record_designs_js_1.field)(`${exports.KIT}_sets`),
    due: (0, part_for_record_designs_js_1.field)(`${exports.KIT}_ready_on`),
    neededOn: made_plan_js_1.NEEDED_ON,
};
exports.YARD_COST = {
    kind: 'declareCostPlan',
    entity: (0, part_for_record_designs_js_1.entity)(exports.KIT),
    keeping: 'whenOpened',
    stage: `${part_for_record_designs_js_1.ns}state.${exports.KIT}_open`,
};
/** Records whose lines take stock at cost and have a field called "Unit". The
 * Builder's form names no unit of the stock; `named` says that this is it. */
const taking = (label, linesLabel, named) => function draft(authored) {
    const change = (0, index_js_1.draftLinkedDocument)(authored, (0, part_for_record_designs_js_1.entity)('location'), label, 'exactDecimal', {
        linesLabel,
        valueLabel: 'Count',
        columns: [{ label: 'Unit', format: 'shortCode' }],
        reference: { label: 'Product', target: (0, part_for_record_designs_js_1.entity)('item') },
        stock: 'demandAndTakeWithCost',
        recordCost: true,
    });
    return {
        ...change,
        patches: change.patches.flatMap((one) => named && one.kind === 'declareLineStock'
            ? [{ ...one, unit: (0, part_for_record_designs_js_1.field)(`${exports.KIT}_lines_unit`) }]
            : // The stock lists count four kinds of record; repairs are no fifth.
                !named && one.kind === 'declareItemFlow'
                    ? []
                    : [one]),
    };
};
function yardDesign() {
    const base = (0, made_plan_js_1.withoutPlan)();
    const steps = [
        taking('Kit builds', 'Contents', true),
        // A third trade: a building repairer, whose "Unit" can be a flat.
        taking('Repairs', 'Materials', false),
        () => ({
            kind: 'addLink',
            entity: (0, part_for_record_designs_js_1.entity)(exports.KIT),
            label: 'Kit',
            target: (0, part_for_record_designs_js_1.entity)('item'),
        }),
        () => ({
            kind: 'addField',
            entity: (0, part_for_record_designs_js_1.entity)(exports.KIT),
            field: { label: 'Sets', type: 'number' },
        }),
        () => ({
            kind: 'addField',
            entity: (0, part_for_record_designs_js_1.entity)(exports.KIT),
            field: { label: 'Ready on', type: 'date' },
        }),
        () => ({
            kind: 'extendLifecycle',
            entity: (0, part_for_record_designs_js_1.entity)(exports.KIT),
            states: [{ label: 'Laid out' }, { label: 'Waiting', role: 'inProgress' }],
            transitions: [
                { label: 'Lay out', from: 'Draft', to: 'Laid out' },
                { label: 'Wait', from: 'Laid out', to: 'Waiting' },
                { label: 'Go on', from: 'Waiting', to: 'Open' },
                { label: 'Start', from: 'Laid out', to: 'Open' },
            ],
        }),
        // This owner says that only an open build counts toward stock planning.
        () => ({
            kind: 'declareItemFlow',
            schemaVersion: 'v6',
            label: 'Kit builds',
            direction: 'demand',
            recordType: (0, part_for_record_designs_js_1.entity)(exports.KIT),
            lines: (0, part_for_record_designs_js_1.relation)(`${exports.KIT}_lines_parent`),
            item: (0, part_for_record_designs_js_1.relation)(`${exports.KIT}_lines_product`),
            quantity: (0, part_for_record_designs_js_1.field)(`${exports.KIT}_lines_count`),
            settled: { kind: 'lineStock' },
            states: [`${part_for_record_designs_js_1.ns}state.${exports.KIT}_open`],
        }),
        () => exports.YARD_PLAN,
        () => exports.YARD_COST,
        () => ({
            ...exports.YARD_COST,
            entity: (0, part_for_record_designs_js_1.entity)(exports.REPAIR),
            stage: `${part_for_record_designs_js_1.ns}state.${exports.REPAIR}_open`,
        }),
    ];
    return steps.reduce((authored, step) => (0, part_for_record_designs_js_1.changed)(authored, step(authored)), base);
}

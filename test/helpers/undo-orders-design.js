"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.UNDO = exports.PRESS = void 0;
exports.undoOrdersBase = undoOrdersBase;
exports.undoOrdersChange = undoOrdersChange;
/**
 * BATCH-276, START-UNDO-1 beside ORDERED-PARTS-1: one press on a job orders its
 * parts, and what is ordered counts from that press on, before the order is
 * sent. One yes takes the order back. No database here.
 */
const press_undo_draft_js_1 = require("../../packages/customization/src/press-undo-draft.js");
const ordered_cost_designs_js_1 = require("./ordered-cost-designs.js");
const part_for_record_bills_js_1 = require("./part-for-record-bills.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
exports.PRESS = `${part_for_record_designs_js_1.ns}operation.${ordered_cost_designs_js_1.JOB}_orders_generate`;
exports.UNDO = `${part_for_record_designs_js_1.ns}operation.${ordered_cost_designs_js_1.JOB}_undo_jobs_orders_generate_generate`;
const same = (names) => names.map(([from, to]) => ({
    from: (0, ordered_cost_designs_js_1.field)(`${ordered_cost_designs_js_1.JOB}_lines_${from}`),
    to: (0, ordered_cost_designs_js_1.field)(`${ordered_cost_designs_js_1.ORDER}_lines_${to}`),
}));
const press = {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Order the parts',
    source: (0, ordered_cost_designs_js_1.entity)(ordered_cost_designs_js_1.JOB),
    target: {
        kind: 'create',
        entity: (0, ordered_cost_designs_js_1.entity)(ordered_cost_designs_js_1.ORDER),
        backLink: (0, ordered_cost_designs_js_1.relation)(`${ordered_cost_designs_js_1.ORDER}_job`),
        header: [
            { from: (0, ordered_cost_designs_js_1.field)(`${ordered_cost_designs_js_1.JOB}_name`), to: (0, ordered_cost_designs_js_1.field)(`${ordered_cost_designs_js_1.ORDER}_name`) },
            { from: (0, ordered_cost_designs_js_1.field)(`${ordered_cost_designs_js_1.JOB}_currency`), to: (0, ordered_cost_designs_js_1.field)(`${ordered_cost_designs_js_1.ORDER}_currency`) },
            { from: (0, ordered_cost_designs_js_1.relation)(`${ordered_cost_designs_js_1.JOB}_shop`), to: (0, ordered_cost_designs_js_1.relation)(`${ordered_cost_designs_js_1.ORDER}_supplier`) },
            { from: (0, ordered_cost_designs_js_1.relation)(`${ordered_cost_designs_js_1.JOB}_location`), to: (0, ordered_cost_designs_js_1.relation)(`${ordered_cost_designs_js_1.ORDER}_location`) },
        ],
        lines: {
            from: (0, ordered_cost_designs_js_1.relation)(`${ordered_cost_designs_js_1.JOB}_lines_parent`),
            to: (0, ordered_cost_designs_js_1.relation)(`${ordered_cost_designs_js_1.ORDER}_lines_parent`),
            backLink: (0, ordered_cost_designs_js_1.relation)(ordered_cost_designs_js_1.FOR_JOB),
            map: [
                ...same([
                    ['description', 'description'],
                    ['needed', 'requested'],
                    ['unit', 'unit'],
                    ['rate', 'unit_rate'],
                    ['amount', 'amount'],
                ]),
                {
                    from: (0, ordered_cost_designs_js_1.relation)(`${ordered_cost_designs_js_1.JOB}_lines_product`),
                    to: (0, ordered_cost_designs_js_1.relation)(`${ordered_cost_designs_js_1.ORDER}_lines_product`),
                },
            ],
        },
        repeat: 'once',
    },
};
/** Everything but the way the orders count and the undo. */
function undoOrdersBase() {
    // The parts of a job say in which unit, and at what price, they are ordered.
    const jobs = (0, part_for_record_designs_js_1.withoutOrderingFor)(false, undefined, {
        columns: [
            { label: 'Unit', format: 'shortCode' },
            { label: 'Rate', format: 'exactDecimal' },
            { label: 'Amount', format: 'money' },
        ],
    });
    const ordered = (0, ordered_cost_designs_js_1.changed)(jobs, (0, part_for_record_designs_js_1.orderingChange)(jobs));
    const typed = (0, ordered_cost_designs_js_1.changed)((0, part_for_record_bills_js_1.withCreditAndInvoice)((0, part_for_record_bills_js_1.withBills)(ordered)), {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addLink',
                entity: (0, ordered_cost_designs_js_1.entity)(ordered_cost_designs_js_1.JOB),
                label: 'Shop',
                target: (0, ordered_cost_designs_js_1.entity)('party'),
            },
            {
                kind: 'addLink',
                entity: (0, ordered_cost_designs_js_1.entity)(ordered_cost_designs_js_1.ORDER),
                label: 'Job',
                target: (0, ordered_cost_designs_js_1.entity)(ordered_cost_designs_js_1.JOB),
            },
            {
                kind: 'extendLifecycle',
                entity: (0, ordered_cost_designs_js_1.entity)(ordered_cost_designs_js_1.ORDER),
                states: [],
                transitions: [
                    { label: 'Discard', from: 'Draft', to: 'Cancelled', cancels: true },
                ],
            },
        ],
    });
    return (0, ordered_cost_designs_js_1.changed)(typed, press);
}
/** Ordered from the press on, and the button that takes it back. */
function undoOrdersChange(base) {
    return {
        kind: 'changeSet',
        patches: [
            { ...ordered_cost_designs_js_1.countsForJobs, stages: [(0, ordered_cost_designs_js_1.stage)('draft'), (0, ordered_cost_designs_js_1.stage)('open')] },
            (0, press_undo_draft_js_1.draftPressUndo)((0, press_undo_draft_js_1.pressUndoTargets)(base), 'Undo the order', {
                press: exports.PRESS,
            }),
        ],
    };
}

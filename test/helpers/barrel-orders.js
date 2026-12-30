"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.barrelLine = exports.barrelOrders = exports.ORDER_TOTAL = exports.PLACE_ORDER = exports.PLACE = exports.ORDER_LABEL = exports.ORDER = exports.LINE_TYPE = exports.ORDER_TYPE = void 0;
exports.applicationWithBarrelOrders = applicationWithBarrelOrders;
exports.releaseWithBarrelOrders = releaseWithBarrelOrders;
exports.barrelOrder = barrelOrder;
/**
 * AI-JOIN-1: an order that a company made itself in Customize, for the tests of
 * the AI that placed a built-in one before those went: a supplier, a day, a
 * currency and a reference, lines of so many pieces at a price, what they come
 * to, and "Place order", which only changes its stage. No code knows these
 * words.
 */
const node_crypto_1 = require("node:crypto");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
const monthly_books_designs_js_1 = require("./monthly-books-designs.js");
exports.ORDER_TYPE = 'custom_barrel_order';
exports.LINE_TYPE = `${exports.ORDER_TYPE}_lines`;
exports.ORDER = `${agent_world_js_1.NS}:entity.${exports.ORDER_TYPE}`;
exports.ORDER_LABEL = 'Barrel order';
exports.PLACE = `${exports.ORDER_TYPE}_action_place_order`;
exports.PLACE_ORDER = `${agent_world_js_1.NS}:operation.${exports.PLACE}`;
exports.ORDER_TOTAL = `${agent_world_js_1.NS}:field.${exports.ORDER_TYPE}_total`;
const line = (field) => `${agent_world_js_1.NS}:field.${exports.LINE_TYPE}_${field}`;
const CAD = { kind: 'fixed', code: 'CAD' };
exports.barrelOrders = [
    {
        kind: 'addRecordType',
        label: exports.ORDER_LABEL,
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Reference', type: 'text' },
            { label: 'Day', type: 'date', required: true },
        ],
    },
    {
        kind: 'addLink',
        entity: exports.ORDER,
        label: 'Supplier',
        target: `${agent_world_js_1.NS}:entity.party`,
    },
    {
        kind: 'addLineTable',
        entity: exports.ORDER,
        label: 'Lines',
        fields: [
            { label: 'What', type: 'text' },
            { label: 'Pieces', type: 'decimal', scale: 0, required: true },
            { label: 'Unit price', type: 'money', currency: CAD, required: true },
            { label: 'Amount', type: 'money', currency: CAD },
        ],
    },
    {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: `${agent_world_js_1.NS}:entity.${exports.LINE_TYPE}`,
        value: {
            kind: 'derived',
            fieldId: line('amount'),
            expression: {
                kind: 'arithmetic',
                operator: 'multiply',
                left: { kind: 'field', fieldId: line('pieces') },
                right: { kind: 'field', fieldId: line('unit_price') },
            },
        },
    },
    {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: exports.ORDER,
        value: {
            kind: 'total',
            label: 'Total',
            relationId: `${agent_world_js_1.NS}:relation.${exports.LINE_TYPE}_parent`,
            operator: 'sum',
            aggregandFieldId: line('amount'),
        },
    },
    {
        kind: 'declareLifecycle',
        entity: exports.ORDER,
        initial: 'Draft',
        states: [{ label: 'Draft' }, { label: 'Placed' }],
        transitions: [{ label: 'Place order', from: 'Draft', to: 'Placed' }],
    },
];
/** The shipped application with those orders, for a world to start with. */
function applicationWithBarrelOrders() {
    const authored = (0, monthly_books_designs_js_1.booksAuthored)(exports.barrelOrders);
    return (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, apply_js_1.customPermissionBindings)(authored));
}
/** The same as the next version of the shipped application, for a world that
 * runs on that one already. */
function releaseWithBarrelOrders() {
    const authored = (0, monthly_books_designs_js_1.booksAuthored)(exports.barrelOrders);
    return (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
}
/** A draft of one, with a line for each price. */
async function barrelOrder(world, supplier, lines) {
    const { recordId } = await world.create(exports.ORDER_TYPE, {
        reference: 'Made up',
        day: new Date().toISOString().slice(0, 10),
    }, { supplier }, (0, node_crypto_1.randomUUID)());
    for (const [index, { pieces, price }] of lines.entries())
        await (0, exports.barrelLine)(world, recordId, String(index + 1), pieces, price);
    return recordId;
}
const barrelLine = (world, order, number, pieces, price) => world.create(exports.LINE_TYPE, { line_number: number, what: 'Oak barrel', pieces, unit_price: price }, { parent: order });
exports.barrelLine = barrelLine;

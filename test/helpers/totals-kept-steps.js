"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TOTALS_STEPS = exports.HOST_STEPS = exports.TOTALS = exports.HOSTS_STEP = exports.total = exports.PURCHASE = exports.RECEIPT = exports.GROUP = void 0;
exports.placeTotals = placeTotals;
/**
 * TOTALS-KEPT-1: the configured company of THREE-IN-ONE-1 with a total on each
 * record type an engine works on, and on a type that one links to. Rentals
 * (a price rule) total their extras; units (their stock moves with a booking)
 * count their rentals; groups count their units; goods receipts total what
 * came in; purchase orders count their receipts.
 */
const editor_js_1 = require("../../packages/customization/src/apply/editor.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const NS = 'northstar.app';
const entity = (local) => `${NS}:entity.${local}`;
const relation = (local) => `${NS}:relation.${local}`;
const field = (local) => `${NS}:field.${local}`;
exports.GROUP = 'custom_unit_groups';
exports.RECEIPT = 'custom_goods_receipts';
exports.PURCHASE = 'custom_purchase_orders';
const total = (local, value) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: entity(local),
    value: { kind: 'total', ...value },
});
exports.total = total;
/** The records the totals read, before any total is asked for. */
exports.HOSTS_STEP = {
    name: 'Extras on rentals and groups of units',
    draft: () => ({
        kind: 'changeSet',
        patches: [
            {
                kind: 'addLineTable',
                entity: entity(three_in_one_setup_js_1.TYPES.rental),
                label: 'Extras',
                fields: [
                    { label: 'Description', type: 'text', required: true },
                    {
                        label: 'Amount',
                        type: 'exactDecimal',
                        precision: 20,
                        scale: 2,
                        required: true,
                    },
                ],
            },
            {
                kind: 'addRecordType',
                label: 'Unit groups',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text' }],
            },
            {
                kind: 'addLink',
                entity: entity(three_in_one_setup_js_1.TYPES.unit),
                label: 'Group',
                target: entity(exports.GROUP),
                required: false,
            },
        ],
    }),
};
exports.TOTALS = {
    /** The type with the price rule, and the one it links to. */
    extras: (0, exports.total)(three_in_one_setup_js_1.TYPES.rental, {
        label: 'Extras total',
        relationId: relation(`${three_in_one_setup_js_1.TYPES.rental}_lines_parent`),
        operator: 'sum',
        aggregandFieldId: field(`${three_in_one_setup_js_1.TYPES.rental}_lines_amount`),
    }),
    rentals: (0, exports.total)(three_in_one_setup_js_1.TYPES.unit, {
        label: 'Rentals so far',
        relationId: relation(`${three_in_one_setup_js_1.TYPES.rental}_rented_unit`),
        operator: 'count',
    }),
    /** The type a booked unit's group is: the unit's stock moves. */
    units: (0, exports.total)(exports.GROUP, {
        label: 'Units in group',
        relationId: relation(`${three_in_one_setup_js_1.TYPES.unit}_group`),
        operator: 'count',
    }),
    /** The goods receipt, and the order it links to. */
    received: (0, exports.total)(exports.RECEIPT, {
        label: 'Received in all',
        relationId: relation(`${exports.RECEIPT}_lines_parent`),
        operator: 'sum',
        aggregandFieldId: field(`${exports.RECEIPT}_lines_received`),
    }),
    arrivals: (0, exports.total)(exports.PURCHASE, {
        label: 'Arrivals',
        relationId: relation(`${exports.RECEIPT}_purchase_order`),
        operator: 'count',
    }),
};
/** The company without its costed supplies, which no total here reads. */
exports.HOST_STEPS = [
    ...three_in_one_setup_js_1.COST_STEPS.filter((s) => s.name !== 'Rentals and units collect cost too'),
    exports.HOSTS_STEP,
];
exports.TOTALS_STEPS = [
    ...exports.HOST_STEPS,
    {
        name: 'Totals beside the engines',
        draft: () => ({ kind: 'changeSet', patches: Object.values(exports.TOTALS) }),
    },
];
/**
 * The totals as columns of their record pages. A page that has an arrangement
 * of its own shows only the columns in it, and no change kind adds a total to
 * one yet (a listed follow-up), so the test places them in the design.
 */
function placeTotals(authored) {
    const surfaces = authored.surfaces;
    for (const made of authored.rollups) {
        const detail = surfaces.find((surface) => surface.surfaceId ===
            `${made.entityId.replace(':entity.', ':surface.')}_detail`);
        const page = (0, editor_js_1.recordComposition)(authored, detail, made.entityId);
        page.fields.push({
            columnId: made.fieldId.replace(':field.', ':column.'),
            field: made.fieldId,
            label: made.label,
            orderKey: 900 + page.fields.length,
            showWhenEmpty: true,
        });
    }
}

"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const fulfillment_js_1 = require("../../packages/postgres-provider/src/fulfillment.js");
const line_stock_hold_js_1 = require("../../packages/postgres-provider/src/line-stock-hold.js");
const governed_storage_target_js_1 = require("../helpers/governed-storage-target.js");
const invalid = { code: 'INVENTORY_POSTING_STORAGE_INVALID' };
const app = (kind, name) => `northstar.app:${kind}.${name}`;
/** The released storage without these record types and every link of theirs. */
function without(target, names) {
    const gone = new Set(names.map((name) => app('entity', name)));
    return {
        ...target,
        entities: target.entities.filter((e) => !gone.has(e.entityId)),
        relations: target.relations.filter((r) => !gone.has(r.sourceEntityId) && !gone.has(r.targetEntityId)),
    };
}
const ORDERS = [
    'shipment',
    'shipment_line',
    'sales_order',
    'sales_order_line',
    'sales_order_shipped',
    'party',
    'party_role',
];
(0, node_test_1.default)('HOLDS-HOME-1: a release with shipments binds its holds exactly as shipping does', async () => {
    const target = await (0, governed_storage_target_js_1.governedStorageTarget)();
    const shipping = (0, fulfillment_js_1.fulfillmentBinding)(target);
    const hold = (0, fulfillment_js_1.stockHoldBinding)(target);
    strict_1.default.deepEqual(hold, shipping);
    strict_1.default.ok((0, fulfillment_js_1.shippingOf)(hold));
    strict_1.default.equal((0, fulfillment_js_1.holdOrderLineColumn)(hold), target.relations.find((r) => r.relationId === app('relation', 'reservation_order_line')).relationColumn.physicalName);
});
(0, node_test_1.default)('HOLDS-HOME-1: holds are found without a shipment, an order or a customer', async () => {
    const target = await (0, governed_storage_target_js_1.governedStorageTarget)();
    const shipping = (0, fulfillment_js_1.fulfillmentBinding)(target);
    const bare = without(target, ORDERS);
    strict_1.default.equal((0, fulfillment_js_1.fulfillmentBinding)(bare), null);
    const hold = (0, fulfillment_js_1.stockHoldBinding)(bare);
    strict_1.default.ok(hold, 'the holds of a release without shipments were not found');
    for (const part of [
        'reservation',
        'reservationBalance',
        'movement',
        'balance',
        'item',
        'location',
    ])
        strict_1.default.equal(hold[part].entityId, shipping[part].entityId);
    strict_1.default.equal(hold.shipmentLine, undefined);
    strict_1.default.equal((0, fulfillment_js_1.shippingOf)(hold), null);
    strict_1.default.equal((0, fulfillment_js_1.holdOrderLineColumn)(hold), null);
    // Orders without shipments: the hold still names its order line.
    const ordered = (0, fulfillment_js_1.stockHoldBinding)(without(target, ['shipment', 'shipment_line', 'sales_order_shipped']));
    strict_1.default.equal((0, fulfillment_js_1.holdOrderLineColumn)(ordered), (0, fulfillment_js_1.holdOrderLineColumn)((0, fulfillment_js_1.stockHoldBinding)(target)));
});
(0, node_test_1.default)('HOLDS-HOME-1: half a hold, or two of one, is refused and never read as no holds', async () => {
    const target = await (0, governed_storage_target_js_1.governedStorageTarget)();
    const bare = without(target, ORDERS);
    for (const half of ['reservation', 'reservation_balance'])
        strict_1.default.throws(() => (0, fulfillment_js_1.stockHoldBinding)(without(bare, [half])), invalid, `a release without its ${half} was read as one without holds`);
    strict_1.default.equal((0, fulfillment_js_1.stockHoldBinding)(without(bare, ['reservation', 'reservation_balance'])), null);
    for (const twice of ['reservation', 'reservation_balance']) {
        const one = bare.entities.find((e) => e.entityId === app('entity', twice));
        strict_1.default.throws(() => (0, fulfillment_js_1.stockHoldBinding)({
            ...bare,
            entities: [
                ...bare.entities,
                {
                    ...one,
                    entityId: `northstar.sales:entity.${twice}`,
                    physicalTableName: `${one.physicalTableName}_two`,
                },
            ],
        }), invalid);
    }
    strict_1.default.throws(() => (0, fulfillment_js_1.stockHoldBinding)({
        ...bare,
        relations: bare.relations.filter((r) => r.relationId !== app('relation', 'reservation_balance_reservation')),
    }), invalid);
    // With shipments it stays what it was: the shipping binding refuses.
    strict_1.default.throws(() => (0, fulfillment_js_1.stockHoldBinding)(without(target, ['reservation'])), invalid);
});
(0, node_test_1.default)('TAKEN-LINE-1: a save asks nothing of holds that name no record, where no line holds', async () => {
    const target = await (0, governed_storage_target_js_1.governedStorageTarget)();
    const bare = {
        ...target,
        entities: target.entities.map((e) => e.entityId === app('entity', 'reservation')
            ? {
                ...e,
                columns: e.columns.filter((c) => !c.canonicalFieldId.includes('reservation_held_for')),
            }
            : e),
    };
    strict_1.default.ok((0, fulfillment_js_1.stockHoldBinding)(bare));
    const asked = [];
    const client = {
        query: (...input) => {
            asked.push(input);
            return Promise.resolve({ rows: [] });
        },
    };
    for (const effectKind of ['createRecordEffect', 'transitionStateEffect'])
        await (0, line_stock_hold_js_1.lineStockHoldIdentities)(client, bare, { operations: [] }, [
            {
                operationId: app('operation', 'receipt_action_post'),
                effectKind,
                entityId: app('entity', 'receipt'),
                recordId: 'one',
            },
        ], { tenantId: 't', environmentId: 'e' });
    strict_1.default.deepEqual(asked, []);
});

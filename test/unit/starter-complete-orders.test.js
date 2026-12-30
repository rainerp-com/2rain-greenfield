"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * STARTER-2: three steps change what one record does to held stock: they fit
 * together whichever is taken first, and none undoes what another says.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const index_js_2 = require("../../packages/domain/src/starters/index.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const starter_rounds_js_1 = require("../helpers/starter-rounds.js");
const SHOP = index_js_2.DISTRIBUTION_STARTER;
const ask = (starter, ...ids) => ids.map((id) => ({
    step: id,
    ...(0, index_js_1.starterNames)(starter.steps.find((step) => step.id === id)),
}));
const refusal = (set) => set.refusal ?? '';
(0, node_test_1.default)('hold, change and over the limit fit together in every order they are taken', () => {
    const three = ['hold-stock', 'approve-changes', 'over-limit'];
    const facts = (order) => {
        const shop = (0, starter_rounds_js_1.company)(SHOP);
        for (const id of [
            'purchase-orders',
            'goods-receipts',
            'sales-orders',
            ...order,
        ]) {
            const set = shop.draft(ask(SHOP, id));
            strict_1.default.ok('change' in set, `${order.join()} ${id}: ${refusal(set)}`);
            shop.put(set.change);
        }
        const compiled = (0, line_totals_fixture_js_1.compileRental)(shop.design(), (0, index_js_1.customPermissionBindings)(shop.design()));
        strict_1.default.equal(compiled.status, 'compiled', order.join());
        const [found] = (0, index_js_1.lineStockEditTargets)(shop.design());
        const approvals = shop.design().stateMachines
            .find((one) => one.entity.targetId === found.recordType)
            .transitions.filter((one) => one.approval)
            .map((one) => one.label);
        return {
            live: order.filter((id) => shop.state(id) === 'live'),
            approvals,
            moves: Object.fromEntries(found.moves.map(({ label, does }) => [label, does])),
            take: found.states.filter((one) => one.take).map((one) => one.label),
            early: found.beforeApproval,
            waits: found.waits?.from,
        };
    };
    const orders = three.flatMap((a) => three
        .filter((b) => b !== a)
        .map((b) => [a, b, three.find((c) => c !== a && c !== b)]));
    for (const order of orders) {
        const found = facts(order);
        strict_1.default.deepEqual(found.approvals, ['Change'], 'an open order goes back to a draft without an approval');
        strict_1.default.equal(found.moves['Open over the limit'], found.moves.Open, 'the way over the limit does not hold as Open does');
        strict_1.default.deepEqual(found, {
            live: order,
            approvals: ['Change'],
            moves: {
                Open: 'holds',
                'Open over the limit': 'holds',
                Close: 'releases',
                Cancel: 'releases',
                Change: 'releases',
            },
            take: ['Open'],
            early: {
                take: ['Open'],
                hold: ['Open', 'Open over the limit'],
            },
            waits: 'Open',
        }, order.join());
    }
});

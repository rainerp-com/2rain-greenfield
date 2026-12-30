"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-672 (estimate 300 s)
/**
 * BATCH-276, LOST-UNIT-2 beside EXCHANGE-ASKS-1 and MOVE-IN-BOOKS-1. A unit
 * that came by an exchange is reported lost: no exchange takes it back until
 * the loss itself is taken back. And a lost one stands at no yard: what is left
 * there can still be handed over. Each stock is [kept, out, second yard].
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
const exchange_asks_world_js_1 = require("../helpers/exchange-asks-world.js");
const inventory_valuation_fixture_js_1 = require("../helpers/inventory-valuation-fixture.js");
const lost_beside_steps_js_1 = require("../helpers/lost-beside-steps.js");
const lost_unit_world_js_1 = require("../helpers/lost-unit-world.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const RENTAL = three_in_one_setup_js_1.TYPES.rental;
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
/** Pieces of the item at a place, by its movements. */
const pieces = async (w, place) => Number((await w.admin.query('SELECT coalesce(sum(quantity_delta),0)::text AS n FROM platform.inventory_movement_facts WHERE item_id=$1 AND location_id=$2', [w.make.item, place])).rows[0].n);
(0, node_test_1.default)('a lost unit, its exchange and its yard', { timeout: 1_200_000 }, async (t) => {
    const w = await (0, lost_unit_world_js_1.lostWorld)('batch-276-lost-beside', {
        steps: lost_beside_steps_js_1.LOST_BESIDE_STEPS,
    });
    t.after(() => w.admin.end());
    const gateway = w.world.runtime.operationGateway;
    const mediation = w.world.runtime.operationMediation;
    const second = (await w.setting('YARD2')).kept;
    const stock = async () => [
        await pieces(w, w.make.kept),
        await pieces(w, w.make.out),
        await pieces(w, second),
    ];
    const swaps = (0, exchange_asks_world_js_1.linkedRecords)({ pool: w.admin });
    const written = async (order) => Promise.all((await swaps(lost_beside_steps_js_1.SWAP, order)).map(({ recordId }) => w.state(lost_beside_steps_js_1.SWAP, recordId)));
    /** One exchange, now or some days ago at 09:00, as its page makes it. */
    const exchange = async (order, other, reason, daysAgo) => {
        const effectiveAt = daysAgo === undefined ? undefined : await w.instant((0, lost_unit_world_js_1.at)(-daysAgo));
        const operationId = (0, booking_edges_world_js_1.op)(`${RENTAL}_unit_exchange`);
        const booked = await w.booking(order);
        return w.world.runtime.entry.run(MANAGER, async (view) => {
            const moves = await gateway.previewUnitStock(view, operationId, order, booked.id, agent_world_js_1.COMPANY, other);
            const input = {
                recordId: order,
                expectedRevision: (await w.world.read(RENTAL, order)).revision,
                arguments: {
                    bookingId: booked.id,
                    bookingRevision: booked.revision,
                    replacementResourceId: other,
                    reason,
                    ...(effectiveAt && { effectiveAt }),
                    ...moves?.arguments,
                },
            };
            const done = await gateway.invoke(view, {
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
                confirmationGrant: mediation.issueOrdinaryGrant(view, operationId, input),
            }, mediation.issueInvocation(view, 'UI', agent_world_js_1.COMPANY));
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        });
    };
    // Ten loose pieces at the second yard, no unit; ten pieces and ten units at
    // the first.
    await (0, inventory_valuation_fixture_js_1.seedInventoryValuation)({
        item: w.make.item,
        location: second,
        customer: w.make.customer,
        scope: agent_world_js_1.COMPANY,
        invoke: w.world.invoke,
        create: (local, values, relations) => w.world.create(local, values, relations),
    }, {
        costs: ['9400'],
        effectiveAt: new Date(Date.now() - 40 * 86_400_000).toISOString(),
    });
    await w.receive(['9400']);
    const units = [];
    for (let n = 1; n <= 10; n += 1)
        units.push(await w.unit(`L-${String(n)}`, n === 2 ? '8800' : '11300'));
    const [first, other, third, fourth] = units;
    const order = await w.out('Order 1', first, 3);
    strict_1.default.deepEqual(await stock(), [9, 1, 10]);
    await t.test('exchanged for a reason, then lost: no exchange back, and nothing moves', async () => {
        await exchange(order, other, 'The boom is cracked', 2);
        strict_1.default.deepEqual(await stock(), [9, 1, 10]);
        strict_1.default.deepEqual(await written(order), ['open']);
        await w.report(order, w.day(-1));
        // Out three days ago at 09:00, exchanged a day later, lost yesterday and
        // charged until its 24:00: two days and fifteen hours are three days,
        // 300.00, over both units; the delivery; and the second one's price.
        const [bill, ...more] = await w.bills();
        strict_1.default.deepEqual(more, []);
        strict_1.default.ok(bill.lines.some(({ amount }) => Number(amount) === 8800));
        strict_1.default.equal(bill.lines.reduce((sum, { amount }) => sum + Number(amount), 0), 9125);
        strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, other), 'lost');
        strict_1.default.deepEqual(await stock(), [9, 0, 10]);
        await strict_1.default.rejects(exchange(order, first, 'It was found after all'), /booking\.(?:closed|lossFirst)/u);
        strict_1.default.deepEqual(await stock(), [9, 0, 10]);
        strict_1.default.deepEqual(await written(order), ['open']);
        strict_1.default.equal((await w.booking(order)).state, 'returned');
    });
    await t.test('the loss taken back, then the first one back: one Swap, taken back', async () => {
        await w.undo(order);
        strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, other), 'available');
        strict_1.default.deepEqual(await stock(), [9, 1, 10]);
        strict_1.default.deepEqual(await written(order), ['open'], 'the loss touched it');
        strict_1.default.deepEqual((await w.bills()).map(({ state }) => state), ['void']);
        await exchange(order, first, 'It was found after all');
        strict_1.default.deepEqual(await stock(), [9, 1, 10]);
        strict_1.default.deepEqual(await written(order), ['taken_back']);
        strict_1.default.equal((await w.booking(order)).state, 'inUse');
    });
    await t.test('L-1 is lost and loose pieces lie at the second yard: L-3 still goes out', async () => {
        await w.report(order, w.day(0));
        // Nine pieces at the yard, and nine of its ten units: L-1 is lost.
        strict_1.default.deepEqual(await stock(), [9, 0, 10]);
        const next = await w.out('Order 2', third, 1);
        strict_1.default.equal((await w.booking(next)).state, 'inUse');
        strict_1.default.deepEqual(await stock(), [8, 1, 10]);
        await w.out('Order 3', fourth, 1);
        strict_1.default.deepEqual(await stock(), [7, 2, 10]);
    });
    await t.test('the loss taken back with both others out: L-1 is out again and comes home', async () => {
        const reviewed = await w.review(lost_unit_world_js_1.UNDO, order);
        strict_1.default.ok(reviewed.grant, w.said(reviewed));
        await w.undo(order);
        strict_1.default.deepEqual(await stock(), [7, 3, 10], 'all three units are out');
        await w.moveUnit(order, 'return');
        strict_1.default.deepEqual(await stock(), [8, 2, 10]);
        strict_1.default.ok(lost_unit_world_js_1.REPORT);
    });
});

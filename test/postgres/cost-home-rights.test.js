"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-647 (estimate 200 s)
/**
 * COST-HOME-1 on PostgreSQL: a business with none of the built-in receipts,
 * bills and orders. What its goods cost comes from two of the owner's own
 * record types, and only who may read them ALL is told a cost, on any page.
 * One of the two is then taken out by a rollback: its cost still counts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const promises_1 = require("node:timers/promises");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const cost_home_designs_js_1 = require("../helpers/cost-home-designs.js");
const cost_home_world_js_1 = require("../helpers/cost-home-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const TAKE = (0, index_js_2.deriveLineStockIds)((0, part_for_record_designs_js_1.entity)(`${part_for_record_designs_js_1.JOB}_lines`)).issueOperationId;
const TICK = [
    [index_js_1.STOCK_COST_UNSEEN_PERMISSION_ID, index_js_1.STOCK_COST_UNSEEN_RESOURCE_ID],
];
const SOURCES = [part_for_record_designs_js_1.ARRIVAL, `${part_for_record_designs_js_1.ARRIVAL}_lines`, cost_home_designs_js_1.DELIVERY, `${cost_home_designs_js_1.DELIVERY}_lines`];
const { BUYER, MANAGER } = cost_home_world_js_1.PEOPLE;
/** 10.00 each, 50.00 or 5000 cents for five; an ID may hold such digits. */
const NO_AMOUNT = /50\.00|10\.00|200\.00|150\.00|"-?5000"|CAD 10/u;
const said = (work) => work.then((done) => strict_1.default.fail('a costed take is worked out for them: ' + JSON.stringify(done)), (error) => `${String(error.code)}: ${error.message}`);
(0, node_test_1.default)('COST-HOME-1: a cost made of an owner’s own arrivals is told to who may read them all', { timeout: 900_000 }, async (t) => {
    const authored = (0, cost_home_designs_js_1.withPurchases)((0, part_for_record_designs_js_1.withGoodsBack)((0, part_for_record_designs_js_1.withoutOrderingFor)(false, (0, cost_home_designs_js_1.withoutOrders)())));
    await (0, postgres_js_1.withEphemeralPostgres)('cost-home-rights', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordService)(authored, (0, cost_home_designs_js_1.deliveriesChange)(authored), 'cost-home-rights', connection, pool);
        try {
            const item = await w.item('PUMP', { standard_cost_cad: '7.31' });
            const o = await w.order('Stock', [{ item, quantity: '10' }]);
            const truck = await w.arrival('Truck', o.recordId, [
                { item, quantity: '10', origin: o.lines[0], cost: '8' },
            ]);
            await w.receive(truck);
            await (0, cost_home_world_js_1.deliver)(w, { item, quantity: '10', cost: '12' }, w.now(120_000));
            const slip = async (quantity) => {
                const one = await w.job('Take', [[item, quantity]]);
                return w.takeSlip(one.recordId);
            };
            const role = await (0, cost_home_world_js_1.roleOf)(w, pool);
            await t.test('10 at 8.00 and 10 at 12.00 are 200.00', async () => {
                for (const kind of ['get', 'list']) {
                    const told = await (0, cost_home_world_js_1.valueOf)(w.runtime, MANAGER, item, kind);
                    strict_1.default.ok(typeof told === 'object', String(told));
                    strict_1.default.equal(told.inventory_value, 'CAD 200.00');
                    strict_1.default.equal(told.average_cost, 'CAD 10');
                    strict_1.default.equal(told.unvalued_quantity, '0');
                }
            });
            let held;
            await t.test('who may read every arrival is told, as the owner', async () => {
                await role([]);
                const told = await (0, cost_home_world_js_1.valueOf)(w.runtime, BUYER, item);
                strict_1.default.ok(typeof told === 'object', String(told));
                strict_1.default.equal(told.inventory_value, 'CAD 200.00');
                const five = await slip('5');
                held = {
                    slip: five,
                    reviewed: await (0, cost_home_world_js_1.review)(w, BUYER, TAKE, five),
                };
                strict_1.default.match(JSON.stringify(held.reviewed.review.rows), /50\.00/u);
                strict_1.default.equal((await (0, cost_home_world_js_1.recordOf)(w, BUYER, 'item', item)).values[cost_home_world_js_1.STANDARD_COST], '7.310000000000000000');
            });
            const { slip: five, reviewed } = held;
            for (const type of SOURCES)
                await t.test(`without the read of ${type}: on no page`, async () => {
                    await role([`${type}_read`]);
                    for (const kind of ['get', 'list'])
                        strict_1.default.match(String(await (0, cost_home_world_js_1.valueOf)(w.runtime, BUYER, item, kind)), /^SemanticQueryPolicyDeniedError/u, `the value ${kind} is answered`);
                    const seen = await (0, cost_home_world_js_1.recordOf)(w, BUYER, 'item', item);
                    strict_1.default.ok(!(cost_home_world_js_1.STANDARD_COST in seen.values), 'the standard cost is shown');
                    for (const refusal of [
                        await said((0, cost_home_world_js_1.review)(w, BUYER, TAKE, five)),
                        // A review they were given while they still held the read.
                        await said((0, cost_home_world_js_1.press)(w, BUYER, TAKE, reviewed)),
                    ]) {
                        strict_1.default.doesNotMatch(refusal, NO_AMOUNT);
                    }
                    strict_1.default.equal(await (0, cost_home_world_js_1.centsOf)(pool, five), null, 'stock moved');
                });
            await t.test('a right held in another company is none', async () => {
                await role([], [], (0, node_crypto_1.randomUUID)());
                strict_1.default.match(String(await (0, cost_home_world_js_1.valueOf)(w.runtime, BUYER, item)), /^SemanticQueryPolicyDeniedError/u);
                await said((0, cost_home_world_js_1.review)(w, BUYER, TAKE, five));
            });
            await t.test('with the tick they take, to the cent, and are shown no cost', async () => {
                await role(SOURCES.map((type) => `${type}_read`), TICK);
                const theirs = await (0, cost_home_world_js_1.review)(w, BUYER, TAKE, five);
                strict_1.default.doesNotMatch(JSON.stringify(theirs.review), NO_AMOUNT);
                strict_1.default.match(theirs.review.summary, /not shown to you/u);
                const done = await (0, cost_home_world_js_1.press)(w, BUYER, TAKE, theirs);
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
                strict_1.default.doesNotMatch(JSON.stringify(done), NO_AMOUNT);
                strict_1.default.equal(await (0, cost_home_world_js_1.centsOf)(pool, five), '-5000');
                const type = TAKE.split('.')
                    .at(-1)
                    .replace(/_take$/u, '');
                strict_1.default.equal((await (0, cost_home_world_js_1.recordOf)(w, BUYER, type, five)).postingFacts, undefined, 'the posted slip tells the cost');
                strict_1.default.match(JSON.stringify((await (0, cost_home_world_js_1.recordOf)(w, MANAGER, type, five)).postingFacts), /5000/u);
                strict_1.default.match(String(await (0, cost_home_world_js_1.valueOf)(w.runtime, BUYER, item)), /^SemanticQueryPolicyDeniedError/u, 'the tick opens the value page');
                await role([]);
                const told = await (0, cost_home_world_js_1.valueOf)(w.runtime, BUYER, item);
                strict_1.default.ok(typeof told === 'object');
                strict_1.default.equal(told.inventory_value, 'CAD 150.00');
            });
            await t.test('who may not read a slip is told that a cost is withheld, not that there is none', async () => {
                const type = TAKE.split('.')
                    .at(-1)
                    .replace(/_take$/u, '');
                await role([`${type}_read`]);
                const told = await (0, cost_home_world_js_1.valueOf)(w.runtime, BUYER, item);
                strict_1.default.ok(typeof told === 'object', String(told));
                strict_1.default.equal(told.inventory_value, null);
                strict_1.default.equal(told.average_cost, null);
                strict_1.default.equal(told.on_hand, '15');
                strict_1.default.match(String(told.unvalued_quantity), /^Unstated: a stored/u);
                await role([]);
            });
            await t.test('one of the 12.00 goes back at its own cost', async () => {
                // The goods of the first arrival cost 8.00 each: 150.00 less 8.00.
                const back = await w.sendBack(truck, [o.lines[0]], ['1'], w.now(-60_000));
                await w.confirmSent(back);
                strict_1.default.equal(await (0, cost_home_world_js_1.centsOf)(pool, back), '-800');
                const told = await (0, cost_home_world_js_1.valueOf)(w.runtime, MANAGER, item);
                strict_1.default.ok(typeof told === 'object');
                strict_1.default.equal(told.inventory_value, 'CAD 142.00', JSON.stringify(told));
            });
            await t.test('a type taken out later: its cost counts, and is told to nobody', async () => {
                // The return is dated the next whole minute; what follows is later.
                await (0, promises_1.setTimeout)(61_000 - (Date.now() % 60_000));
                const rolled = await w.service.rollback();
                strict_1.default.equal(rolled.status, 'rolledBack', JSON.stringify(rolled));
                const told = await (0, cost_home_world_js_1.valueOf)(w.runtime, MANAGER, item);
                strict_1.default.ok(typeof told === 'object', String(told));
                strict_1.default.equal(told.on_hand, '14');
                strict_1.default.equal(told.inventory_value, null, 'a part is told as all');
                strict_1.default.match(String(told.unvalued_quantity), /^Unstated: a stored/u, 'a stored cost is told as none');
                const { costs, counts } = await (0, cost_home_world_js_1.costsToldTo)(w, pool, MANAGER, item);
                strict_1.default.deepEqual([costs, counts], [false, false], 'freight or a count tells a cost a missing type is part of');
                // Work goes on: a take is worked out over all of it, 7 of 14.
                const seven = await slip('7');
                const taken = await (0, cost_home_world_js_1.review)(w, MANAGER, TAKE, seven);
                strict_1.default.match(taken.review.summary, /not shown to you/u, 'the cost of a type nobody can be asked for is told');
                strict_1.default.doesNotMatch(JSON.stringify(taken.review), /71\.00/u);
                const done = await (0, cost_home_world_js_1.press)(w, MANAGER, TAKE, taken);
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
                strict_1.default.equal(await (0, cost_home_world_js_1.centsOf)(pool, seven), '-7100');
            });
            await t.test('the type is back: the cost is told again', async () => {
                await w.publish((0, cost_home_designs_js_1.deliveriesChange)(authored));
                const told = await (0, cost_home_world_js_1.valueOf)(w.runtime, MANAGER, item);
                strict_1.default.ok(typeof told === 'object', String(told));
                strict_1.default.equal(told.inventory_value, 'CAD 71.00', 'what is left after the type is back');
                strict_1.default.equal(told.on_hand, '7');
            });
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});

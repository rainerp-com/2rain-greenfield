"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-507 (estimate 220 s)
/**
 * BATCH-271, joined tests on PostgreSQL: lines that wait for stock
 * (WAITING-STOCK-1) in a company whose supplier also delivers straight to the
 * customer (DROP-SHIP-1) and whose stock came from an old system (MOVE-IN-1).
 *
 * Goods that go straight to the customer never lie free: they serve no line,
 * and their undo takes nothing from one. Goods the customer brings back, and
 * opening stock, are free: the oldest line gets them first.
 *
 * A pick list (SHOP-STOCK-1) counts what is held for a job as that job's alone,
 * and what gave way after it was printed is not there to take.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const promises_1 = require("node:timers/promises");
const daily_stock_world_js_1 = require("../helpers/daily-stock-world.js");
const count_books_world_js_1 = require("../helpers/count-books-world.js");
const direct_delivery_designs_js_1 = require("../helpers/direct-delivery-designs.js");
const direct_delivery_world_js_1 = require("../helpers/direct-delivery-world.js");
const part_for_record_books_js_1 = require("../helpers/part-for-record-books.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const two_sessions_js_1 = require("../helpers/two-sessions.js");
const waiting_stock_steps_js_1 = require("../helpers/waiting-stock-steps.js");
(0, node_test_1.default)('who waits for stock, beside a delivery to the customer and opening stock', { timeout: 900_000 }, async (t) => (0, postgres_js_1.withEphemeralPostgres)('batch-271-waiting', async ({ connection, pool }) => {
    const w = await (0, part_for_record_world_js_1.partForRecordWorld)((0, part_for_record_designs_js_1.withWaits)((0, part_for_record_books_js_1.withBills)((0, direct_delivery_designs_js_1.withDirect)())), 'batch-271-waiting', connection, pool);
    try {
        await (0, direct_delivery_world_js_1.directBooks)(w, pool);
        const d = (0, direct_delivery_world_js_1.directSteps)(w, pool);
        const { bring, held, putBack } = (0, waiting_stock_steps_js_1.waitingSteps)(w);
        const agrees = async () => strict_1.default.ok((await (0, direct_delivery_world_js_1.stockDifference)(w, pool)).every(({ difference }) => difference === '0'), 'goods, costs and books differ');
        /** Two jobs wait, one holds 1 of its 2; then the site gets 1. */
        const waiting = async (sku) => {
            const item = await w.item(sku);
            const elder = await w.job(`Elder ${sku}`, [[item, '2']], true);
            const younger = await w.job(`Younger ${sku}`, [[item, '1']], true);
            await bring(item, '1');
            strict_1.default.deepEqual(await held(elder, younger), [1, 0]);
            const site = await d.job(`On site ${sku}`, [[item, '1', true]]);
            const order = await w.order(`For the site ${sku}`, [
                { item, quantity: '1', for: site.lines[0], rate: '80' },
            ]);
            const arrival = await w.arrival(`Delivery ${sku}`, order.recordId, [
                { item, quantity: '1', origin: order.lines[0], cost: '80' },
            ]);
            const done = await d.confirm(direct_delivery_world_js_1.RECEIVE, await d.review(direct_delivery_world_js_1.RECEIVE, arrival));
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            strict_1.default.equal(await d.cost(site.recordId), '80.00');
            const now = () => held(elder, younger, site);
            strict_1.default.deepEqual(await now(), [1, 0, 0], 'goods on their way to a customer were held for a waiting line');
            return { item, site, order, arrival, now };
        };
        await t.test('two jobs wait; a delivery to the customer and its undo leave them as they are', async () => {
            const { item, order, arrival, now } = await waiting('CRATE');
            const back = await w.sendBack(arrival, order.lines, ['1']);
            const undone = await d.confirm(direct_delivery_world_js_1.SEND_BACK, await d.review(direct_delivery_world_js_1.SEND_BACK, back));
            strict_1.default.equal(undone.outcome, 'succeeded', JSON.stringify(undone));
            strict_1.default.deepEqual(await now(), [1, 0, 0], 'the undo of a delivery changed what waiting lines hold');
            strict_1.default.equal(await d.onHand(item), 1);
            await agrees();
        });
        await t.test('what the customer brings back lies on the shelf, and the oldest line gets it', async () => {
            const { site, now } = await waiting('CRADLE');
            const [slip] = await d.slips(site.recordId);
            await putBack(slip.id);
            strict_1.default.deepEqual(await now(), [2, 0, 0], 'what a customer brought back served nobody');
            await agrees();
        });
        await t.test('a pick list with a held part: 4 for the first job, 2 and 3 short for the second', async () => {
            const item = await w.item('WINCH');
            const first = await w.job('Hoist 1', [[item, '4']]);
            const second = await w.job('Hoist 2', [[item, '5']]);
            const order = await w.order('Winches', [{ item, quantity: '6' }]);
            const arrival = await w.arrival('Winches', order.recordId, [
                { item, quantity: '6', origin: order.lines[0], cost: '3' },
            ]);
            await w.receive(arrival);
            strict_1.default.deepEqual(await held(first, second), [4, 2]);
            await (0, daily_stock_world_js_1.takesFromStock)({ app: w }, pool, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB));
            const list = () => (0, daily_stock_world_js_1.takesOf)({ app: w }, [first.recordId, second.recordId]);
            strict_1.default.deepEqual(await list(), [
                ['Hoist 1', '4', '4', '0'],
                ['Hoist 2', '5', '2', '3'],
            ], 'a pick list gives one job what is held for another');
            // Printed; then 3 go back to the supplier: the youngest gives
            // way first, and the first job for the one that is missing.
            const slip = await w.takeSlip(first.recordId);
            const back = await w.sendBack(arrival, order.lines, ['3']);
            await d.confirm(direct_delivery_world_js_1.SEND_BACK, await d.review(direct_delivery_world_js_1.SEND_BACK, back));
            strict_1.default.deepEqual(await held(first, second), [3, 0]);
            strict_1.default.deepEqual(await list(), [
                ['Hoist 1', '4', '3', '1'],
                ['Hoist 2', '5', '0', '5'],
            ]);
            strict_1.default.notEqual(await w.tryTake(slip).then((done) => done.outcome, (error) => error.message), 'succeeded', 'goods that gave way were taken by an old list');
            strict_1.default.equal(await d.onHand(item), 3);
            await agrees();
        });
        await t.test('opening stock: 6 come, 4 and 2 wait for them, and its undo takes them back', async () => {
            await (0, count_books_world_js_1.openStockDifferences)(pool);
            await (0, count_books_world_js_1.openStockDifferences)(pool, true, 'openingStock');
            await pool.query(`INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
                 VALUES ($1,$2,$3,gen_random_uuid(),'3900','northstar.ledger:role.opening_balance',true,'Opening')`, w.scope);
            const c = await (0, count_books_world_js_1.countBooks)({
                world: w.world,
                runtime: w.runtime,
                manager: w.manager,
                ns: part_for_record_designs_js_1.ns,
                location: w.main,
                pool,
            }, {});
            const item = await w.item('ANVIL');
            const elder = await w.job('Forge', [[item, '4']], true);
            const younger = await w.job('Farrier', [[item, '4']], true);
            const count = await c.counting([{ item, physical: '6' }]);
            const step = await c.review(count);
            const shown = await c.post(step, { [count.lines[0]]: '2.00' });
            strict_1.default.match(shown.summary, /CAD 12\.00 comes into Inventory .* Lines that wait for these goods get them at once, the oldest line first: Forge, line 1: 4 EA; Farrier, line 1: 2 EA\.$/u);
            strict_1.default.deepEqual(await held(elder, younger), [4, 2], 'opening stock did not go to the lines that wait');
            await agrees();
            // Its undo takes the goods away: the youngest line gives way
            // first, and here all of it goes.
            const back = await c.post(await c.reversal(step.recordId, w.main));
            strict_1.default.match(back.summary, /gives way, the youngest line first: Farrier, line 1: 2 of the 2 EA held; Forge, line 1: 4 of the 4 EA held\./u);
            strict_1.default.deepEqual(await held(elder, younger), [0, 0]);
            strict_1.default.equal(await d.onHand(item), 0);
            await agrees();
            // Opening stock and a cancel lock crosswise, as an arrival and a
            // cancel do in waiting-stock-races: the count goes again.
            const [ring, rod] = [await w.item('RING'), await w.item('ROD')];
            const both = async (id, name) => {
                await w.world.create(part_for_record_designs_js_1.JOB, { name }, { customer: w.customer, location: w.main }, id);
                const lines = [];
                for (const product of [ring, rod])
                    lines.push((await w.world.create(`${part_for_record_designs_js_1.JOB}_lines`, {
                        line_number: String(lines.length + 1),
                        description: 'Part',
                        needed: '2',
                    }, { parent: id, product })).recordId);
                await w.move(part_for_record_designs_js_1.JOB, id, 'open');
                return { recordId: id, lines };
            };
            const k = await both('f' + (0, node_crypto_1.randomUUID)().slice(1), 'Has rings');
            await bring(ring, '2');
            const l = await both('0' + (0, node_crypto_1.randomUUID)().slice(1), 'Waits');
            const four = await c.counting([{ item: rod, physical: '4' }]);
            const rods = await c.review(four);
            const s = (0, two_sessions_js_1.twoSessions)(pool);
            const before = await s.deadlocks();
            await s.inOrder(w.table((0, part_for_record_designs_js_1.entity)('reservation')).name, () => w.move(part_for_record_designs_js_1.JOB, k.recordId, 'cancel'), () => c.post(rods, { [four.lines[0]]: '2.00' }));
            for (let i = 0; i < 100 && (await s.deadlocks()) === before; i++)
                await (0, promises_1.setTimeout)(50);
            strict_1.default.equal(await s.deadlocks(), before + 1, 'they never met');
            strict_1.default.deepEqual(await Promise.all([...k.lines, ...l.lines].map(w.heldFor)), [0, 0, 2, 2], 'opening stock or a cancel was lost in a deadlock');
        });
    }
    finally {
        await w.runtime.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME));

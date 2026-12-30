"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-628 (estimate 118 s)
/**
 * MADE-UNIT-1, MAKE 41: a finished piece becomes a record of its own, once.
 * Each piece takes parts of 80.00; a record of it posts nothing.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const finish_world_js_1 = require("../helpers/finish-world.js");
const made_unit_world_js_1 = require("../helpers/made-unit-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const postgres_js_1 = require("../helpers/postgres.js");
const unit_stock_world_js_1 = require("../helpers/unit-stock-world.js");
const EVEN = [{ difference: '0', first: null }];
(0, node_test_1.default)('MADE-UNIT-1: one record for each finished piece, never two', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('made-unit', async ({ connection, pool }) => {
        const w = await (0, made_unit_world_js_1.unitsWorld)('made-unit', connection, pool);
        try {
            const cart = await w.byUnit('CART');
            const order = await w.job('Order 5', cart, '5');
            await t.test('2 of 5, with number, item, place, job, day', async () => {
                const books = await w.ledger();
                const first = await w.piece(order, cart, 'SN-1');
                strict_1.default.match((await w.review(finish_world_js_1.IDS.finish, first)).summary, /The same confirmation makes one Equipment record of this piece, with its number\./u);
                strict_1.default.deepEqual(await w.names(), [], 'made before the yes');
                await w.putIn(first);
                await w.putIn(await w.piece(order, cart, 'SN-2'));
                const [one, two, ...more] = await w.units();
                strict_1.default.deepEqual(more, []);
                const { rows } = await pool.query('SELECT business_day::text AS day FROM platform.inventory_movement_facts WHERE source_record_id=$1', [first]);
                strict_1.default.deepEqual(one, {
                    id: one.id,
                    name: 'SN-1',
                    item: cart,
                    place: w.main,
                    job: order,
                    finish: first,
                    made: rows[0].day,
                    promised: '2027-03-04',
                    colour: 'Red',
                    live: true,
                    company: agent_world_js_1.COMPANY,
                    revision: 1,
                });
                strict_1.default.equal(two.name, 'SN-2');
                strict_1.default.deepEqual(await w.held(cart), ['2', '160.00']);
                // 160.00 from cost of sales into stock, and nothing beside it.
                const now = await w.ledger();
                const moved = (code) => (Number(now[code] ?? 0) - Number(books[code] ?? 0)).toFixed(2);
                strict_1.default.deepEqual(Object.keys(now)
                    .filter((code) => moved(code) !== '0.00')
                    .map((code) => [code, moved(code)]), [
                    ['1200', '160.00'],
                    ['5000', '-160.00'],
                ]);
            });
            await t.test('then 3: five, and a sixth is refused', async () => {
                for (const serial of ['SN-3', 'SN-4', 'SN-5'])
                    await w.putIn(await w.piece(order, cart, serial));
                strict_1.default.deepEqual(await w.names(), [
                    'SN-1',
                    'SN-2',
                    'SN-3',
                    'SN-4',
                    'SN-5',
                ]);
                await strict_1.default.rejects(w.piece(order, cart, 'SN-6').then(w.putIn), /All 5 of this record are already finished/u);
                strict_1.default.equal((await w.names()).length, 5);
                strict_1.default.deepEqual(await w.held(cart), ['5', '400.00']);
            });
            await t.test('two people press one finish: one record', async () => {
                const job = await w.job('Order 1', cart, '1');
                const finish = await w.piece(job, cart, 'SN-7');
                // The one that comes second is answered by what the first did.
                await Promise.all([w.putIn(finish), w.putIn(finish)]);
                await strict_1.default.rejects(w.putIn(finish), /REVIEW_CHANGED/u);
                strict_1.default.equal((await w.names()).filter((n) => n === 'SN-7').length, 1);
                strict_1.default.deepEqual(await w.held(cart), ['6', '480.00']);
            });
            await t.test('no number, or one that is used: no record', async () => {
                const job = await w.job('Order 2', cart, '1');
                const before = await w.units();
                await strict_1.default.rejects(w.piece(job, cart).then(w.putIn), /goes into stock with its own number/u);
                await strict_1.default.rejects(w.piece(job, cart, 'SN-1').then(w.putIn));
                strict_1.default.deepEqual(await w.units(), before);
                strict_1.default.deepEqual(await w.held(cart), ['6', '480.00']);
            });
            await t.test('goods without numbers of their own', async () => {
                const bolt = await w.item('BOLT');
                const job = await w.job('Bolts', bolt, '4');
                const before = await w.units();
                const finish = await w.finished(job, bolt, '4');
                strict_1.default.match((await w.review(finish_world_js_1.IDS.finish, finish)).summary, /No Equipment record is made, because this item is not followed by unit\./u);
                await w.putIn(finish);
                strict_1.default.deepEqual(await w.held(bolt), ['4', '320.00']);
                strict_1.default.deepEqual(await w.units(), before);
                await w.takeOut(await w.undone(finish, '4'));
                strict_1.default.deepEqual(await w.held(bolt), ['0', '0.00']);
            });
            await t.test('41: archived before use, it is not made again', async () => {
                const two = (await w.units()).find((u) => u.name === 'SN-2');
                await w.archive(made_unit_world_js_1.UNIT, two.id);
                await strict_1.default.rejects(w.putIn(two.finish));
                strict_1.default.deepEqual((await w.units())
                    .filter((u) => ['SN-1', 'SN-2'].includes(u.name))
                    .map((u) => [u.name, u.live]), [
                    ['SN-1', true],
                    ['SN-2', false],
                ]);
            });
            await t.test('the made record is the piece in stock', async () => {
                const u = await (0, unit_stock_world_js_1.unitStockWorld)(w.world, pool, {
                    role: 'equipment',
                    values: {},
                });
                const one = (await w.units()).find((x) => x.name === 'SN-3');
                const visit = await u.confirmedVisit(one.id);
                const gone = await visit.handOver();
                strict_1.default.equal(await u.onHand(w.out, cart), 1);
                await visit.giveBack(gone.revision);
                strict_1.default.equal(await u.onHand(w.out, cart), 0);
                strict_1.default.deepEqual(await w.reconciled(), EVEN);
            });
            await t.test('what the page says before the yes', () => w.runtime.entry.run(w.manager, async (view) => {
                const { opensSentence } = await import('../../apps/web/src/linked-step-review.js');
                strict_1.default.equal(opensSentence(view, [finish_world_js_1.IDS.finish], (id) => id === (0, part_for_record_designs_js_1.entity)(made_unit_world_js_1.UNIT) ? 'Equipment' : id), 'For an item followed by unit, the same confirmation also opens one Equipment record. If it cannot be opened, nothing is recorded and its goods stay out of stock.');
                strict_1.default.equal(part_for_record_designs_js_1.ns + 'entity.' + finish_world_js_1.FINISHED, (0, part_for_record_designs_js_1.entity)(finish_world_js_1.FINISHED));
            }));
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});

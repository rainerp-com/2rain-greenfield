"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-826 (estimate 180 s)
/**
 * COUNT-ORDER-1 in a company that keeps its stock in the books: the piece that
 * is gone leaves the shelf and the account once, and the refusal names the
 * later count. The cents are this file's own arithmetic. The company is that of
 * BATCH-288: its own records, tax in the cost of goods, goods made with hours.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const batch_288_design_js_1 = require("../helpers/batch-288-design.js");
const count_own_world_js_1 = require("../helpers/count-own-world.js");
const made_cost_world_js_1 = require("../helpers/made-cost-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const LATER = 'INVENTORY_COUNTED_LATER';
const STALE = 'INVENTORY_COUNT_EXPECTED_STALE';
(0, node_test_1.default)('COUNT-ORDER-1 in the books', { timeout: 900_000 }, async (t) => (0, postgres_js_1.withEphemeralPostgres)('count-order-books', async ({ connection, pool }) => {
    const w = await (0, made_cost_world_js_1.madeCostWorld)('count-order-books', connection, pool, (0, batch_288_design_js_1.togetherDesign)());
    t.after(() => w.runtime.close());
    const { c, o } = await (0, count_own_world_js_1.countOwn)(w, pool);
    let made = 0;
    /** Twenty at 10.00 of a new item, and what the accounts change by. */
    const twenty = async () => {
        const item = await w.item(`COUNTED-${String((made += 1))}`);
        await w.shelf([[item, '20', '10']]);
        const before = await c.balances();
        const moved = async () => {
            await w.nothingApart();
            const now = await c.balances();
            return [
                now.stock - before.stock,
                now.differences - before.differences,
            ];
        };
        return { item, moved };
    };
    await t.test('Tuesday first: 10.00 leaves once', async () => {
        const { item, moved } = await twenty();
        const { monday, tuesday } = await o.pair([{ item, physical: '19' }]);
        strict_1.default.equal((await o.outcome(tuesday)).code, 'posted');
        strict_1.default.deepEqual(await c.entry(tuesday.recordId), [
            'stock.difference D stock_differences 1000',
            'stock.difference C inventory_asset 1000',
        ]);
        const refused = await o.outcome(monday);
        strict_1.default.equal(refused.code, LATER);
        strict_1.default.match(refused.words, new RegExp(`by count ${await o.numberOf(tuesday)} of `, 'u'));
        const shown = await c.preview(monday);
        strict_1.default.ok(shown?.kind === 'refused');
        strict_1.default.equal(shown.message, refused.words);
        strict_1.default.deepEqual(await c.entry(monday.recordId), []);
        strict_1.default.equal(await o.onHand(item), '19');
        strict_1.default.deepEqual(await moved(), [-1000, 1000]);
    });
    await t.test('three counts, in every order', async () => {
        const found = ['19', '18', '18'];
        for (const order of [
            [0, 1, 2],
            [0, 2, 1],
            [1, 0, 2],
            [1, 2, 0],
            [2, 0, 1],
            [2, 1, 0],
        ]) {
            const { item, moved } = await twenty();
            const steps = [];
            for (const physical of found)
                steps.push(await c.reviewed([{ item, physical }]));
            const [first, ...others] = order;
            strict_1.default.equal((await o.outcome(steps[first])).code, 'posted');
            for (const day of others)
                strict_1.default.equal((await o.outcome(steps[day])).code, day < first ? LATER : STALE);
            strict_1.default.equal(await o.onHand(item), found[first]);
            const gone = (20 - Number(found[first])) * 1000;
            strict_1.default.deepEqual(await moved(), [-gone, gone], order.join());
        }
    });
    await t.test('goods taken between Monday and Tuesday', async () => {
        const { item, moved } = await twenty();
        const monday = await c.reviewed([{ item, physical: '19' }]);
        await w.take((await w.job('Takes', [[item, '4']])).recordId);
        const tuesday = await c.reviewed([{ item, physical: '15' }]);
        await o.post(tuesday);
        strict_1.default.equal((await o.outcome(monday)).code, LATER);
        strict_1.default.equal(await o.onHand(item), '15');
        // Four to cost of sales, one to stock differences.
        strict_1.default.deepEqual(await moved(), [-5000, 1000]);
    });
    await t.test('not taken back under a later one', async () => {
        const { item, moved } = await twenty();
        const monday = await c.reviewed([{ item, physical: '19' }]);
        await o.post(monday);
        const early = await c.reversal(monday.recordId);
        const tuesday = await c.reviewed([{ item, physical: '19' }]);
        await o.post(tuesday);
        const refused = await o.outcome(early);
        strict_1.default.equal(refused.code, LATER);
        strict_1.default.match(refused.words, /^This count cannot be taken back alone/u);
        strict_1.default.deepEqual(await moved(), [-1000, 1000]);
        await o.post(await c.reversal(tuesday.recordId));
        await o.post(early);
        strict_1.default.equal(await o.onHand(item), '20');
        strict_1.default.deepEqual(await moved(), [0, 0]);
    });
}, postgres_js_1.LINEAGE_INSTALL_VOLUME));

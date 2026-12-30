"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-621 (estimate 150 s)
/**
 * ONE-SHOP-ROLE-1 for goods, on a list of depots every company shares: 400.00 of
 * goods went from North's shelf, 250.00 from South's. They stand on an account
 * of ordinary costs, so only the door that booked them says that they are goods.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const goods_marks_world_js_1 = require("../helpers/goods-marks-world.js");
const own_result_world_js_1 = require("../helpers/own-result-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('goods of one depot: their cost is told to who may read costs, and to nobody else', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('own-result-goods', async ({ connection, pool }) => {
        const w = await (0, goods_marks_world_js_1.goodsMarksWorld)('own-result-goods', connection, pool, (0, own_result_world_js_1.withManagers)((0, goods_marks_world_js_1.goodsMarksDesign)()));
        try {
            const scope = await w.runtime.entry.run(w.manager, (view) => Promise.resolve([view.tenantId, view.environmentId]));
            const o = await (0, own_result_world_js_1.ownResults)({
                pool,
                scope,
                app: w.runtime,
                world: w.world,
            });
            const { North, South } = w.names;
            const [pump, hose] = [await w.item('PUMP'), await w.item('HOSE')];
            const north = await w.shelfOf('NORTH', North);
            const south = await w.shelfOf('SOUTH', South);
            await w.shelfAt(north, [[pump, '10', '40']]);
            await w.shelfAt(south, [[hose, '5', '50']]);
            await w.takeFrom(await w.jobFor('Sale 1', null, [[pump, '10']]), [
                north,
            ]);
            await w.takeFrom(await w.jobFor('Sale 2', null, [[hose, '5']]), [
                south,
            ]);
            strict_1.default.deepEqual(await w.byShop(), { North: 40000, South: 25000 });
            // As if the company booked goods used on an account of plain costs.
            await pool.query(`UPDATE platform.ledger_accounts SET kind_role_id='northstar.ledger:role.expense' WHERE kind_role_id='northstar.ledger:role.cost_of_sales'`);
            await o.named(North);
            const at = { company: agent_world_js_1.COMPANY, kind: 'shop' };
            await t.test('without the right to read costs: no figure', async () => {
                const back = await o.give(agent_world_js_1.COMPANY);
                const said = (0, own_result_world_js_1.words)((await o.page(at)).html);
                await back();
                strict_1.default.doesNotMatch(said, /400|250|650/u, 'the goods are told');
                strict_1.default.match(said, /My result: North/u);
                strict_1.default.match(said, /Total costs \| not shown for your role/u);
                strict_1.default.match(said, /Result \| not shown for your role/u);
            });
            await t.test('with it: 400.00, and never the 250.00', async () => {
                const reads = await o.run((view) => view.projections.query.payload.queries.map(({ permissionId }) => permissionId));
                await o.give(agent_world_js_1.COMPANY, ['ownResult'], [...new Set(reads)].filter((id) => id.endsWith('_read')));
                const said = (0, own_result_world_js_1.words)((await o.page(at)).html);
                strict_1.default.match(said, /Total costs \| 400\.00/u);
                strict_1.default.match(said, /Result \| -400\.00/u);
                strict_1.default.doesNotMatch(said, /250|650/u, 'another depot is told');
            });
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
